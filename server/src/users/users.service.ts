import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';
import { CreateTeacherDto } from './dto/create-teacher.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { EntityManager, wrap } from '@mikro-orm/postgresql';
import { User } from './entities/user.entity';
import { Submission } from '../submissions/entities/submission.entity';
import * as argon2 from 'argon2';
import { Role } from './enums/role.enum';
import { Solution } from '../submissions/entities/solution.entity';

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
    await this.em.flush();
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

  async update(id: number, updateUserDto: UpdateUserDto) {
    const user = await this.findOne(id);
    const { password, ...rest } = updateUserDto;
    if (password) {
      user.hashedPassword = await argon2.hash(password);
    }
    wrap(user).assign(rest);
    await this.em.flush();
    return user;
  }

  async remove(id: number) {
    const user = await this.findOne(id);
    try {
      this.em.remove(user);
      await this.em.flush();
      return user;
    } catch (error) {
      throw new ConflictException(
        `User with id ${id} cannot be removed due to existing references`,
      );
    }
  }
}
