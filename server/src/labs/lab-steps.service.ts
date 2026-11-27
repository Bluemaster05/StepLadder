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
import { getPlatformSettings } from '../grader-configs/graderConfigStore';
import { checkGraderSettings } from '../grader-configs/graderConfigValues';
import { GradingTypeService } from '../grading-type/grading-type.service';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { Assignment } from '../assignments/entities/assignment.entity';
import { Step } from '../steps/entities/step.entity';
import { StepsService } from '../steps/steps.service';
import { stackOf } from '../logging/stackOf';
import { Lab } from './entities/lab.entity';
import {
  LabStepTargetsDto,
  SaveLabToStepDto,
  SavedLabToStepDto,
} from './dto/lab-step.dto';
import { settingsDifferences } from './labStepSettings';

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

  /** The configs and steps (in courses this teacher teaches) the lab can be saved to. */
  async targets(labId: number, user: JwtPayload): Promise<LabStepTargetsDto> {
    const lab = await this.findOwned(labId, user);
    const configs = await this.configs.list(user);

    const assignments = await this.em.find(
      Assignment,
      { course: { teacher: user.id } },
      {
        populate: ['course'],
        orderBy: { course: { title: 'asc' }, id: 'asc' },
      },
    );
    const steps = await this.em.find(
      Step,
      { assignment: { course: { teacher: user.id } } },
      {
        populate: ['gradingType', 'graderConfig'],
        orderBy: { order: 'asc', id: 'asc' },
      },
    );
    const submissions = await this.submissionCounts(steps.map((s) => s.id));
    const defaultConfig = configs.find((c) => c.isSystemDefault) ?? null;

    const courses = new Map<number, LabStepTargetsDto['courses'][number]>();
    const byAssignment = new Map<
      number,
      LabStepTargetsDto['courses'][number]['assignments'][number]
    >();
    for (const assignment of assignments) {
      const course = assignment.course;
      if (!courses.has(course.id)) {
        courses.set(course.id, {
          id: course.id,
          title: course.title,
          assignments: [],
        });
      }
      const entry = { id: assignment.id, title: assignment.title, steps: [] };
      byAssignment.set(assignment.id, entry);
      courses.get(course.id)?.assignments.push(entry);
    }
    for (const step of steps) {
      const autograded = step.gradingType.type === GradingTypeEnum.AUTOGRADE;
      byAssignment.get(step.assignment.id)?.steps.push({
        id: step.id,
        title: step.title ?? `Step ${step.order}`,
        order: step.order,
        isDraft: step.isDraft,
        autograded,
        hasGrader: !!step.gradingFileName,
        configName: autograded
          ? (step.graderConfig?.name ?? defaultConfig?.name ?? null)
          : null,
        configId: autograded
          ? (step.graderConfig?.id ?? defaultConfig?.id ?? null)
          : null,
        points: step.points,
        submissionCount: submissions.get(step.id) ?? 0,
      });
    }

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
      courses: [...courses.values()],
    };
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
    let created: GraderConfig | null = null;
    try {
      const saved = await this.writeConfig(lab, user, dto, config.existing);
      if (!config.existing) created = saved;

      const stepValues = {
        grading_type_id: autograde.id,
        grader_config_id: saved.id,
        build_command: lab.buildCommand ?? null,
      };
      const step =
        target.kind === 'existing'
          ? await this.steps.update(
              target.step.id,
              {
                ...stepValues,
                ...(dto.usePoints && { points: lab.totalPoints }),
              },
              user,
              file,
            )
          : await this.steps.create(
              {
                ...stepValues,
                assignment_id: target.assignment.id,
                title: dto.stepTitle?.trim() || lab.name,
                is_draft: true,
                points: lab.totalPoints,
              },
              user,
              file,
            );

      // The lab now belongs to this config, for "Update <config>" next time
      lab.sourceConfig = saved;
      await this.em.flush();

      const assignment =
        target.kind === 'existing' ? target.step.assignment : target.assignment;
      return {
        stepId: step.id,
        stepTitle: step.title ?? lab.name,
        assignmentId: assignment.id,
        courseId: assignment.course.id,
        created: target.kind === 'new',
        configId: saved.id,
        configName: saved.name,
      };
    } catch (err) {
      // Don't leave a config behind for a step that wasn't saved
      if (created) {
        await this.configs
          .remove(created.id, user)
          .catch((cleanup: unknown) =>
            this.logger.error(
              `Failed to remove config ${created?.id}`,
              stackOf(cleanup),
            ),
          );
      }
      throw err;
    } finally {
      // Moved into place on success; left in the temp folder on failure
      await fs.rm(file.path, { force: true });
    }
  }

  // ---------------- helpers ----------------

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

  /** Create the new config, or overwrite the chosen one if asked; returns the step's config. */
  private async writeConfig(
    lab: Lab,
    user: JwtPayload,
    dto: SaveLabToStepDto,
    existing: GraderConfig | null,
  ): Promise<GraderConfig> {
    if (!existing) {
      const created = await this.configs.create(user, {
        ...lab.settings,
        name: dto.configName?.trim() ?? lab.name,
        description: null,
        notes: null,
      });
      return this.em.findOneOrFail(GraderConfig, { id: created.id });
    }
    if (dto.updateConfig) {
      await this.configs.update(existing.id, user, lab.settings);
    }
    return existing;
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
      `select "step_id", count(*)::int as "n" from "solution" where "step_id" in (${stepIds.map(() => '?').join(', ')}) group by "step_id"`,
      stepIds,
    );
    return new Map(rows.map((row) => [Number(row.step_id), row.n]));
  }
}
