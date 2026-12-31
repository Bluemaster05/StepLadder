import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';
import { Readable } from 'stream';
import type { JwtPayload } from '../common/types/JwtPayload.interface';
import {
  getGradingFilesDir,
  getUploadTempDir,
} from '../common/functions/storagePaths';
import { GraderConfig } from '../grader-configs/entities/grader-config.entity';
import { GraderConfigsService } from '../grader-configs/grader-configs.service';
import {
  getPlatformSettings,
  getSystemDefaultConfig,
} from '../grader-configs/graderConfigStore';
import {
  graderFingerprint,
  isUsableCheck,
  stepGraderState,
  type GraderCheck,
} from '../grader-configs/graderCheck';
import { StepGraderStateEnum } from '../grader-configs/enums/stepGraderState.enum';
import { gradingFileSha256 } from '../grader-images/graderImageRows';
import {
  checkGraderSettings,
  pickGraderSettings,
  type GraderSettings,
} from '../grader-configs/graderConfigValues';
import { GradingTypeService } from '../grading-type/grading-type.service';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { Assignment } from '../assignments/entities/assignment.entity';
import { Course } from '../courses/entities/course.entity';
import { assertCourseNotArchived } from '../courses/archivedCourse';
import { Step } from '../steps/entities/step.entity';
import { StepsService } from '../steps/steps.service';
import { orderByLastVisit } from '../courses/orderByLastVisit';
import { stackOf } from '../logging/stackOf';
import { Lab } from './entities/lab.entity';
import {
  LabStepAssignmentOptionDto,
  LabStepOptionDto,
  LabStepTargetsDto,
  SaveLabToStepDto,
  SavedLabToStepDto,
} from './dto/lab-step.dto';
import { settingsDifferences } from './labStepSettings';
import { isCurrentCheck } from './labs.service';

/**
 * "Save to a step" from a lab: puts the lab's grader zip, build command and settings on a
 * step of a course the teacher teaches. Steps are changed through StepsService, so the
 * usual step rules (and grader image builds) apply.
 */
@Injectable()
export class LabStepsService {
  private readonly logger = new Logger(LabStepsService.name);

  constructor(
    private readonly em: EntityManager,
    private readonly configs: GraderConfigsService,
    private readonly steps: StepsService,
    private readonly gradingTypes: GradingTypeService,
  ) {}

  private async findOwned(id: number, user: JwtPayload): Promise<Lab> {
    const lab = await this.em.findOne(
      Lab,
      { id, owner: user.id },
      { populate: ['sourceConfig'] },
    );
    if (!lab) {
      throw new NotFoundException(`Lab with id ${id} not found`);
    }
    return lab;
  }

  /**
   * The configs and courses the lab can be saved to. Assignments and steps are asked for once
   * a course and assignment are picked, so a teacher with years of work doesn't load it all.
   * Courses are most recently opened first, and the suggestion is in the first with steps.
   */
  async targets(labId: number, user: JwtPayload): Promise<LabStepTargetsDto> {
    const lab = await this.findOwned(labId, user);
    const configs = await this.configs.list(user);
    const mine = { teacher: user.id, archivedAt: null };
    const courses = await orderByLastVisit(
      this.em,
      user.id,
      await this.em.find(Course, mine),
      (course) => ({ id: course.id, addedAt: course.createdAt! }),
    );
    const withSteps = await this.em.find(
      Course,
      { ...mine, assignments: { $some: { steps: { $some: {} } } } },
      { fields: ['id'] },
    );
    const idsWithSteps = new Set(withSteps.map((course) => course.id));
    const startIn = courses.find((course) => idsWithSteps.has(course.id));
    const suggested = startIn
      ? await this.em.findOne(
          Assignment,
          { course: startIn.id, steps: { $some: {} } },
          { orderBy: { id: 'asc' } },
        )
      : null;
    return {
      configs: configs.map((config) => ({
        id: config.id,
        name: config.name,
        isSystemDefault: config.isSystemDefault,
        isLabSource: lab.sourceConfig?.id === config.id,
        canEdit: config.canEdit,
        stepCount: config.usageCount,
        differences: settingsDifferences(lab.settings, config),
      })),
      courses: courses.map(({ id, title }) => ({ id, title })),
      suggested: suggested && {
        courseId: suggested.course.id,
        assignmentId: suggested.id,
      },
    };
  }

  /** The assignments of a course this teacher teaches. */
  async targetAssignments(
    courseId: number,
    user: JwtPayload,
  ): Promise<LabStepAssignmentOptionDto[]> {
    const course = await this.em.count(Course, {
      id: courseId,
      teacher: user.id,
    });
    if (course === 0) {
      throw new NotFoundException(`Course with id ${courseId} not found`);
    }
    const assignments = await this.em.find(
      Assignment,
      { course: courseId },
      { orderBy: { id: 'asc' }, fields: ['title'] },
    );
    return assignments.map(({ id, title }) => ({ id, title }));
  }

  /** The steps of an assignment in a course this teacher teaches. */
  async targetSteps(
    assignmentId: number,
    user: JwtPayload,
  ): Promise<LabStepOptionDto[]> {
    const assignment = await this.em.count(Assignment, {
      id: assignmentId,
      course: { teacher: user.id },
    });
    if (assignment === 0) {
      throw new NotFoundException(
        `Assignment with id ${assignmentId} not found`,
      );
    }
    const steps = await this.em.find(
      Step,
      { assignment: assignmentId },
      {
        populate: ['gradingType', 'graderConfig'],
        orderBy: { order: 'asc', id: 'asc' },
      },
    );
    const submissions = await this.submissionCounts(steps.map((s) => s.id));
    const defaultConfig = await getSystemDefaultConfig(this.em);
    const states = new Map<number, StepGraderStateEnum>();
    for (const step of steps) {
      states.set(step.id, await this.stateOf(step));
    }
    return steps.map((step) => {
      const autograded = step.gradingType.type === GradingTypeEnum.AUTOGRADE;
      const config = step.graderConfig ?? defaultConfig;
      return {
        id: step.id,
        title: step.title ?? `Step ${step.order}`,
        order: step.order,
        isDraft: step.isDraft,
        autograded,
        hasGrader: !!step.gradingFileName,
        configName: autograded ? config.name : null,
        configId: autograded ? config.id : null,
        points: step.points,
        submissionCount: submissions.get(step.id) ?? 0,
        graderState: states.get(step.id) ?? StepGraderStateEnum.NOT_CHECKED,
      };
    });
  }

  /** Put the lab's grader and settings on an existing step or a new draft step. */
  async save(
    labId: number,
    user: JwtPayload,
    dto: SaveLabToStepDto,
  ): Promise<SavedLabToStepDto> {
    const lab = await this.findOwned(labId, user);
    if (!lab.graderFileName) {
      throw new BadRequestException(
        'Upload a grader zip to the lab before saving it to a step',
      );
    }

    // Check everything first, so a refusal changes nothing
    const target = await this.resolveTarget(dto, user);
    const config = await this.resolveConfig(dto, user);
    if (config.writesSettings) {
      const problems = checkGraderSettings(
        lab.settings,
        await getPlatformSettings(this.em),
      );
      if (problems.length > 0) throw new BadRequestException(problems);
    }
    const autograde = (await this.gradingTypes.findAll()).find(
      (type) => type.type === GradingTypeEnum.AUTOGRADE,
    );
    if (!autograde) {
      throw new BadRequestException('Autograding is not set up on this server');
    }

    // The step gets a copy: the lab's zip is deleted when the lab gets a new one
    const file = await this.copyAsUpload(lab);
    // What to undo if a later step fails, so a failed save leaves nothing changed
    let createdConfig: GraderConfig | null = null;
    let overwritten: { id: number; before: GraderSettings } | null = null;
    let createdStepId: number | null = null;
    let result: SavedLabToStepDto;
    try {
      let saved: GraderConfig;
      if (!config.existing) {
        saved = createdConfig = await this.createConfig(lab, user, dto);
      } else {
        saved = config.existing;
        if (dto.updateConfig) {
          overwritten = { id: saved.id, before: pickGraderSettings(saved) };
          await this.configs.update(saved.id, user, lab.settings);
        }
      }

      const stepValues = {
        grading_type_id: autograde.id,
        grader_config_id: saved.id,
        build_command: lab.buildCommand ?? null,
      };
      let stepId: number;
      if (target.kind === 'existing') {
        stepId = target.step.id;
      } else {
        // A draft first, with no grader yet, so a failure below leaves a step id to delete
        const draft = await this.steps.create(
          {
            ...stepValues,
            assignment_id: target.assignment.id,
            title: dto.stepTitle?.trim() || lab.name,
            is_draft: true,
            points: lab.totalPoints,
          },
          user,
        );
        stepId = createdStepId = draft.id;
      }
      const step = await this.steps.update(
        stepId,
        {
          ...stepValues,
          ...(target.kind === 'existing' &&
            dto.usePoints && { points: lab.totalPoints }),
        },
        user,
        file,
        await this.checkFor(lab, saved.id),
      );

      const assignment =
        target.kind === 'existing' ? target.step.assignment : target.assignment;
      result = {
        stepId: step.id,
        stepTitle: step.title ?? lab.name,
        assignmentId: assignment.id,
        courseId: assignment.course.id,
        created: target.kind === 'new',
        configId: saved.id,
        configName: saved.name,
        graderState: await this.stateOf(
          await this.em.findOneOrFail(
            Step,
            { id: step.id },
            { populate: ['graderConfig'] },
          ),
        ),
      };
    } catch (err) {
      await this.undo(user, createdStepId, createdConfig, overwritten);
      throw err;
    } finally {
      // Moved into place on success; left in the temp folder on failure
      await fs.rm(file.path, { force: true });
    }

    // The lab now belongs to this config, for "Update <config>" next time. The step is
    // saved either way, so a failure here is only logged.
    await this.em
      .nativeUpdate(Lab, { id: lab.id }, { sourceConfig: result.configId })
      .catch((err: unknown) =>
        this.logger.error(
          `Failed to link lab ${lab.id} to config ${result.configId}`,
          stackOf(err),
        ),
      );
    return result;
  }

  /** Put back what a failed save changed: the new step, the new config, an overwritten config. */
  private async undo(
    user: JwtPayload,
    createdStepId: number | null,
    createdConfig: GraderConfig | null,
    overwritten: { id: number; before: GraderSettings } | null,
  ): Promise<void> {
    // Drop half-applied changes (e.g. a step update that failed before its flush), so the
    // writes below don't save them
    this.em.clear();
    const attempt = async (what: string, work: () => Promise<unknown>) => {
      try {
        await work();
      } catch (err) {
        this.logger.error(
          `Failed to undo a save to a step: ${what}`,
          stackOf(err),
        );
      }
    };
    if (createdStepId !== null) {
      const stepId = createdStepId;
      await attempt(`delete step ${stepId}`, async () => {
        const step = await this.em.findOne(Step, { id: stepId });
        await this.steps.remove(stepId, user);
        if (step?.gradingFileName) {
          await fs.rm(
            path.join(
              getGradingFilesDir(),
              path.basename(step.gradingFileName),
            ),
            { force: true },
          );
        }
      });
    }
    if (createdConfig) {
      const configId = createdConfig.id;
      await attempt(`remove config ${configId}`, () =>
        this.configs.remove(configId, user),
      );
    }
    if (overwritten) {
      const { id, before } = overwritten;
      await attempt(`restore config ${id}`, () =>
        this.configs.update(id, user, before),
      );
    }
  }

  // ---------------- helpers ----------------

  /**
   * The lab's grader check, if it holds for the step too: the step may use a config with
   * other settings than the lab's.
   */
  private async checkFor(
    lab: Lab,
    configId: number,
  ): Promise<GraderCheck | undefined> {
    const check = lab.graderCheck;
    if (!check || !isUsableCheck(check) || !isCurrentCheck(lab)) {
      return undefined;
    }
    const config = await this.em
      .fork()
      .findOneOrFail(GraderConfig, { id: configId });
    const same =
      check.fingerprint ===
      graderFingerprint(check.graderSha256, lab.buildCommand, config);
    return same ? check : undefined;
  }

  /** With the step's config loaded. */
  private async stateOf(step: Step): Promise<StepGraderStateEnum> {
    // Most steps, so the rest isn't looked up for them
    if (!step.graderCheck) return StepGraderStateEnum.NOT_CHECKED;
    return stepGraderState(
      step,
      step.graderConfig ?? (await getSystemDefaultConfig(this.em)),
      await getPlatformSettings(this.em),
      () =>
        step.gradingFileSha256
          ? Promise.resolve(step.gradingFileSha256)
          : gradingFileSha256(step.gradingFileName ?? ''),
    );
  }

  private async resolveTarget(
    dto: SaveLabToStepDto,
    user: JwtPayload,
  ): Promise<
    { kind: 'existing'; step: Step } | { kind: 'new'; assignment: Assignment }
  > {
    if (dto.target === 'existing') {
      const step = await this.em.findOne(
        Step,
        { id: dto.stepId, assignment: { course: { teacher: user.id } } },
        { populate: ['assignment.course'] },
      );
      if (!step) {
        throw new NotFoundException(
          `Step ${dto.stepId} not found in a course you teach`,
        );
      }
      assertCourseNotArchived(step.assignment.course);
      return { kind: 'existing', step };
    }
    const assignment = await this.em.findOne(
      Assignment,
      { id: dto.assignmentId, course: { teacher: user.id } },
      { populate: ['course'] },
    );
    if (!assignment) {
      throw new NotFoundException(
        `Assignment ${dto.assignmentId} not found in a course you teach`,
      );
    }
    assertCourseNotArchived(assignment.course);
    return { kind: 'new', assignment };
  }

  /**
   * Which config the step will use. `existing` is null for a new config; `writesSettings`
   * says the lab's settings get saved into a config (new, or overwriting one).
   */
  private async resolveConfig(
    dto: SaveLabToStepDto,
    user: JwtPayload,
  ): Promise<{ existing: GraderConfig | null; writesSettings: boolean }> {
    if (dto.config === 'new') {
      if (!dto.configName?.trim()) {
        throw new BadRequestException('Name the new config');
      }
      return { existing: null, writesSettings: true };
    }
    const config = await this.em.findOne(
      GraderConfig,
      { id: dto.configId },
      { populate: ['owner'] },
    );
    // A step can only use the app default or the course teacher's (here: your) configs
    if (!config || (!config.isSystemDefault && config.owner?.id !== user.id)) {
      throw new NotFoundException(`Grader config ${dto.configId} not found`);
    }
    if (dto.updateConfig) {
      const listed = await this.configs.findOne(config.id, user);
      if (!listed.canEdit) {
        throw new ForbiddenException(
          config.isSystemDefault
            ? "Only platform admins can change the app default config. Use it as it is, or save the lab's settings as a new config."
            : 'You can only change your own grader configs',
        );
      }
    }
    return { existing: config, writesSettings: !!dto.updateConfig };
  }

  /** A new config holding the lab's settings. */
  private async createConfig(
    lab: Lab,
    user: JwtPayload,
    dto: SaveLabToStepDto,
  ): Promise<GraderConfig> {
    const created = await this.configs.create(user, {
      ...lab.settings,
      name: dto.configName?.trim() || lab.name,
      description: null,
      notes: null,
    });
    return this.em.findOneOrFail(GraderConfig, { id: created.id });
  }

  /** A copy of the lab's grader zip in the upload folder, as StepsService takes uploads. */
  private async copyAsUpload(lab: Lab): Promise<Express.Multer.File> {
    const source = path.join(
      getGradingFilesDir(),
      path.basename(lab.graderFileName ?? ''),
    );
    const dir = getUploadTempDir();
    await fs.mkdir(dir, { recursive: true });
    const filename = `${randomUUID()}.upload`;
    const filePath = path.join(dir, filename);
    try {
      await fs.copyFile(source, filePath);
    } catch {
      throw new BadRequestException(
        "The lab's grader zip is missing. Upload it again.",
      );
    }
    const { size } = await fs.stat(filePath);
    return {
      fieldname: 'file',
      originalname: lab.graderOriginalName ?? 'grader.zip',
      encoding: '7bit',
      mimetype: 'application/zip',
      size,
      destination: dir,
      filename,
      path: filePath,
      buffer: Buffer.alloc(0),
      stream: Readable.from([]),
    };
  }

  private async submissionCounts(
    stepIds: number[],
  ): Promise<Map<number, number>> {
    if (stepIds.length === 0) return new Map();
    const rows = await this.em.execute<{ step_id: number; n: number }[]>(
      // Students with a submission: a check-off makes a solution row with none
      `select sol."step_id", count(distinct sol."user_id")::int as "n" from "solution" sol join "submission" sub on sub."solution_id" = sol."id" where sol."step_id" in (${stepIds.map(() => '?').join(', ')}) group by sol."step_id"`,
      stepIds,
    );
    return new Map(rows.map((row) => [Number(row.step_id), row.n]));
  }
}
