import {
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
import * as argon2 from 'argon2';
import { Role } from './enums/role.enum';
import { JwtPayload } from '../common/types/JwtPayload.interface';

@Injectable()
export class UsersService {
  constructor(private readonly em: EntityManager) { }

  async create(email: string, password: string, role: Role) {
    const hashedPassword = await argon2.hash(password);

    const existingUser = await this.em.findOne(User, { email });
    if (existingUser) {
      throw new ConflictException(`User with email ${email} already exists`);
    }

    const user = this.em.create(User, {
      email,
      role,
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
      Role.TEACHER,
    );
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
