import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { EntityManager, wrap } from '@mikro-orm/postgresql';
import { CreateSubmissionDto } from './dto/create-submission.dto';
import { UpdateSubmissionDto } from './dto/update-submission.dto';
import { Submission } from './entities/submission.entity';
import { UsersService } from '../users/users.service';
import { StepsService } from '../steps/steps.service';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { SubmissionStorageService } from './submission-storage.service';
import { SolutionService } from './solution.service';
import { Solution } from './entities/solution.entity';
import { CoursesService } from '../courses/courses.service';
import { Role } from '../users/enums/role.enum';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { GradingQueueService } from './grading-queue.service';

@Injectable()
export class SubmissionsService {
  constructor(
    private readonly em: EntityManager,
    private readonly usersService: UsersService,
    private readonly stepsService: StepsService,
    private readonly submissionStorageService: SubmissionStorageService,
    private readonly solutionService: SolutionService,
    private readonly CoursesService: CoursesService,
    private readonly gradingQueueService: GradingQueueService,
  ) { }

  async create(createSubmissionDto: CreateSubmissionDto, userPayload: JwtPayload, file?: Express.Multer.File) {
    const user = await this.usersService.findOne(userPayload.id);
    const step = await this.stepsService.findOne(createSubmissionDto.step_id, userPayload);
    let solution = await this.solutionService.findByStepIdAndUserId(step.id, user.id);

    if (userPayload.role !== Role.PLATFORM_ADMIN) {
      if (!solution && step.max_attempts <= 0) {
        throw new ConflictException(
          `Solution for step id ${step.id} and user id ${user.id} has reached the maximum number of attempts`,
        );
      }

      if (solution && solution.attempts >= step.max_attempts) {
        throw new ConflictException(
          `Solution for step id ${step.id} and user id ${user.id} has reached the maximum number of attempts`,
        );
      }
    }

    if (step.gradingType.type === GradingTypeEnum.NONE) {
      throw new ConflictException(`Submissions cannot be created for steps with grading type NONE`);
    }

    if (!solution) {
      solution = await this.solutionService.create(step, user);
    }

    let content = createSubmissionDto.content ?? '';


    if (file) {
      //Save file, get path, and save path in content
      content = await this.submissionStorageService.saveFile(file, createSubmissionDto.step_id, userPayload.id);
    }
    // Increment attempts will be handled in runner
    // solution.attempts = solution.attempts + 1;

    const submission = this.em.create(Submission, {
      content,
      solution,
      grade: null,
      feedback_html: "",
    });
    this.em.persist([solution, submission]);
    await this.em.flush();

    if (step.gradingType.type === GradingTypeEnum.AUTOGRADE) {
      if (!step.gradingFileName) {
        throw new ConflictException(`No grading file configured for step id ${step.id}`);
      }

      await this.gradingQueueService.queue.add('grading', {
        type: step.submissionType.type,
        content,
        instructorCodeName: step.gradingFileName,
        submissionId: submission.id,
      });
    }

    return await this.findOne(submission.id, userPayload);
  }

  async findAll(user: JwtPayload, solutionId?: number) {
    if (user.role === Role.TEACHER) {
      return await this.em.find(Submission, solutionId ? { solution: { id: solutionId } } : {});
    }
    const qb = this.em
      .createQueryBuilder(Submission, 's')
      .join('s.solution', 'sol')
      .join('sol.step', 'st')
      .join('st.assignment', 'a')
      .join('a.course', 'c')
      .join('c.memberships', 'cm', { user: user.id })
      .where({
        $or: [
          { 'cm.role': CourseMembershipRole.TEACHING_ASSISTANT },
          { 'a.visableToStudents': true },
        ],
      });

    if (solutionId) {
      qb.andWhere({ 'sol.id': solutionId });
    }
    return await this.em.populate(await qb.getResult(), ['solution']);
  }

  async findOne(id: number, user: JwtPayload) {
    let submission: Submission | null = null;
    if (user.role === Role.TEACHER) {
      submission = await this.em.findOne(Submission, { id });
    } else {
      const qb = this.em
        .createQueryBuilder(Submission, 's')
        .join('s.solution', 'sol')
        .join('sol.step', 'st')
        .join('st.assignment', 'a')
        .join('a.course', 'c')
        .join('c.memberships', 'cm', { user: user.id })
        .where({ 's.id': id })
        .andWhere({
          $or: [
            { 'cm.role': CourseMembershipRole.TEACHING_ASSISTANT },
            { 'a.visableToStudents': true },
          ],
        });
      submission = await qb.getSingleResult();
    }

    if (!submission) {
      throw new NotFoundException(`Submission with id ${id} not found`);
    }
    return await this.em.populate(submission, ['solution']);
  }

  async findByStepId(step_id: number, user_id: number) {
    const solution = await this.solutionService.findByStepIdAndUserId(step_id, user_id);
    if (!solution) {
      throw new NotFoundException(`Solution for step id ${step_id} and user id ${user_id} not found`);
    }
    return solution;
  }

  async update(id: number, updateSubmissionDto: UpdateSubmissionDto, user: JwtPayload) {
    const submission = await this.findOne(id, user);
    wrap(submission).assign(updateSubmissionDto);
    await this.em.flush();
    return submission;
  }

  async remove(id: number, user: JwtPayload) {
    const submission = await this.findOne(id, user);
    try {
      this.em.remove(submission);
      await this.em.flush();
      return submission;
    } catch {
      throw new ConflictException(`Submission with id ${id} cannot be removed due to existing references`);
    }
  }
}
