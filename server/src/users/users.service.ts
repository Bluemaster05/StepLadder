import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { CreateTeacherDto } from './dto/create-teacher.dto';
import {
  EntityManager,
  FilterQuery,
  raw,
  UniqueConstraintViolationException,
} from '@mikro-orm/postgresql';
import { byName, fullNameSql, User } from './entities/user.entity';
import { Course } from '../courses/entities/course.entity';
import * as argon2 from 'argon2';
import {
  ALLOWED_ROLE_SETS,
  hasRole,
  normalizeRoles,
  Role,
} from './enums/role.enum';
import { RoleOptionDto } from './dto/role-option.dto';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { UserListResponseDto, UsersQueryDto } from './dto/user-list.dto';
import { RefreshTokensService } from '../auth/refresh-tokens.service';
import { UserNameDto } from './dto/user-name.dto';
import { normalizeEmail } from '../common/functions/normalizeEmail';
import { claimCourseInvites } from '../courses/claimCourseInvites';
import { CourseInvite } from '../courses/entities/course-invite.entity';

const DEFAULT_PAGE_SIZE = 25;

export interface NewUser extends UserNameDto {
  email: string;
  password: string;
  roles: Role[];
}

/** What the role-change rules count about a user, loaded only when a rule needs it */
interface RoleChangeCounts {
  courseMemberships: () => Promise<number>;
  taughtCourses: () => Promise<number>;
}

// For $ilike: match the text literally, anywhere
function containing(text: string): string {
  return `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly em: EntityManager,
    private readonly refreshTokensService: RefreshTokensService,
  ) {}

  async create({
    email: rawEmail,
    password,
    firstName,
    lastName,
    roles,
  }: NewUser) {
    const email = normalizeEmail(rawEmail);
    const allowedRoles = this.allowedRoles(roles);
    const hashedPassword = await argon2.hash(password);

    const existingUser = await this.em.findOne(User, { email });
    if (existingUser) {
      throw new ConflictException(`User with email ${email} already exists`);
    }

    return await this.em.transactional(async (em) => {
      const user = em.create(User, {
        email,
        firstName,
        lastName,
        roles: allowedRoles,
        hashedPassword,
      });

      em.persist(user);
      await this.flushWithUniqueEmail(email, em);
      // Courses a teacher added this email to before the account existed
      await claimCourseInvites(em, user, { dropIfNotStudent: true });
      return user;
    });
  }

  /** Flushes a new or changed email, which another user may have just taken. */
  private async flushWithUniqueEmail(email: string, em = this.em) {
    try {
      await em.flush();
    } catch (err) {
      // Two requests with the same email can both pass the check before the flush
      if (err instanceof UniqueConstraintViolationException) {
        throw new ConflictException(`User with email ${email} already exists`);
      }
      throw err;
    }
  }

  async createTeacher(createTeacherDto: CreateTeacherDto) {
    const { platformAdmin, ...user } = createTeacherDto;
    return await this.create({
      ...user,
      roles: platformAdmin
        ? [Role.TEACHER, Role.PLATFORM_ADMIN]
        : [Role.TEACHER],
    });
  }

  async updateRoles(id: number, roles: Role[], currentUser: JwtPayload) {
    const allowedRoles = this.allowedRoles(roles);
    const user = await this.findOne(id);
    const conflict = await this.roleChangeConflict(
      user,
      allowedRoles,
      currentUser,
      this.roleChangeCounts(user),
    );
    if (conflict) {
      throw new ConflictException(conflict);
    }
    user.roles = allowedRoles;
    await this.em.flush();
    return user;
  }

  /** Every role set the user could have, and why each is refused right now, if it is. */
  async findRoleOptions(
    id: number,
    currentUser: JwtPayload,
  ): Promise<RoleOptionDto[]> {
    const user = await this.findOne(id);
    const counts = this.roleChangeCounts(user);
    const options: RoleOptionDto[] = [];
    for (const roles of ALLOWED_ROLE_SETS) {
      const current =
        roles.length === user.roles.length &&
        roles.every((role) => user.roles.includes(role));
      options.push({
        roles: [...roles],
        current,
        conflict: current
          ? null
          : await this.roleChangeConflict(user, roles, currentUser, counts),
      });
    }
    return options;
  }

  /** Why `user` can't be given `roles` right now, or null when they can. */
  private async roleChangeConflict(
    user: User,
    roles: readonly Role[],
    currentUser: JwtPayload,
    counts: RoleChangeCounts,
  ): Promise<string | null> {
    // An admin taking away their own admin role could leave nobody able to manage users
    if (user.id === currentUser.id && !roles.includes(Role.PLATFORM_ADMIN)) {
      return 'You cannot remove your own platform admin role';
    }
    if (
      hasRole(user, Role.STUDENT) !== roles.includes(Role.STUDENT) &&
      (await counts.courseMemberships()) > 0
    ) {
      return 'Remove this user from their courses before changing whether they are a student';
    }
    // Their courses would be left without a teacher who can open them
    if (
      hasRole(user, Role.TEACHER) &&
      !roles.includes(Role.TEACHER) &&
      (await counts.taughtCourses()) > 0
    ) {
      return "Give this teacher's courses to another teacher before removing their teacher role";
    }
    return null;
  }

  // Each count is loaded the first time a rule needs it, then reused
  private roleChangeCounts(user: User): RoleChangeCounts {
    let memberships: Promise<number> | undefined;
    let taught: Promise<number> | undefined;
    return {
      courseMemberships: () =>
        (memberships ??= user.courseMemberships.loadCount()),
      taughtCourses: () =>
        (taught ??= this.em.count(Course, { teacher: user.id })),
    };
  }

  async updateName(id: number, { firstName, lastName }: UserNameDto) {
    const user = await this.findOne(id);
    user.firstName = firstName;
    user.lastName = lastName;
    await this.em.flush();
    return user;
  }

  async updateEmail(id: number, rawEmail: string) {
    const email = normalizeEmail(rawEmail);
    const user = await this.findOne(id);
    if (user.email === email) {
      return user;
    }
    const existingUser = await this.em.findOne(User, { email });
    if (existingUser) {
      throw new ConflictException(`User with email ${email} already exists`);
    }
    user.email = email;
    await this.flushWithUniqueEmail(email);
    await this.claimCourseInvites(user);
    return user;
  }

  /**
   * Sets a new password and signs the user out of every session. An admin changing their
   * own keeps the session they made the change from (`currentRefreshToken`).
   */
  async updatePassword(
    id: number,
    password: string,
    currentUser: JwtPayload,
    currentRefreshToken?: string,
  ) {
    const hashedPassword = await argon2.hash(password);
    // One transaction, so a failed save can't leave them signed out on the old password
    return await this.em.transactional(async (em) => {
      const user = await em.findOne(User, { id });
      if (!user) {
        throw new NotFoundException(`User with id ${id} not found`);
      }
      user.hashedPassword = hashedPassword;
      await this.refreshTokensService.revokeAllForUser(
        id,
        id === currentUser.id ? currentRefreshToken : undefined,
      );
      return user;
    });
  }

  /** The roles in stored form; refuses any combination other than teacher plus admin. */
  private allowedRoles(roles: Role[]): Role[] {
    const allowed = normalizeRoles(roles);
    if (!allowed) {
      throw new BadRequestException(
        'A user has one role, except that a teacher may also be a platform admin',
      );
    }
    return allowed;
  }

  async findAll() {
    return await this.em.findAll(User, { orderBy: byName() });
  }

  /**
   * One page of users in name order, for the admin Users page. Counts cover every user
   * matching the search, so the role tabs can show them without loading everyone.
   */
  async findPage(query: UsersQueryDto): Promise<UserListResponseDto> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;
    const search = query.search?.trim();
    const matching: FilterQuery<User> = search
      ? {
          $or: [
            { email: { $ilike: containing(search) } },
            // "first last", so a search for "Ada Love" finds Ada Lovelace
            { [raw(fullNameSql)]: { $ilike: containing(search) } },
          ],
        }
      : {};
    const withRole = (role: Role): FilterQuery<User> => ({
      $and: [matching, { roles: { $contains: [role] } }],
    });

    const [items, all, students, teachers, admins] = await Promise.all([
      this.em.find(User, query.role ? withRole(query.role) : matching, {
        // id breaks ties so pages never overlap
        orderBy: [...byName(), { id: 'asc' }],
        limit: pageSize,
        offset: (page - 1) * pageSize,
      }),
      this.em.count(User, matching),
      this.em.count(User, withRole(Role.STUDENT)),
      this.em.count(User, withRole(Role.TEACHER)),
      this.em.count(User, withRole(Role.PLATFORM_ADMIN)),
    ]);

    const counts = {
      all,
      STUDENT: students,
      TEACHER: teachers,
      PLATFORM_ADMIN: admins,
    };
    const total = counts[query.role ?? 'all'];
    return {
      items,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      counts,
    };
  }

  async findOne(id: number) {
    const user = await this.em.findOne(User, { id });
    if (!user) {
      throw new NotFoundException(`User with id ${id} not found`);
    }
    return user;
  }

  async findByEmail(email: string) {
    return await this.em.findOne(User, { email: normalizeEmail(email) });
  }

  /**
   * Claims the user's course invites at sign-in and after an email change. Account creation
   * already does this; sign-in catches an invite made while the account was being created,
   * which the "already has an account" check could not see yet.
   *
   * A side task: it never fails the request. A claim that fails is retried at the next sign-in.
   */
  async claimCourseInvites(user: User) {
    try {
      // Almost always none, so skip the transaction unless there is something to claim
      if ((await this.em.count(CourseInvite, { email: user.email })) === 0) {
        return;
      }
      await this.em.transactional((em) => claimCourseInvites(em, user));
    } catch (err) {
      // Another sign-in claiming the same invites at the same moment is expected
      if (!(err instanceof UniqueConstraintViolationException)) {
        this.logger.error(
          `Could not claim course invites for user ${user.id}`,
          err instanceof Error ? err.stack : String(err),
        );
      }
    }
  }

  async remove(id: number, currentUser: JwtPayload) {
    if (id === currentUser.id) {
      throw new ConflictException('You cannot delete your own account');
    }
    const user = await this.findOne(id);
    try {
      this.em.remove(user);
      await this.em.flush();
      return user;
    } catch {
      throw new ConflictException(
        `User with id ${id} cannot be removed due to existing references`,
      );
    }
  }
}
