import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { hasAnyRole, hasRole, Role } from '../users/enums/role.enum';
import { stackOf } from '../logging/stackOf';
import { Step } from '../steps/entities/step.entity';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { GraderConfig } from '../grader-configs/entities/grader-config.entity';
import {
  getSystemDefaultConfig,
  resolveConfigForStep,
} from '../grader-configs/graderConfigStore';
import type { GraderConfigUsageStepDto } from '../grader-configs/dto/grader-config.dto';
import { GraderImageBuild } from './entities/grader-image-build.entity';
import { GraderImageBuildStatusEnum } from './enums/graderImageBuild.enum';
import {
  type ImagePlan,
  type ImagePlanConfig,
  planImages,
  topLayer,
} from './graderImageRecipes';
import { gradingFileSha256, upsertBuildRow } from './graderImageRows';
import { GraderImageQueueService } from './graderImageQueue';
import {
  GraderConfigBuildsDto,
  GraderImageBuildDto,
  GraderImageBuildSummaryDto,
  StepGraderBuildDto,
} from './dto/grader-image-build.dto';

interface StepPlan {
  step: Step;
  plan: ImagePlan;
}

function toSummary(row: GraderImageBuild): GraderImageBuildSummaryDto {
  return {
    id: row.id,
    tag: row.tag,
    kind: row.kind,
    status: row.status,
    error: row.error ?? null,
    sizeBytes: row.sizeBytes ?? null,
    queuedAt: row.queuedAt.toISOString(),
    startedAt: row.startedAt?.toISOString() ?? null,
    finishedAt: row.finishedAt?.toISOString() ?? null,
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  };
}

/** A plan, or null when the config's image is no longer approved (runs fail on that anyway). */
function safePlan(
  config: ImagePlanConfig,
  zipSha: string | null,
): ImagePlan | null {
  try {
    return planImages(config, zipSha);
  } catch {
    return null;
  }
}

/**
 * The API's side of setup and grader images: works out which images a config or step
 * needs, records them, and queues builds for the worker. Nothing here talks to Docker.
 */
@Injectable()
export class GraderImageBuildsService {
  private readonly logger = new Logger(GraderImageBuildsService.name);

  constructor(
    private readonly em: EntityManager,
    private readonly queue: GraderImageQueueService,
  ) {}

  // ---------------- Planning ----------------

  /** The step's grading file hash, worked out and saved the first time it's needed. */
  private async stepZipSha(
    em: EntityManager,
    step: Step,
  ): Promise<string | null> {
    if (!step.gradingFileName) return null;
    if (step.gradingFileSha256) return step.gradingFileSha256;
    try {
      step.gradingFileSha256 = await gradingFileSha256(step.gradingFileName);
      await em.flush();
      return step.gradingFileSha256;
    } catch (err) {
      this.logger.warn(
        `Could not hash grading file for step ${step.id}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  /** The images an autograded step's runs use, or null for other steps. */
  private async planStep(
    em: EntityManager,
    stepId: number,
  ): Promise<StepPlan | null> {
    const step = await em.findOne(
      Step,
      { id: stepId },
      { populate: ['gradingType'] },
    );
    if (!step || step.gradingType.type !== GradingTypeEnum.AUTOGRADE) {
      return null;
    }
    const config = await resolveConfigForStep(em, stepId);
    const zipSha = config.buildCommand?.trim()
      ? await this.stepZipSha(em, step)
      : null;
    const plan = safePlan(config, zipSha);
    return plan ? { step, plan } : null;
  }

  /** Autograded steps that grade with this config (for the default: steps without one). */
  private async stepIdsUsing(
    em: EntityManager,
    config: GraderConfig,
  ): Promise<number[]> {
    const rows = await em.execute<{ id: number }[]>(
      `select st."id" from "step" st
      join "grading_type" gt on gt."id" = st."grading_type_id"
      where gt."type" = ? and ${
        config.isSystemDefault
          ? '(st."grader_config_id" is null or st."grader_config_id" = ?)'
          : 'st."grader_config_id" = ?'
      }
      order by st."id"`,
      [GradingTypeEnum.AUTOGRADE, config.id],
    );
    return rows.map((row) => Number(row.id));
  }

  // ---------------- Queueing ----------------

  /** Queue the rows (parents first). A rebuild queues every one again, built from scratch. */
  private async enqueue(
    em: EntityManager,
    rows: GraderImageBuild[],
    force: boolean,
  ) {
    const seen = new Set<string>();
    const unique = rows.filter(
      (row) => !seen.has(row.tag) && seen.add(row.tag),
    );
    if (force) {
      for (const row of unique) {
        if (row.status !== GraderImageBuildStatusEnum.BUILDING) {
          row.status = GraderImageBuildStatusEnum.QUEUED;
          row.error = null;
          row.queuedAt = new Date();
        }
      }
      await em.flush();
    }
    for (const row of unique) {
      // READY and FAILED rows are left alone unless rebuilt: same inputs, same result
      if (force || row.status === GraderImageBuildStatusEnum.QUEUED) {
        await this.queue.enqueueBuild(row.tag, force);
      }
    }
  }

  private async rowsForStep(em: EntityManager, stepId: number) {
    const target = await this.planStep(em, stepId);
    if (!target?.plan.usesSetupImages) return [];
    const rows: GraderImageBuild[] = [];
    if (target.plan.setup) {
      rows.push(await upsertBuildRow(em, target.plan.setup, null));
    }
    if (target.plan.grader) {
      rows.push(
        await upsertBuildRow(
          em,
          target.plan.grader,
          target.step.gradingFileName ?? null,
        ),
      );
    }
    return rows;
  }

  /**
   * Queue the images a step needs, after its grading file or config changed. Never throws:
   * a step still saves when Redis is down, and the worker queues leftover builds on start.
   */
  async queueForStep(stepId: number): Promise<void> {
    try {
      const em = this.em.fork();
      await this.enqueue(em, await this.rowsForStep(em, stepId), false);
    } catch (err) {
      this.logger.error(
        `Could not queue image builds for step ${stepId}`,
        stackOf(err),
      );
    }
  }

  /**
   * Queue the images a config needs: its setup image, and a grader image for each step
   * using it. `force` rebuilds them all from scratch (e.g. to pick up newer packages).
   * Never throws for queueing problems, so saving a config still works without Redis.
   */
  async queueForConfig(configId: number, force = false): Promise<void> {
    try {
      const em = this.em.fork();
      const config = await em.findOne(GraderConfig, { id: configId });
      if (!config) return;
      const rows: GraderImageBuild[] = [];
      const setup = safePlan(config, null)?.setup;
      if (setup) rows.push(await upsertBuildRow(em, setup, null));
      for (const stepId of await this.stepIdsUsing(em, config)) {
        rows.push(...(await this.rowsForStep(em, stepId)));
      }
      await this.enqueue(em, rows, force);
    } catch (err) {
      this.logger.error(
        `Could not queue image builds for config ${configId}`,
        stackOf(err),
      );
    }
  }

  // ---------------- Reading ----------------

  private async rowByTag(em: EntityManager, tag: string | undefined) {
    return tag ? em.findOne(GraderImageBuild, { tag }) : null;
  }

  /** A config's setup image and each using step's image, for the config page. */
  async buildsForConfig(
    config: GraderConfig,
    steps: GraderConfigUsageStepDto[],
  ): Promise<GraderConfigBuildsDto> {
    const em = this.em.fork();
    const base = safePlan(config, null);
    const setupRow = await this.rowByTag(em, base?.setup?.tag);
    const result: GraderConfigBuildsDto = {
      usesSetupImages: base?.usesSetupImages ?? false,
      setupImage: setupRow ? toSummary(setupRow) : null,
      steps: [],
    };
    for (const usage of steps) {
      // A step may add its own build command, so every step is planned
      const target = await this.planStep(em, usage.stepId);
      if (!target?.plan.usesSetupImages) continue;
      result.usesSetupImages = true;
      const row = await this.rowByTag(em, topLayer(target.plan)?.tag);
      result.steps.push({
        ...usage,
        hasGradingFile: !!target.step.gradingFileName,
        build: row ? toSummary(row) : null,
      });
    }
    return result;
  }

  private requireAuthor(user: JwtPayload) {
    if (!hasAnyRole(user, Role.TEACHER, Role.PLATFORM_ADMIN)) {
      throw new ForbiddenException('Only teachers can view grader images');
    }
  }

  /** The image a step's runs use, for the step editor. The course's teacher or an admin. */
  async forStep(stepId: number, user: JwtPayload): Promise<StepGraderBuildDto> {
    this.requireAuthor(user);
    const em = this.em.fork();
    const step = await em.findOne(
      Step,
      { id: stepId },
      { populate: ['assignment.course'] },
    );
    const allowed =
      step &&
      (hasRole(user, Role.PLATFORM_ADMIN) ||
        step.assignment.course.teacher.id === user.id);
    if (!step || !allowed) {
      throw new NotFoundException(`Step with id ${stepId} not found`);
    }
    const target = await this.planStep(em, stepId);
    const top = target ? topLayer(target.plan) : null;
    const row = await this.rowByTag(em, top?.tag);
    return {
      graderConfigId: step.graderConfig?.id ?? null,
      buildCommand: step.buildCommand ?? null,
      usesSetupImages: target?.plan.usesSetupImages ?? false,
      build: row ? toSummary(row) : null,
    };
  }

  /**
   * Tags the user may see: setup images of their configs and the app default, and the
   * images of steps in courses they teach. Builds are shared by tag, so this is checked
   * against what the user's own configs and steps would use.
   */
  private async visibleTags(
    em: EntityManager,
    user: JwtPayload,
  ): Promise<Set<string>> {
    const tags = new Set<string>();
    const configs = await em.find(GraderConfig, {
      $or: [{ owner: user.id }, { isSystemDefault: true }],
    });
    for (const config of configs) {
      const tag = safePlan(config, null)?.setup?.tag;
      if (tag) tags.add(tag);
    }
    const steps = await em.execute<{ id: number }[]>(
      `select st."id" from "step" st
      join "grading_type" gt on gt."id" = st."grading_type_id"
      join "assignment" a on a."id" = st."assignment_id"
      join "course" c on c."id" = a."course_id"
      where gt."type" = ? and c."teacher_id" = ?`,
      [GradingTypeEnum.AUTOGRADE, user.id],
    );
    for (const { id } of steps) {
      const target = await this.planStep(em, Number(id));
      if (target?.plan.setup) tags.add(target.plan.setup.tag);
      if (target?.plan.grader) tags.add(target.plan.grader.tag);
    }
    // Images earlier runs in their courses used, after the config or grader changed
    const used = await em.execute<{ tag: string }[]>(
      `select distinct b."tag" from "grading_run" r
      join "grader_image_build" b on b."id" = r."image_build_id"
      join "submission" s on s."id" = r."submission_id"
      join "solution" sol on sol."id" = s."solution_id"
      join "step" st on st."id" = sol."step_id"
      join "assignment" a on a."id" = st."assignment_id"
      join "course" c on c."id" = a."course_id"
      where c."teacher_id" = ?`,
      [user.id],
    );
    for (const { tag } of used) tags.add(tag);
    return tags;
  }

  /** One build with its Dockerfile and log. */
  async findOne(id: number, user: JwtPayload): Promise<GraderImageBuildDto> {
    this.requireAuthor(user);
    const em = this.em.fork();
    const row = await em.findOne(GraderImageBuild, { id });
    const allowed =
      row &&
      (hasRole(user, Role.PLATFORM_ADMIN) ||
        (await this.visibleTags(em, user)).has(row.tag));
    if (!row || !allowed) {
      throw new NotFoundException(`Image build with id ${id} not found`);
    }
    return {
      ...toSummary(row),
      dockerfile: row.dockerfile,
      log: row.log ?? null,
      logTruncated: row.logTruncated,
    };
  }

  // ---------------- Pruning ----------------

  /** Every tag a current config or autograded step would use. */
  async currentTags(): Promise<Set<string>> {
    const em = this.em.fork();
    const tags = new Set<string>();
    const configs = await em.find(GraderConfig, {});
    if (!configs.some((c) => c.isSystemDefault)) {
      configs.push(await getSystemDefaultConfig(em));
    }
    for (const config of configs) {
      const tag = safePlan(config, null)?.setup?.tag;
      if (tag) tags.add(tag);
    }
    const steps = await em.execute<{ id: number }[]>(
      `select st."id" from "step" st
      join "grading_type" gt on gt."id" = st."grading_type_id"
      where gt."type" = ?`,
      [GradingTypeEnum.AUTOGRADE],
    );
    for (const { id } of steps) {
      const target = await this.planStep(em, Number(id));
      if (target?.plan.setup) tags.add(target.plan.setup.tag);
      if (target?.plan.grader) tags.add(target.plan.grader.tag);
    }
    return tags;
  }
}
