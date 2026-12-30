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
import { hashPassword } from '../common/functions/passwordHash';
import { containing } from '../common/functions/containing';
import { claimCourseInvites } from '../courses/claimCourseInvites';
import { CourseInvite } from '../courses/entities/course-invite.entity';
import { AccountEmailsService } from '../auth/account-emails.service';
import { ApiToken } from '../agent-access/entities/api-token.entity';
import * as crypto from 'crypto';

const DEFAULT_PAGE_SIZE = 25;

export interface NewUser extends UserNameDto {
  email: string;
  /** Left out by an admin who wants the person to choose their own: they're emailed a link */
  password?: string;
  roles: Role[];
}

export interface NewUserOptions {
  /**
   * The email is already known to be theirs (accounts made from the command line), so no
   * verification email is sent. Otherwise the new account is unverified until they use
   * the link they're sent.
   */
  emailVerified?: boolean;
  /** The admin making the account, named in the set-password email */
  createdBy?: JwtPayload;
}

/** What the role-change rules count about a user, loaded only when a rule needs it */
interface RoleChangeCounts {
  courseMemberships: () => Promise<number>;
  taughtCourses: () => Promise<number>;
}

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly em: EntityManager,
    private readonly refreshTokensService: RefreshTokensService,
    private readonly accountEmails: AccountEmailsService,
  ) {}

  /**
   * Makes an account, then emails it: a verification link, or with no password a link to
   * choose one. Course invites for the email wait until it is verified.
   */
  async create(
    { email: rawEmail, password, firstName, lastName, roles }: NewUser,
    { emailVerified = false, createdBy }: NewUserOptions = {},
  ) {
    const email = normalizeEmail(rawEmail);
    const allowedRoles = this.allowedRoles(roles);
    // No password: a random one nobody knows, until they choose theirs from the email
    const hashedPassword = await hashPassword(
      password ?? crypto.randomBytes(32).toString('base64url'),
    );

    const existingUser = await this.em.findOne(User, { email });
    if (existingUser) {
      throw new ConflictException(`User with email ${email} already exists`);
    }

    const user = await this.em.transactional(async (em) => {
      const user = em.create(User, {
        email,
        firstName,
        lastName,
        roles: allowedRoles,
        hashedPassword,
        emailVerifiedAt: emailVerified ? new Date() : null,
      });

      em.persist(user);
      await this.flushWithUniqueEmail(email, em);
      // Courses a teacher added this email to before the account existed. Only once the
      // email is verified, but a staff account drops them now, since they were never for it
      await claimCourseInvites(em, user, { dropIfNotStudent: true });
      return user;
    });

    if (password === undefined) {
      const admin = createdBy
        ? await this.em.findOne(User, { id: createdBy.id })
        : null;
      await this.accountEmails.sendSetPassword(user, admin?.fullName ?? null);
    } else if (!emailVerified) {
      await this.accountEmails.sendVerification(user);
    }
    return user;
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

  async createTeacher(
    createTeacherDto: CreateTeacherDto,
    createdBy?: JwtPayload,
  ) {
    const { platformAdmin, ...user } = createTeacherDto;
    return await this.create(
      {
        ...user,
        roles: platformAdmin
          ? [Role.TEACHER, Role.PLATFORM_ADMIN]
          : [Role.TEACHER],
      },
      { createdBy },
    );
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

  /**
   * An admin changing someone's email. Nobody has shown the new address is theirs, so the
   * account is unverified again and the new address is sent a verification link.
   */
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
    user.emailVerifiedAt = null;
    await this.flushWithUniqueEmail(email);
    // The old address may never have been theirs, and a link sent there to choose a
    // password would still work
    await this.cancelEmailLinks(id);
    await this.accountEmails.sendVerification(user);
    return user;
  }

  /**
   * Sets a user's email to one they proved is theirs (a link sent to it), and joins the
   * courses it was invited to. `em` is the transaction the link was used in.
   */
  async setVerifiedEmail(em: EntityManager, user: User, rawEmail: string) {
    const email = normalizeEmail(rawEmail);
    if (user.email !== email) {
      const existingUser = await em.findOne(User, { email });
      if (existingUser) {
        throw new ConflictException(`User with email ${email} already exists`);
      }
      user.email = email;
    }
    user.emailVerifiedAt ??= new Date();
    await this.flushWithUniqueEmail(email, em);
    await claimCourseInvites(em, user);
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
    const hashedPassword = await hashPassword(password);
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
      await this.cancelEmailLinks(id);
      // Someone changing their own password keeps their agents; an admin setting it may be
      // taking the account back from someone
      if (id !== currentUser.id) await this.revokeAgentTokens(em, id);
      return user;
    });
  }

  /**
   * Stops emailed links that reset the password or move the account to another email.
   * Whoever asked for one before the password or email changed could otherwise still use it.
   */
  async cancelEmailLinks(userId: number): Promise<void> {
    await this.accountEmails.cancelAccessLinks(userId);
  }

  /** Revokes the access tokens of the user's coding agents. */
  async revokeAgentTokens(em: EntityManager, userId: number): Promise<void> {
    await em.nativeUpdate(
      ApiToken,
      { owner: userId, revokedAt: null },
      { revokedAt: new Date() },
    );
  }

  /** The roles in stored form; refuses any combination not in ALLOWED_ROLE_SETS. */
  private allowedRoles(roles: Role[]): Role[] {
    const allowed = normalizeRoles(roles);
    if (!allowed) {
      throw new BadRequestException(
        'Platform viewer must be combined with student or teacher, and only a teacher can also be a platform admin. No other role combinations are allowed.',
      );
    }
    return allowed;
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

    const [items, all, students, teachers, viewers, admins] = await Promise.all(
      [
        this.em.find(User, query.role ? withRole(query.role) : matching, {
          // id breaks ties so pages never overlap
          orderBy: [...byName(), { id: 'asc' }],
          limit: pageSize,
          offset: (page - 1) * pageSize,
        }),
        this.em.count(User, matching),
        this.em.count(User, withRole(Role.STUDENT)),
        this.em.count(User, withRole(Role.TEACHER)),
        this.em.count(User, withRole(Role.PLATFORM_VIEWER)),
        this.em.count(User, withRole(Role.PLATFORM_ADMIN)),
      ],
    );

    const counts = {
      all,
      STUDENT: students,
      TEACHER: teachers,
      PLATFORM_VIEWER: viewers,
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
    if (!user.emailVerifiedAt) {
      return;
    }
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
