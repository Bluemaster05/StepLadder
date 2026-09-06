import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager, wrap } from '@mikro-orm/postgresql';
import { CreateCourseDto } from './dto/create-course.dto';
import { UpdateCourseDto } from './dto/update-course.dto';
import { Course } from './entities/course.entity';
import { CreateCourseMemberDto } from './dto/create-course-member.dto';
import { UsersService } from '../users/users.service';
import { CourseMembership } from './entities/course-membership.entity';
import { CourseMembershipRole } from './enums/course-membership-role.enum';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { Role } from '../users/enums/role.enum';
@Injectable()
export class CoursesService {
  constructor(
    private readonly em: EntityManager,
    private readonly UsersService: UsersService,
  ) {}

  async create(createCourseDto: CreateCourseDto) {
    const course = this.em.create(Course, createCourseDto);
    this.em.persist(course);
    await this.em.flush();
    return course;
  }

  async findAll(user: JwtPayload) {
    if (user.role === Role.TEACHER) {
      return await this.em.findAll(Course);
    }
    const qb = this.em
      .createQueryBuilder(Course, 'c')
      .join('c.memberships', 'cm', { user: user.id });
    return qb.getResult();
  }

  // Not needed anymore Kept here in case needed later
  // async findByCourseAndUser(courseId: number, userId: number) {
  //   const membership = await this.em.findOne(CourseMembership, { course: { id: courseId }, user: { id: userId } });
  //   if (!membership) {
  //     throw new NotFoundException(`Membership for user with id ${userId} in course with id ${courseId} not found`);
  //   }
  //   return membership;
  // }

  async findOne(id: number, user: JwtPayload) {
    let course: Course | null = null;
    if (user.role === Role.TEACHER) {
      course = await this.em.findOne(Course, { id });
      if (!course) {
        throw new NotFoundException(`Course with id ${id} not found`);
      }
      return course;
    }
    const qb = this.em
      .createQueryBuilder(Course, 'c')
      .join('c.memberships', 'cm', { user: user.id })
      .where({ id });
    course = await qb.getSingleResult();
    if (!course) {
      throw new NotFoundException(`Course with id ${id} not found`);
    }
    return course;
  }

  async findAllMembers(id: number) {
    const course = await this.em.findOne(
      Course,
      { id },
      { populate: ['memberships', 'memberships.user'] },
    );
    if (!course) {
      throw new NotFoundException(`Course with id ${id} not found`);
    }
    return course.memberships.getItems();
  }

  async findOneMember(membershipId: number) {
    const membership = await this.em.findOne(
      CourseMembership,
      { id: membershipId },
      { populate: ['user'] },
    );
    if (!membership) {
      throw new NotFoundException(`Membership not found`);
    }
    return membership;
  }

  async addMember(
    courseId: number,
    createCourseMember: CreateCourseMemberDto,
    user: JwtPayload,
  ) {
    const course = await this.findOne(courseId, user);
    const User = await this.UsersService.findOne(createCourseMember.userId);

    if (User.role === Role.PLATFORM_ADMIN) {
      throw new ConflictException(
        'Platform admins cannot be assigned to course memberships',
      );
    }

    const existingMembership = await this.em.findOne(CourseMembership, {
      course: { id: courseId },
      user: { id: createCourseMember.userId },
    });
    if (existingMembership) {
      throw new ConflictException(
        `User with id ${createCourseMember.userId} is already a member of course with id ${courseId}`,
      );
    }

    const membership = this.em.create(CourseMembership, {
      course,
      user: User,
      role: createCourseMember.role,
    });
    await this.em.persist(membership).flush();
    return membership;
  }

  async updateMember(membershipId: number, role: CourseMembershipRole) {
    const membership = await this.findOneMember(membershipId);
    wrap(membership).assign({ role });
    await this.em.flush();
    return membership;
  }

  async update(id: number, updateCourseDto: UpdateCourseDto, user: JwtPayload) {
    const course = await this.findOne(id, user);
    wrap(course).assign(updateCourseDto);
    await this.em.flush();
    return course;
  }

  async remove(id: number, user: JwtPayload) {
    const course = await this.findOne(id, user);
    try {
      this.em.remove(course);
      await this.em.flush();
      return course;
    } catch {
      throw new ConflictException(
        `Course with id ${id} cannot be removed due to existing references`,
      );
    }
  }
}
