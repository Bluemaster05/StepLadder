import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager, wrap } from '@mikro-orm/postgresql';
import { CreateCourseDto } from './dto/create-course.dto';
import { CourseResponseDto } from './dto/course-response.dto';
import { UpdateCourseDto } from './dto/update-course.dto';
import { Course } from './entities/course.entity';
import { CreateCourseMemberDto } from './dto/create-course-member.dto';
import { UsersService } from '../users/users.service';
import { CourseMembership } from './entities/course-membership.entity';
import { CourseMembershipRole } from './enums/course-membership-role.enum';
import { CourseRole } from './enums/course-role.enum';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { Role } from '../users/enums/role.enum';
import { User } from '../users/entities/user.entity';

@Injectable()
export class CoursesService {
  constructor(
    private readonly em: EntityManager,
    private readonly UsersService: UsersService,
  ) {}

  private toDto(course: Course, role?: CourseRole): CourseResponseDto {
    const teacher: unknown = course.teacher;
    let teacherId = 0;
    if (typeof teacher === 'number') {
      teacherId = teacher;
    } else if (
      typeof teacher === 'object' &&
      teacher !== null &&
      'id' in teacher
    ) {
      const id = (teacher as { id: unknown }).id;
      if (typeof id === 'number') {
        teacherId = id;
      }
    }

    return {
      id: course.id,
      title: course.title,
      sequence_number: course.sequence_number,
      semester: course.semester,
      year: course.year,
      createdAt: course.createdAt!,
      updatedAt: course.updatedAt!,
      teacher_id: teacherId,
      role,
    };
  }

  async findCourseEntity(
    id: number,
    user: JwtPayload,
  ): Promise<{ course: Course; role?: CourseRole }> {
    if (user.role === Role.TEACHER) {
      const course = await this.em.findOne(
        Course,
        { id, teacher: { id: user.id } },
        { populate: ['teacher'] },
      );
      if (!course) {
        throw new NotFoundException(`Course with id ${id} not found`);
      }
      return { course, role: CourseRole.TEACHER };
    }

    if (user.role === Role.PLATFORM_ADMIN) {
      throw new NotFoundException(`Course with id ${id} not found`);
    }

    const membership = await this.em.findOne(
      CourseMembership,
      { course: { id }, user: { id: user.id } },
      { populate: ['course', 'course.teacher'] },
    );

    if (!membership) {
      throw new NotFoundException(`Course with id ${id} not found`);
    }

    const role =
      membership.role === CourseMembershipRole.TEACHING_ASSISTANT
        ? CourseRole.TEACHING_ASSISTANT
        : CourseRole.STUDENT;

    return { course: membership.course, role };
  }

  async create(
    createCourseDto: CreateCourseDto,
    user: JwtPayload,
  ): Promise<CourseResponseDto> {
    const teacher = this.em.getReference(User, user.id);
    const course = this.em.create(Course, {
      ...createCourseDto,
      teacher,
    });
    this.em.persist(course);
    await this.em.flush();
    return this.toDto(course, CourseRole.TEACHER);
  }

  async findAll(user: JwtPayload): Promise<CourseResponseDto[]> {
    if (user.role === Role.TEACHER) {
      const courses = await this.em.find(
        Course,
        { teacher: { id: user.id } },
        { populate: ['teacher'] },
      );
      return courses.map((course) => this.toDto(course, CourseRole.TEACHER));
    }

    if (user.role === Role.PLATFORM_ADMIN) {
      return [];
    }

    const memberships = await this.em.find(
      CourseMembership,
      { user: { id: user.id } },
      { populate: ['course', 'course.teacher'] },
    );

    return memberships.map((m) => {
      const role =
        m.role === CourseMembershipRole.TEACHING_ASSISTANT
          ? CourseRole.TEACHING_ASSISTANT
          : CourseRole.STUDENT;
      return this.toDto(m.course, role);
    });
  }

  async findOne(id: number, user: JwtPayload): Promise<CourseResponseDto> {
    const { course, role } = await this.findCourseEntity(id, user);
    return this.toDto(course, role);
  }

  async findAllMembers(id: number, user: JwtPayload) {
    const { role } = await this.findCourseEntity(id, user);

    if (
      role !== CourseRole.TEACHER &&
      role !== CourseRole.TEACHING_ASSISTANT
    ) {
      throw new ForbiddenException(
        'You do not have permission to view members of this course',
      );
    }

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

  async findOneMember(membershipId: number, user: JwtPayload) {
    const membership = await this.em.findOne(
      CourseMembership,
      { id: membershipId },
      { populate: ['user', 'course'] },
    );
    if (!membership) {
      throw new NotFoundException(`Membership not found`);
    }
    await this.findCourseEntity(membership.course.id, user);
    return membership;
  }

  async addMember(
    courseId: number,
    createCourseMember: CreateCourseMemberDto,
    user: JwtPayload,
  ) {
    const { course } = await this.findCourseEntity(courseId, user);
    const UserEntity = await this.UsersService.findOne(createCourseMember.userId);

    if (UserEntity.role === Role.PLATFORM_ADMIN) {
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
      user: UserEntity,
      role: createCourseMember.role,
    });
    await this.em.persist(membership).flush();
    return membership;
  }

  async updateMember(
    membershipId: number,
    role: CourseMembershipRole,
    user: JwtPayload,
  ) {
    const membership = await this.findOneMember(membershipId, user);
    wrap(membership).assign({ role });
    await this.em.flush();
    return membership;
  }

  async update(
    id: number,
    updateCourseDto: UpdateCourseDto,
    user: JwtPayload,
  ): Promise<CourseResponseDto> {
    const { course, role } = await this.findCourseEntity(id, user);
    wrap(course).assign(updateCourseDto);
    await this.em.flush();
    return this.toDto(course, role);
  }

  async remove(id: number, user: JwtPayload): Promise<CourseResponseDto> {
    const { course, role } = await this.findCourseEntity(id, user);
    try {
      this.em.remove(course);
      await this.em.flush();
      return this.toDto(course, role);
    } catch {
      throw new ConflictException(
        `Course with id ${id} cannot be removed due to existing references`,
      );
    }
  }
}
