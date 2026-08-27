import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { EntityManager, wrap } from '@mikro-orm/postgresql';
import { CreateStepDto } from './dto/create-step.dto';
import { UpdateStepDto } from './dto/update-step.dto';
import { Step } from './entities/step.entity';
import { GradingTypeService } from '../grading-type/grading-type.service';
import { SubmissionTypeService } from '../submission-type/submission-type.service';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { StepsGradingStorageService } from './steps-grading-storage.service';
import { AssignmentsService } from '../assignments/assignments.service';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { Role } from '../users/enums/role.enum';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { populate } from 'dotenv';

@Injectable()
export class StepsService {
  constructor(
    private readonly em: EntityManager,
    private readonly gradingTypesService: GradingTypeService,
    private readonly submissionTypesService: SubmissionTypeService,
    private readonly assignmentsService: AssignmentsService,
    private readonly stepsGradingStorageService: StepsGradingStorageService,
  ) { }

  async create(createStepDto: CreateStepDto, user: JwtPayload, file?: Express.Multer.File,) {
    const gradingType = await this.gradingTypesService.findOne(createStepDto.grading_type_id);
    const submissionType = await this.submissionTypesService.findOne(createStepDto.submission_type_id);
    const assignment = await this.assignmentsService.findOne(createStepDto.assignment_id, user);

    if (gradingType.type === GradingTypeEnum.AUTOGRADE && !file) {
      throw new ConflictException(`Autograde steps require an autograde file to be uploaded`);
    }

    if (gradingType.type !== GradingTypeEnum.AUTOGRADE && file) {
      throw new ConflictException(`Only autograde steps can have an autograde file uploaded`);
    }


    const step = this.em.create(Step, {
      step_html: createStepDto.step_html,
      points: createStepDto.points,
      gradingType,
      submissionType,
      assignment,
      order: createStepDto.order,
      max_attempts: createStepDto.max_attempts,
    },);
    this.em.persist(step);
    await this.em.flush();

    if (file) {
      const fileName = await this.stepsGradingStorageService.saveFile(file, step.id);
      wrap(step).assign({
        gradingFileName: fileName,
      });
      await this.em.flush();
    }

    return await this.findOne(step.id, user);
  }

  async findAll(user: JwtPayload, assignmentId?: number) {
    if (user.role === Role.TEACHER){
      return await this.em.find(Step, assignmentId ? { assignment: { id: assignmentId } } : {});
    }
    const qb = this.em
      .createQueryBuilder(Step, 's')
      .join('s.assignment', 'a')
      .join('a.course', 'c')
      .join('c.memberships', 'cm', { user: user.id })
      .where({
        $or: [
          { 'cm.role': CourseMembershipRole.TEACHING_ASSISTANT },
          { 'a.visableToStudents': true },
        ],
      });

    if (assignmentId) {
      qb.andWhere({ 'a.id': assignmentId });
    }

    return await this.em.populate(await qb.getResult(), ['gradingType', 'submissionType']);
  }

  async findOne(id: number, user: JwtPayload) {
    let step: Step | null = null;
    if (user.role === Role.TEACHER) {
      step = await this.em.findOne(Step, { id });
    } else {
      const qb = this.em
        .createQueryBuilder(Step, 's')
        .join('s.assignment', 'a')
        .join('a.course', 'c')
        .join('c.memberships', 'cm', { user: user.id })
        .where({ 's.id': id })
        .andWhere({
          $or: [
            { 'cm.role': CourseMembershipRole.TEACHING_ASSISTANT },
            { 'a.visableToStudents': true },
          ],
        });
      step = await qb.getSingleResult();
    }
    
    if (!step) {
      throw new NotFoundException(`Step with id ${id} not found`);
    }
    return await this.em.populate(step, ['gradingType', 'submissionType']);
  }

  async update(id: number, updateStepDto: UpdateStepDto, user: JwtPayload, file?: Express.Multer.File) {
    const step = await this.findOne(id, user);

    if (updateStepDto.grading_type_id) {
        const gradingType = await this.gradingTypesService.findOne(updateStepDto.grading_type_id);
        if (gradingType.type === GradingTypeEnum.AUTOGRADE && !file && !step.gradingFileName) {
            throw new ConflictException(`Autograde steps require an autograde file`);
        }
        if (gradingType.type !== GradingTypeEnum.AUTOGRADE && file) {
            throw new ConflictException(`Only autograde steps can have an autograde file`);
        }
    }

    if (updateStepDto.grading_type_id) {
        const gradingType = await this.gradingTypesService.findOne(updateStepDto.grading_type_id);
        wrap(step).assign({ gradingType });
    }
    if (updateStepDto.submission_type_id) {
        const submissionType = await this.submissionTypesService.findOne(updateStepDto.submission_type_id);
        wrap(step).assign({ submissionType });
    }
    if (updateStepDto.assignment_id) {
        const assignment = await this.assignmentsService.findOne(updateStepDto.assignment_id, user);
        wrap(step).assign({ assignment });
    }

    const { grading_type_id, submission_type_id, assignment_id, ...scalarFields } = updateStepDto;
    wrap(step).assign(scalarFields);

    if (file) {
        const fileName = await this.stepsGradingStorageService.saveFile(file, step.id);
        wrap(step).assign({ gradingFileName: fileName });
    }

    await this.em.flush();
    return await this.findOne(step.id, user);
}

  async remove(id: number, user: JwtPayload) {
    const step = await this.findOne(id, user);
    try {
      this.em.remove(step);
      await this.em.flush();
      return step;
    } catch {
      throw new ConflictException(`Step with id ${id} cannot be removed due to existing references`);
    }
  }
}
