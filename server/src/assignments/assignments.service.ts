import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateAssignmentDto } from './dto/create-assignment.dto';
import { UpdateAssignmentDto } from './dto/update-assignment.dto';
import { EntityManager, wrap } from '@mikro-orm/postgresql';
import { Assignment } from './entities/assignment.entity';
import { Course } from '../courses/entities/course.entity';
import { CoursesService } from '../courses/courses.service';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { Role } from '../users/enums/role.enum';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { StepProgressionModeEnum } from '../steps/enums/stepProgressionMode.enum';

@Injectable()
export class AssignmentsService {
  constructor(
    private readonly em: EntityManager,
    private readonly coursesService: CoursesService,
  ) {}

  async create(createAssignmentDto: CreateAssignmentDto, user: JwtPayload) {
    const courseDto = await this.coursesService.findOne(
      createAssignmentDto.course_id,
      user,
    );
    const course = this.em.getReference(Course, courseDto.id);
    const assignment = this.em.create(Assignment, {
      title: createAssignmentDto.title,
      due_date: createAssignmentDto.due_date,
      course,
      visableToStudents: createAssignmentDto.visableToStudents ?? false,
      stepProgressionMode:
        createAssignmentDto.step_progression_mode ??
        StepProgressionModeEnum.FREE,
    });
    this.em.persist(assignment);
    await this.em.flush();
    return assignment;
  }

  async findAll(currentUser: JwtPayload, courseId?: number) {
    if (currentUser.role === Role.PLATFORM_ADMIN) {
      return [];
    }

    const qb = this.em
      .createQueryBuilder(Assignment, 'a')
      .joinAndSelect('a.course', 'c')
      .leftJoin('c.memberships', 'cm', { user: currentUser.id });

    if (currentUser.role === Role.TEACHER) {
      qb.where({ 'c.teacher': currentUser.id });
    } else {
      qb.where({
        $and: [
          { 'cm.id': { $ne: null } },
          {
            $or: [
              { 'cm.role': CourseMembershipRole.TEACHING_ASSISTANT },
              { 'a.visableToStudents': true },
            ],
          },
        ],
      });
    }

    if (courseId !== undefined) {
      qb.andWhere({ 'c.id': courseId });
    }

    return qb.getResult();
  }

  async findOne(id: number, currentUser: JwtPayload) {
    if (currentUser.role === Role.PLATFORM_ADMIN) {
      throw new NotFoundException(`Assignment with id ${id} not found`);
    }

    const qb = this.em
      .createQueryBuilder(Assignment, 'a')
      .joinAndSelect('a.course', 'c')
      .leftJoin('c.memberships', 'cm', { user: currentUser.id })
      .where({ 'a.id': id });

    if (currentUser.role === Role.TEACHER) {
      qb.andWhere({ 'c.teacher': currentUser.id });
    } else {
      qb.andWhere({
        $and: [
          { 'cm.id': { $ne: null } },
          {
            $or: [
              { 'cm.role': CourseMembershipRole.TEACHING_ASSISTANT },
              { 'a.visableToStudents': true },
            ],
          },
        ],
      });
    }

    const assignment = await qb.getSingleResult();

    if (!assignment) {
      throw new NotFoundException(`Assignment with id ${id} not found`);
    }

    return assignment;
  }

  async update(
    id: number,
    updateAssignmentDto: UpdateAssignmentDto,
    currentUser: JwtPayload,
  ) {
    const assignment = await this.findOne(id, currentUser);
    const { step_progression_mode, ...rest } = updateAssignmentDto;
    wrap(assignment).assign({
      ...rest,
      ...(step_progression_mode !== undefined && {
        stepProgressionMode: step_progression_mode,
      }),
    });
    await this.em.flush();
    return assignment;
  }

  async remove(id: number, currentUser: JwtPayload) {
    const assignment = await this.findOne(id, currentUser);

    try {
      this.em.remove(assignment);
      await this.em.flush();
      return assignment;
    } catch {
      throw new ConflictException(
        `Assignment with id ${id} cannot be removed due to existing references`,
      );
    }
  }
}
