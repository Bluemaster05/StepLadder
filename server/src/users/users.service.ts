import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateTeacherDto } from './dto/create-teacher.dto';
import {
  EntityManager,
  UniqueConstraintViolationException,
} from '@mikro-orm/postgresql';
import { User } from './entities/user.entity';
import { Course } from '../courses/entities/course.entity';
import * as argon2 from 'argon2';
import { hasRole, normalizeRoles, Role } from './enums/role.enum';
import { JwtPayload } from '../common/types/JwtPayload.interface';

@Injectable()
export class UsersService {
  constructor(private readonly em: EntityManager) {}

  async create(email: string, password: string, roles: Role[]) {
    const allowedRoles = this.allowedRoles(roles);
    const hashedPassword = await argon2.hash(password);

    const existingUser = await this.em.findOne(User, { email });
    if (existingUser) {
      throw new ConflictException(`User with email ${email} already exists`);
    }

    const user = this.em.create(User, {
      email,
      roles: allowedRoles,
      hashedPassword,
    });

    this.em.persist(user);
    try {
      await this.em.flush();
    } catch (err) {
      // Two requests with the same email can both pass the check above
      if (err instanceof UniqueConstraintViolationException) {
        throw new ConflictException(`User with email ${email} already exists`);
      }
      throw err;
    }
    return user;
  }

  async createTeacher(createTeacherDto: CreateTeacherDto) {
    return await this.create(
      createTeacherDto.email,
      createTeacherDto.password,
      createTeacherDto.platformAdmin
        ? [Role.TEACHER, Role.PLATFORM_ADMIN]
        : [Role.TEACHER],
    );
  }

  async updateRoles(id: number, roles: Role[], currentUser: JwtPayload) {
    const allowedRoles = this.allowedRoles(roles);
    // An admin taking away their own admin role could leave nobody able to manage users
    if (id === currentUser.id && !allowedRoles.includes(Role.PLATFORM_ADMIN)) {
      throw new ConflictException(
        'You cannot remove your own platform admin role',
      );
    }
    const user = await this.findOne(id);
    if (
      hasRole(user, Role.STUDENT) !== allowedRoles.includes(Role.STUDENT) &&
      (await user.courseMemberships.loadCount()) > 0
    ) {
      throw new ConflictException(
        'Remove this user from their courses before changing whether they are a student',
      );
    }
    // Their courses would be left without a teacher who can open them
    if (
      hasRole(user, Role.TEACHER) &&
      !allowedRoles.includes(Role.TEACHER) &&
      (await this.em.count(Course, { teacher: id })) > 0
    ) {
      throw new ConflictException(
        "Give this teacher's courses to another teacher before removing their teacher role",
      );
    }
    user.roles = allowedRoles;
    await this.em.flush();
    return user;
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
    return await this.em.findAll(User);
  }

  async findOne(id: number) {
    const user = await this.em.findOne(User, { id });
    if (!user) {
      throw new NotFoundException(`User with id ${id} not found`);
    }
    return user;
  }

  async findByEmail(email: string) {
    return await this.em.findOne(User, { email });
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
