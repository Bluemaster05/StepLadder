import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import {
  EntityManager,
  LockMode,
  QueryOrder,
  wrap,
  type EntityDTO,
} from '@mikro-orm/postgresql';
import { CreateStepDto } from './dto/create-step.dto';
import { UpdateStepDto } from './dto/update-step.dto';
import { Step } from './entities/step.entity';
import { User } from '../users/entities/user.entity';
import { GradingTypeService } from '../grading-type/grading-type.service';
import { SubmissionTypeService } from '../submission-type/submission-type.service';
import { GradingType } from '../grading-type/entities/grading-type.entity';
import { SubmissionType } from '../submission-type/entities/submission-type.entity';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import { StepsGradingStorageService } from './steps-grading-storage.service';
import { AssignmentsService } from '../assignments/assignments.service';
import { assertCourseNotArchived } from '../courses/archivedCourse';
import { Assignment } from '../assignments/entities/assignment.entity';
import { Solution } from '../submissions/entities/solution.entity';
import { cooldownEndsAt } from '../submissions/submission-timing.rule';
import { gradedBySummary } from '../submissions/dto/submission-response.dto';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import {
  hasAnyRole,
  hasRole,
  isAdminOnly,
  Role,
} from '../users/enums/role.enum';
import { CourseMembership } from '../courses/entities/course-membership.entity';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import {
  StepProgressInfoDto,
  StepProgressEntryDto,
  StepAttemptDto,
} from './dto/step-progression-response.dto';
import { closedMessage } from '../assignments/assignment-closing.rule';
import {
  isOpen,
  onAlias,
  openToStudents,
} from '../assignments/assignment-opening.rule';
import { StepProgressionModeEnum } from './enums/stepProgressionMode.enum';
import { StepCompletionCriterionEnum } from './enums/stepCompletionCriterion.enum';
import { StepContentTypeEnum } from './enums/stepContentType.enum';
import { gradesOf, isSolutionComplete } from './step-completion.rule';
import { GradingStatusEnum } from '../submissions/enums/gradingStatus.enum';
import { GraderConfigsService } from '../grader-configs/grader-configs.service';
import type {
  GraderCheck,
  SingleContainerChoice,
} from '../grader-configs/graderCheck';
import { getPlatformSettings } from '../grader-configs/graderConfigStore';
import { GraderImageBuildsService } from '../grader-images/grader-image-builds.service';
import { gradingFileSha256 } from '../grader-images/graderImageRows';
import {
  isRichTextDoc,
  sanitizeStepHtml,
} from '../common/functions/sanitizeHtml';
import {
  ContentFormatEnum,
  normalizeContent,
  updateContent,
} from '../common/content/contentFormat';
import { StepGradePolicyEnum } from './enums/stepGradePolicy.enum';
import { stepGrade } from './step-grade.rule';
import { AssignmentGradeOverride } from '../grade-overrides/entities/assignment-grade-override.entity';
import {
  assignmentOverrideDto,
  stepOverrideDto,
} from '../grade-overrides/dto/grade-override.dto';
import { loadOwnDueDates } from '../student-overrides/ownDueDates';
import { AssignmentDueDateOverride } from '../student-overrides/entities/assignment-due-date-override.entity';
import {
  attemptOverrideDto,
  dueDateOverrideDto,
} from '../student-overrides/dto/student-override.dto';
import { promises as fs } from 'fs';
import path from 'path';
import { SimilarityQueueService } from '../similarity/similarity-queue.service';
import {
  AssignmentAttachment,
  AttachmentKindEnum,
} from '../assignments/entities/assignment-attachment.entity';
import {
  getAssignmentAttachmentsFolder,
  getGradingFilesDir,
  getUploadTempDir,
} from '../common/functions/storagePaths';
import { randomUUID } from 'crypto';
import {
  readZipFile,
  readZipTree,
  replaceZipFile,
  type ZipFileContent,
} from '../common/zip/zipArchive';
import { MAX_VIEWED_BYTES } from '../common/functions/viewedFile';
import { GradingRun } from '../grading-runs/entities/grading-run.entity';
import { GraderFilesDto, UpdateGraderFileDto } from './dto/grader-files.dto';
import { lockedStepIds } from './lockedSteps';
import { graderStatesOf } from './stepGraderStates';
import { StepGraderStateEnum } from '../grader-configs/enums/stepGraderState.enum';

/** A step as sent to the course's teacher and TAs: with what students aren't shown. */
export type StaffStep = EntityDTO<Step> & {
  gradingNotes: string | null;
  gradingNotesFormat: ContentFormatEnum;
  similarityCheckEnabled: boolean;
  similarityBoilerplatePercent: number | null;
  similarityThresholdPercent: number | null;
  graderState: StepGraderStateEnum | null;
  isSingleContainer: boolean;
};

/** A step a student can see is there but can't open yet. */
export type LockedStep = EntityDTO<Step>;

export function withoutInstructions(step: Step): LockedStep {
  return {
    ...wrap(step).toObject(),
    step_html: null,
    step_rich_text: null,
  };
}

function singleContainerChoice(user: JwtPayload): SingleContainerChoice {
  return { userId: user.id, at: new Date().toISOString() };
}

/** Adds the fields the entity hides from serialized responses. */
function withStaffFields(
  step: Step,
  graderState: StepGraderStateEnum | null,
): StaffStep {
  return {
    ...wrap(step).toObject(),
    gradingNotes: step.gradingNotes ?? null,
    gradingNotesFormat: step.gradingNotesFormat,
    similarityCheckEnabled: step.similarityCheckEnabled,
    similarityBoilerplatePercent: step.similarityBoilerplatePercent ?? null,
    similarityThresholdPercent: step.similarityThresholdPercent ?? null,
    graderState,
    isSingleContainer: !!step.singleContainer,
  };
}

/**
 * Works out the step's content type and writes the instructions to the
 * matching field, clearing the other one. HTML is sanitized and rich text
 * must be a TipTap doc.
 */
export function stepContent(
  dto: {
    content_type?: StepContentTypeEnum;
    step_html?: string;
    step_rich_text?: string;
  },
  current?: StepContentTypeEnum,
) {
  const sentHtml = dto.step_html !== undefined;
  const sentRichText = dto.step_rich_text !== undefined;
  // Without a content_type, a field sent on its own says which kind of step it is
  const contentType =
    dto.content_type ??
    (sentHtml !== sentRichText
      ? sentHtml
        ? StepContentTypeEnum.HTML
        : StepContentTypeEnum.RICH_TEXT
      : (current ?? StepContentTypeEnum.RICH_TEXT));

  if (contentType === StepContentTypeEnum.HTML) {
    if (sentRichText) {
      throw new BadRequestException(
        'Step instructions cannot be sent as rich text for an HTML step.',
      );
    }
    return {
      contentType,
      step_rich_text: null,
      ...(dto.step_html !== undefined && {
        step_html: sanitizeStepHtml(dto.step_html),
      }),
    };
  }

  if (sentHtml) {
    throw new BadRequestException(
      'Step instructions cannot be sent as HTML for a rich text step.',
    );
  }
  // An empty string clears the instructions
  const richText = dto.step_rich_text || null;
  if (richText !== null && !isRichTextDoc(richText)) {
    throw new BadRequestException(
      'Step instructions must be a valid rich text document.',
    );
  }
  return {
    contentType,
    step_html: null,
    ...(sentRichText && { step_rich_text: richText }),
  };
}

@Injectable()
export class StepsService {
  constructor(
    private readonly em: EntityManager,
    private readonly gradingTypesService: GradingTypeService,
    private readonly submissionTypesService: SubmissionTypeService,
    private readonly assignmentsService: AssignmentsService,
    private readonly stepsGradingStorageService: StepsGradingStorageService,
    private readonly graderConfigsService: GraderConfigsService,
    private readonly imageBuilds: GraderImageBuildsService,
    private readonly similarityQueue: SimilarityQueueService,
  ) {}

  /** Steps as their course's teacher and TAs get them. */
  private async staffSteps(steps: Step[]): Promise<StaffStep[]> {
    // Other steps have no grader to check
    const graded = steps.filter(
      (step) =>
        step.gradingType.type === GradingTypeEnum.AUTOGRADE &&
        step.gradingFileName,
    );
    const states = await graderStatesOf(
      this.em,
      graded.map((step) => step.id),
    );
    return steps.map((step) =>
      withStaffFields(step, states.get(step.id) ?? null),
    );
  }

  private async staffStep(step: Step): Promise<StaffStep> {
    const [staffStep] = await this.staffSteps([step]);
    return staffStep;
  }

  /** The stored grading file's sha256, or null if it can't be read (worked out later). */
  private async gradingFileHash(fileName: string): Promise<string | null> {
    try {
      return await gradingFileSha256(fileName);
    } catch {
      return null;
    }
  }

  async create(
    createStepDto: CreateStepDto,
    user: JwtPayload,
    file?: Express.Multer.File,
  ) {
    const isDraft = createStepDto.is_draft === true;

    const assignment = await this.assignmentsService.findOne(
      createStepDto.assignment_id,
      user,
    );
    assertCourseNotArchived(assignment.course);

    let gradingType: GradingType;
    if (createStepDto.grading_type_id) {
      gradingType = await this.gradingTypesService.findOne(
        createStepDto.grading_type_id,
      );
    } else {
      const allGradingTypes = await this.gradingTypesService.findAll();
      gradingType =
        allGradingTypes.find((g) => g.type === GradingTypeEnum.CHECKOFF) ??
        allGradingTypes.find((g) => g.type === GradingTypeEnum.NONE) ??
        allGradingTypes[0];
    }

    let submissionType: SubmissionType;
    if (createStepDto.submission_type_id) {
      submissionType = await this.submissionTypesService.findOne(
        createStepDto.submission_type_id,
      );
    } else {
      const allSubmissionTypes = await this.submissionTypesService.findAll();
      submissionType =
        allSubmissionTypes.find((s) => s.type === SubmissionTypeEnum.None) ??
        allSubmissionTypes[0];
    }

    if (!isDraft && gradingType.type === GradingTypeEnum.AUTOGRADE && !file) {
      throw new ConflictException(
        `Autograde steps require an autograde file to be uploaded`,
      );
    }
    await this.checkUploadLimit(createStepDto.max_upload_mb);

    if (gradingType.type !== GradingTypeEnum.AUTOGRADE && file) {
      throw new ConflictException(
        `Only autograde steps can have an autograde file uploaded`,
      );
    }

    // Only the course teacher's configs (or the default) can be used
    const graderConfig =
      createStepDto.grader_config_id !== undefined &&
      createStepDto.grader_config_id !== null
        ? await this.graderConfigsService.resolveForStep(
            createStepDto.grader_config_id,
            assignment.course.teacher.id,
          )
        : null;

    let order = createStepDto.order;
    if (order === undefined || order === null) {
      const existingSteps = await this.em.find(
        Step,
        { assignment: { id: assignment.id } },
        { orderBy: { order: 'DESC' }, limit: 1 },
      );
      order = existingSteps.length > 0 ? existingSteps[0].order + 1 : 1;
    }

    const step = this.em.create(Step, {
      title: createStepDto.title?.trim() || `Step ${order}`,
      isDraft,
      ...stepContent(createStepDto),
      points: createStepDto.points ?? 10,
      gradingType,
      submissionType,
      assignment,
      order,
      max_attempts: createStepDto.max_attempts ?? null,
      min_score: createStepDto.min_score ?? null,
      completionCriterion:
        createStepDto.completion_criterion ??
        StepCompletionCriterionEnum.MANUAL_CHECKOFF,
      gradePolicy: createStepDto.grade_policy ?? StepGradePolicyEnum.HIGHEST,
      unlockedAttempts: createStepDto.unlocked_attempts ?? null,
      buildCommand: createStepDto.build_command?.trim() || null,
      singleContainer: createStepDto.single_container
        ? singleContainerChoice(user)
        : null,
      ...(createStepDto.max_upload_mb !== undefined && {
        maxUploadMb: createStepDto.max_upload_mb,
      }),
      resubmitCooldownMinutes: createStepDto.resubmit_cooldown_minutes ?? null,
      gradingDelayMinutes: createStepDto.grading_delay_minutes ?? null,
      graderConfig,
      gradingNotesFormat:
        createStepDto.grading_notes_format ?? ContentFormatEnum.RICH_TEXT,
      gradingNotes: normalizeContent(
        createStepDto.grading_notes_format ?? ContentFormatEnum.RICH_TEXT,
        createStepDto.grading_notes,
        'grading_notes',
      ),
      similarityCheckEnabled: createStepDto.similarity_check_enabled ?? true,
      similarityBoilerplatePercent:
        createStepDto.similarity_boilerplate_percent ?? null,
      similarityThresholdPercent:
        createStepDto.similarity_threshold_percent ?? null,
    });
    this.em.persist(step);
    await this.em.flush();

    if (file) {
      const fileName = await this.stepsGradingStorageService.saveFile(
        file,
        step.id,
      );
      wrap(step).assign({
        gradingFileName: fileName,
        gradingFileSha256: await this.gradingFileHash(fileName),
      });
      await this.em.flush();
      await this.imageBuilds.queueForStep(step.id);
    }

    return this.staffStep(await this.findOne(step.id, user));
  }

  /** A step's upload limit can't be more than the platform allows anyone to upload. */
  private async checkUploadLimit(maxUploadMb: number | undefined) {
    if (maxUploadMb === undefined) return;
    const platform = await getPlatformSettings(this.em);
    if (maxUploadMb > platform.maxUploadMb) {
      throw new BadRequestException(
        `Upload limit can be at most ${platform.maxUploadMb} MB (the platform maximum)`,
      );
    }
  }

  async findAll(
    user: JwtPayload,
    assignmentId: number,
  ): Promise<Array<Step | StaffStep | LockedStep>> {
    const assignment = await this.assignmentsService.findOne(
      assignmentId,
      user,
    );

    const isTa =
      (await this.em.count(CourseMembership, {
        course: assignment.course,
        user: user.id,
        role: CourseMembershipRole.TEACHING_ASSISTANT,
      })) > 0;

    if (hasAnyRole(user, Role.TEACHER, Role.PLATFORM_ADMIN) || isTa) {
      const steps = await this.em.find(
        Step,
        { assignment: { id: assignmentId } },
        {
          orderBy: { order: 'ASC' },
          populate: ['gradingType', 'submissionType'],
        },
      );
      return this.staffSteps(steps);
    }

    // Return all steps accessible to the user (enrolled students for open assignments)
    const qb = this.em
      .createQueryBuilder(Step, 's')
      .join('s.assignment', 'a')
      .join('a.course', 'c')
      .join('c.memberships', 'cm', { user: user.id })
      .where({ 'a.id': assignmentId })
      .andWhere({
        $or: [
          { 'cm.role': CourseMembershipRole.TEACHING_ASSISTANT },
          { ...onAlias('a', openToStudents()), 's.isDraft': false },
        ],
      })
      .orderBy({ order: QueryOrder.ASC });

    const steps = await this.em.populate(await qb.getResult(), [
      'gradingType',
      'submissionType',
    ]);
    const locked = await lockedStepIds(this.em, user.id, assignment);
    return steps.map((step) =>
      locked.has(step.id) ? withoutInstructions(step) : step,
    );
  }

  async findOne(id: number, user: JwtPayload) {
    let step: Step | null = null;
    if (hasRole(user, Role.TEACHER)) {
      const qb = this.em
        .createQueryBuilder(Step, 's')
        .join('s.assignment', 'a')
        .join('a.course', 'c')
        .where({ 's.id': id, 'c.teacher': user.id });
      step = await qb.getSingleResult();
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
            { ...onAlias('a', openToStudents()), 's.isDraft': false },
          ],
        });
      step = await qb.getSingleResult();
    }

    if (!step) {
      throw new NotFoundException(`Step with id ${id} not found`);
    }
    return await this.em.populate(step, ['gradingType', 'submissionType']);
  }

  /**
   * A step for a response: with grading notes when the user is course staff, and without
   * its instructions while it is locked for a student.
   */
  async findOneForUser(
    id: number,
    user: JwtPayload,
  ): Promise<Step | StaffStep | LockedStep> {
    const step = await this.findOne(id, user);
    await this.em.populate(step, ['assignment.course']);
    if (await this.assignmentsService.isCourseStaff(step.assignment, user)) {
      return this.staffStep(step);
    }
    const locked = await lockedStepIds(this.em, user.id, step.assignment);
    return locked.has(step.id) ? withoutInstructions(step) : step;
  }

  async update(
    id: number,
    updateStepDto: UpdateStepDto,
    user: JwtPayload,
    file?: Express.Multer.File,
    /** The check the new grader passed, saved with it. Not something a request can send. */
    graderCheck?: GraderCheck,
  ) {
    const step = await this.findOne(id, user);
    await this.em.populate(step, ['assignment.course']);
    assertCourseNotArchived(step.assignment?.course);

    const willBeDraft =
      updateStepDto.is_draft !== undefined
        ? updateStepDto.is_draft
        : step.isDraft;

    let targetGradingType = step.gradingType;
    if (updateStepDto.grading_type_id) {
      targetGradingType = await this.gradingTypesService.findOne(
        updateStepDto.grading_type_id,
      );
      wrap(step).assign({ gradingType: targetGradingType });
    }

    if (
      !willBeDraft &&
      targetGradingType.type === GradingTypeEnum.AUTOGRADE &&
      !file &&
      !step.gradingFileName
    ) {
      throw new ConflictException(`Autograde steps require an autograde file`);
    }
    if (targetGradingType.type !== GradingTypeEnum.AUTOGRADE && file) {
      throw new ConflictException(
        `Only autograde steps can have an autograde file`,
      );
    }

    if (updateStepDto.submission_type_id) {
      const submissionType = await this.submissionTypesService.findOne(
        updateStepDto.submission_type_id,
      );
      wrap(step).assign({ submissionType });
    }
    if (updateStepDto.assignment_id) {
      const assignment = await this.assignmentsService.findOne(
        updateStepDto.assignment_id,
        user,
      );
      assertCourseNotArchived(assignment.course);
      wrap(step).assign({ assignment });
    }

    const {
      grading_type_id: _grading_type_id,
      submission_type_id: _submission_type_id,
      assignment_id: _assignment_id,
      completion_criterion,
      grade_policy,
      unlocked_attempts,
      content_type,
      title: _title,
      is_draft: _is_draft,
      file: _file,
      grader_config_id,
      build_command,
      single_container,
      max_upload_mb,
      resubmit_cooldown_minutes,
      grading_delay_minutes,
      step_html,
      step_rich_text,
      grading_notes,
      grading_notes_format,
      similarity_check_enabled,
      similarity_boilerplate_percent,
      similarity_threshold_percent,
      ...scalarFields
    } = updateStepDto;
    const notes = updateContent(
      {
        format: step.gradingNotesFormat,
        content: step.gradingNotes ?? null,
      },
      { format: grading_notes_format, content: grading_notes },
      'grading_notes',
    );
    const content = stepContent(
      { content_type, step_html, step_rich_text },
      step.contentType,
    );
    await this.checkUploadLimit(max_upload_mb);

    if (grader_config_id !== undefined) {
      await this.em.populate(step, ['assignment.course']);
      const graderConfig = await this.graderConfigsService.resolveForStep(
        grader_config_id,
        step.assignment.course.teacher.id,
      );
      wrap(step).assign({ graderConfig });
    }
    wrap(step).assign({
      ...scalarFields,
      ...content,
      gradingNotesFormat: notes.format,
      gradingNotes: notes.content,
      ...(updateStepDto.title !== undefined && {
        title: updateStepDto.title?.trim(),
      }),
      ...(updateStepDto.is_draft !== undefined && {
        isDraft: updateStepDto.is_draft,
      }),
      ...(completion_criterion !== undefined && {
        completionCriterion: completion_criterion,
      }),
      ...(grade_policy !== undefined && { gradePolicy: grade_policy }),
      ...(unlocked_attempts !== undefined && {
        unlockedAttempts: unlocked_attempts,
      }),
      ...(max_upload_mb !== undefined && { maxUploadMb: max_upload_mb }),
      ...(resubmit_cooldown_minutes !== undefined && {
        resubmitCooldownMinutes: resubmit_cooldown_minutes,
      }),
      ...(grading_delay_minutes !== undefined && {
        gradingDelayMinutes: grading_delay_minutes,
      }),
      ...(build_command !== undefined && {
        buildCommand: build_command?.trim() || null,
      }),
      ...(similarity_check_enabled !== undefined && {
        similarityCheckEnabled: similarity_check_enabled,
      }),
      ...(similarity_boilerplate_percent !== undefined && {
        similarityBoilerplatePercent: similarity_boilerplate_percent,
      }),
      ...(similarity_threshold_percent !== undefined && {
        similarityThresholdPercent: similarity_threshold_percent,
      }),
    });

    const replacedFile = file ? step.gradingFileName : undefined;
    if (file) {
      const fileName = await this.stepsGradingStorageService.saveFile(
        file,
        step.id,
      );
      wrap(step).assign({
        gradingFileName: fileName,
        gradingFileSha256: await this.gradingFileHash(fileName),
      });
    }

    if (single_container !== undefined) {
      // Keeps who first chose it, since every save from the editor sends the setting
      step.singleContainer = single_container
        ? (step.singleContainer ?? singleContainerChoice(user))
        : null;
    }
    if (graderCheck) {
      wrap(step).assign({ graderCheck });
      // A checked grader reaches the submission through the second container, so unless the
      // teacher asked for one container just now, the step stops using it
      if (!single_container) step.singleContainer = null;
    }

    await this.em.flush();
    if (replacedFile) await this.removeUnusedGrader(replacedFile);
    // A new grader, config or build command may need a setup or grader image built
    if (file || grader_config_id !== undefined || build_command !== undefined) {
      await this.imageBuilds.queueForStep(step.id);
    }
    // Only compared again if the new values change what is compared
    this.similarityQueue.queueScan(step.id);
    return this.staffStep(await this.findOne(step.id, user));
  }

  /** A step's stored grader, for the course's teacher and TAs only. */
  private async storedGrader(
    id: number,
    user: JwtPayload,
  ): Promise<{ step: Step; version: string; filePath: string }> {
    const step = await this.findOne(id, user);
    await this.em.populate(step, ['assignment.course']);
    // Students can open the step itself, but the grader holds the answers
    if (!(await this.assignmentsService.isCourseStaff(step.assignment, user))) {
      throw new ForbiddenException(
        'You do not have permission to access this resource',
      );
    }
    if (!step.gradingFileName) {
      throw new NotFoundException('This step has no test suite.');
    }
    // Stored names are server-generated; basename keeps a bad value from escaping the folder
    const filePath = path.join(
      getGradingFilesDir(),
      path.basename(step.gradingFileName),
    );
    try {
      await fs.access(filePath);
    } catch {
      throw new NotFoundException(
        'The test suite file is no longer available.',
      );
    }
    return { step, version: step.gradingFileName, filePath };
  }

  /** The files inside a step's grader zip. */
  async graderFiles(id: number, user: JwtPayload): Promise<GraderFilesDto> {
    const { version, filePath } = await this.storedGrader(id, user);
    return { ...(await readZipTree(filePath)), version };
  }

  /** One file from inside a step's grader zip. */
  async graderFile(
    id: number,
    wanted: string,
    user: JwtPayload,
  ): Promise<ZipFileContent> {
    const { filePath } = await this.storedGrader(id, user);
    const file = await readZipFile(filePath, wanted);
    if (!file) {
      throw new NotFoundException('File not found in the test suite.');
    }
    return file;
  }

  /**
   * Replace one file in the step's grader zip. It is stored as a new upload of the whole
   * zip, so runs keep showing which grader they used and grader images are rebuilt.
   */
  async updateGraderFile(
    id: number,
    dto: UpdateGraderFileDto,
    user: JwtPayload,
    file?: Express.Multer.File,
  ): Promise<StaffStep> {
    if (!file) {
      throw new BadRequestException('Send the new contents in "file"');
    }
    if (file.size > MAX_VIEWED_BYTES) {
      throw new PayloadTooLargeException(
        'Files larger than 1 MB cannot be edited in the browser.',
      );
    }
    const { step, version, filePath } = await this.storedGrader(id, user);
    assertCourseNotArchived(step.assignment.course);
    this.checkGraderVersion(version, dto.version);

    const tempPath = path.join(getUploadTempDir(), `${randomUUID()}.upload`);
    try {
      const content = await fs.readFile(file.path);
      if (!(await replaceZipFile(filePath, tempPath, dto.path, content))) {
        throw new NotFoundException('File not found in the test suite.');
      }
      await this.em.transactional(async (em) => {
        // Locked, so when two people save at once the second is refused
        const step = await em.findOneOrFail(
          Step,
          { id },
          { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true },
        );
        this.checkGraderVersion(step.gradingFileName, version);
        // This one is deleted once the new zip is saved, and their jobs still need it
        const unfinished = await em.count(GradingRun, {
          graderFileName: version,
          status: {
            $in: [GradingStatusEnum.QUEUED, GradingStatusEnum.RUNNING],
          },
          // Delayed runs that aren't due yet will use the new grader
          queuedAt: { $lte: new Date() },
        });
        if (unfinished > 0) {
          throw new ConflictException(
            'Submissions are currently being graded with this test suite. Try again once grading finishes.',
          );
        }
        const fileName = await this.stepsGradingStorageService.saveFile(
          { path: tempPath },
          id,
        );
        wrap(step).assign({
          gradingFileName: fileName,
          gradingFileSha256: await this.gradingFileHash(fileName),
        });
      });
    } finally {
      await fs.rm(tempPath, { force: true });
    }
    await this.removeUnusedGrader(version);
    await this.imageBuilds.queueForStep(id);
    return this.staffStep(await this.findOne(id, user));
  }

  /** Deletes a replaced grading file, unless another step has it: seeded steps share them. */
  private async removeUnusedGrader(fileName: string): Promise<void> {
    if ((await this.em.count(Step, { gradingFileName: fileName })) > 0) return;
    await this.stepsGradingStorageService.removeFile(fileName);
  }

  private checkGraderVersion(
    current: string | undefined,
    expected: string,
  ): void {
    if (current !== expected) {
      throw new ConflictException(
        'The test suite was modified after you opened it. Reopen it and reapply your changes.',
      );
    }
  }

  /**
   * Get step progression info for a student in a SEQUENTIAL assignment.
   */
  async getStepProgress(
    user: JwtPayload,
    assignmentId: number,
  ): Promise<StepProgressInfoDto> {
    // Get the assignment
    // Throws NotFound when the user can't see the assignment
    const assignment = await this.assignmentsService.findOne(
      assignmentId,
      user,
    );

    const isStaff =
      isAdminOnly(user) ||
      (await this.assignmentsService.isCourseStaff(assignment, user));
    // Students get nothing about the steps until the assignment opens
    const hidesSteps = !isOpen(assignment) && !isStaff;
    const now = new Date();

    // Get all steps for this assignment
    const steps = hidesSteps
      ? []
      : await this.em.find(
          Step,
          { assignment: { id: assignmentId }, isDraft: false },
          { orderBy: { order: 'ASC' } },
        );

    const stepIds = steps.map((s) => s.id);
    const solutions = await this.em.find(
      Solution,
      {
        step: { $in: stepIds },
        user: { id: user.id },
      },
      {
        populate: [
          'step',
          'submissions',
          'submissions.gradedBy',
          'gradeOverriddenBy',
          'extraAttemptsBy',
        ],
      },
    );
    const [assignmentOverride, dueDateOverride] = await Promise.all([
      this.em.findOne(
        AssignmentGradeOverride,
        { assignment: assignmentId, user: user.id },
        { populate: ['overriddenBy'] },
      ),
      this.em.findOne(
        AssignmentDueDateOverride,
        { assignment: assignmentId, user: user.id },
        { populate: ['overriddenBy'] },
      ),
    ]);
    const solutionMap = new Map(solutions.map((sol) => [sol.step.id, sol]));

    const progressEntries: StepProgressEntryDto[] = [];
    let currentStepIndex = -1;
    let allComplete = !hidesSteps;

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      const solution = solutionMap.get(step.id);

      const rawSubmissions = solution ? [...solution.submissions] : [];
      rawSubmissions.sort(
        (a, b) =>
          (a.createdAt ? new Date(a.createdAt).getTime() : 0) -
          (b.createdAt ? new Date(b.createdAt).getTime() : 0),
      );

      const attempts: StepAttemptDto[] = rawSubmissions.map((sub, subIdx) => {
        const isGraded = sub.grade !== null && sub.grade !== undefined;
        return {
          id: sub.id,
          attemptNumber: subIdx + 1,
          status: isGraded ? 'GRADED' : 'SUBMITTED_FOR_REVIEW',
          gradingStatus: sub.status,
          isOnHold: sub.isOnHold,
          gradingError:
            sub.status === GradingStatusEnum.ERROR
              ? (sub.gradingError ?? null)
              : null,
          submittedAt: sub.createdAt
            ? new Date(sub.createdAt).toISOString()
            : new Date().toISOString(),
          gradingQueuedAt: sub.gradingQueuedAt?.toISOString() ?? null,
          gradingStartedAt: sub.gradingStartedAt?.toISOString() ?? null,
          gradingFinishedAt: sub.gradingFinishedAt?.toISOString() ?? null,
          grade: sub.grade ?? null,
          content: sub.content ?? null,
          feedbackHtml: sub.feedback_html ?? null,
          gradedBy: sub.gradedBy ? gradedBySummary(sub.gradedBy) : null,
        };
      });

      const attemptsMade = solution?.attempts ?? attempts.length;

      // Stored completion, or the rule (passing score / every attempt used) on the
      // attempts and grades, so rows saved under older rules read correctly
      const isComplete = isSolutionComplete(step, solution);
      if (solution && isComplete !== solution.isComplete) {
        solution.isComplete = isComplete;
        await this.em.flush();
      }

      const { grade, original } = stepGrade(
        step,
        solution,
        rawSubmissions,
        // Attempts that were never graded earn nothing, even once they are all used
        isComplete && attempts.length === 0,
      );

      // A step is unlocked if:
      // - Assignment is FREE mode, or
      // - It's the first step, or
      // - All previous steps are complete (previous step was unlocked and complete)
      const isUnlocked =
        assignment.stepProgressionMode === StepProgressionModeEnum.FREE ||
        i === 0 ||
        Boolean(
          progressEntries[i - 1]?.isUnlocked &&
          progressEntries[i - 1]?.isComplete,
        );

      if (!isComplete) {
        allComplete = false;
      }

      if (!isComplete && isUnlocked && currentStepIndex === -1) {
        currentStepIndex = i;
      }

      let submissionStatus: 'IN_PROGRESS' | 'SUBMITTED_FOR_REVIEW' | 'GRADED' =
        'IN_PROGRESS';

      if (attempts.length > 0) {
        const latestAttempt = attempts[attempts.length - 1];
        if (latestAttempt.gradingStatus === GradingStatusEnum.ERROR) {
          // A failed grading job doesn't block resubmitting, so the step is still open
          submissionStatus = 'IN_PROGRESS';
        } else if (latestAttempt.status === 'SUBMITTED_FOR_REVIEW') {
          submissionStatus = 'SUBMITTED_FOR_REVIEW';
        } else {
          submissionStatus = 'GRADED';
        }
      } else if (isComplete) {
        submissionStatus = 'GRADED';
      }

      progressEntries.push({
        stepId: step.id,
        order: step.order,
        isComplete,
        isUnlocked,
        attemptsMade,
        submissionStatus,
        gradingStatus: attempts.at(-1)?.gradingStatus ?? null,
        grade,
        gradeOverride: stepOverrideDto(solution, original),
        attemptOverride: attemptOverrideDto(step, solution),
        cooldownEndsAt: isStaff
          ? null
          : (cooldownEndsAt(
              step,
              rawSubmissions.at(-1)?.createdAt,
              now,
              solution?.cooldownResetAt,
            )?.toISOString() ?? null),
        attempts,
      });
    }

    // Handle case where all steps are complete
    if (allComplete) {
      currentStepIndex = steps.length - 1;
    }

    const nextStepId =
      currentStepIndex >= 0 && currentStepIndex < steps.length - 1
        ? (steps[currentStepIndex + 1]?.id ?? null)
        : null;

    const completedCount = progressEntries.filter((e) => e.isComplete).length;
    const progressPercent =
      steps.length > 0 ? Math.round((completedCount / steps.length) * 100) : 0;

    return {
      totalSteps: steps.length,
      currentStepIndex: currentStepIndex >= 0 ? currentStepIndex : 0,
      isComplete: allComplete,
      progressPercent,
      nextStepId,
      gradeOverride: assignmentOverrideDto(
        assignmentOverride,
        progressEntries.reduce((sum, entry) => sum + (entry.grade ?? 0), 0),
      ),
      dueDateOverride: dueDateOverrideDto(assignment, dueDateOverride),
      steps: progressEntries,
    };
  }

  async isStepUnlocked(
    user: JwtPayload,
    step: Step,
    assignment: Assignment,
  ): Promise<boolean> {
    return !(await lockedStepIds(this.em, user.id, assignment)).has(step.id);
  }

  async completeStep(stepId: number, user: JwtPayload) {
    const step = await this.findOne(stepId, user);

    await this.em.populate(step, [
      'assignment.course',
      'gradingType',
      'submissionType',
    ]);
    assertCourseNotArchived(step.assignment?.course);

    const isNoSubmission =
      step.submissionType?.type === SubmissionTypeEnum.None ||
      step.submissionType?.type?.toLowerCase() === 'none' ||
      step.gradingType?.type === GradingTypeEnum.NONE;

    let solution: Solution | null = await this.em.findOne(
      Solution,
      { step: { id: step.id }, user: { id: user.id } },
      { populate: ['submissions'] },
    );

    // Only grading finishes a step that takes a submission. This call confirms it, so it
    // must never write a grade or complete a step the student hasn't finished
    if (!isNoSubmission) {
      const grades = solution ? gradesOf(solution) : [];
      if (!solution || solution.submissions.length === 0) {
        throw new ConflictException(
          `Step ${stepId} requires a submission and cannot be marked complete directly`,
        );
      }
      if (!isSolutionComplete(step, solution)) {
        if (grades.length === 0) {
          throw new ConflictException(`Step ${stepId} has not been graded yet`);
        }
        const passed =
          !step.min_score || grades.some((g) => g >= (step.min_score ?? 0));
        throw new ConflictException(
          passed
            ? `Step ${stepId} has not met its completion requirement`
            : `Step ${stepId} requires a minimum score of ${step.min_score} or reaching maximum attempts to continue`,
        );
      }
    }

    // Verify course membership
    const isStudent =
      (await this.em.count(CourseMembership, {
        course: step.assignment.course,
        user: user.id,
        role: CourseMembershipRole.STUDENT,
      })) > 0;

    if (!isStudent && !isAdminOnly(user)) {
      throw new ForbiddenException(`Only enrolled students can complete steps`);
    }

    // Marking a step complete can earn its points, so it stops when submissions do
    await loadOwnDueDates(this.em, [step.assignment], user.id);
    const closed = closedMessage(step.assignment);
    if (
      closed &&
      isNoSubmission &&
      !solution?.isComplete &&
      !isAdminOnly(user)
    ) {
      throw new ConflictException(closed);
    }

    // If sequential, verify step is unlocked
    if (
      step.assignment.stepProgressionMode === StepProgressionModeEnum.SEQUENTIAL
    ) {
      const isUnlocked = await this.isStepUnlocked(user, step, step.assignment);
      if (!isUnlocked) {
        throw new ConflictException(
          `You must complete previous steps before completing this step`,
        );
      }
    }

    if (!solution) {
      const userEntity = await this.em.findOneOrFail(User, { id: user.id });
      solution = this.em.create(Solution, {
        step,
        user: userEntity,
        attempts: 1,
        isComplete: true,
        completedAt: new Date(),
      });
      this.em.persist(solution);
    } else {
      if (isNoSubmission && !solution.isComplete) {
        solution.completedAt = new Date();
      }
      solution.isComplete = true;
      if (solution.attempts === 0) {
        solution.attempts = 1;
      }
    }

    await this.em.flush();

    return {
      success: true,
      isComplete: true,
    };
  }

  async remove(id: number, user: JwtPayload) {
    const step = await this.findOne(id, user);
    await this.em.populate(step, ['assignment.course']);
    assertCourseNotArchived(step.assignment?.course);
    const assignmentId = step.assignment.id;
    // The rows go with the step (on delete cascade); their files are removed after
    const files = await this.em.find(AssignmentAttachment, {
      step: step.id,
      kind: AttachmentKindEnum.FILE,
    });
    try {
      this.em.remove(step);
      await this.em.flush();
      const folder = getAssignmentAttachmentsFolder(assignmentId);
      await Promise.all(
        files.flatMap((file) =>
          file.storedName
            ? [fs.rm(path.join(folder, file.storedName), { force: true })]
            : [],
        ),
      );
      return step;
    } catch {
      throw new ConflictException(
        `Step with id ${id} cannot be removed due to existing references`,
      );
    }
  }
}
