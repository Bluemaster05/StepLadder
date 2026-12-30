import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager, type FilterQuery } from '@mikro-orm/postgresql';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import {
  canViewPlatform,
  hasAnyRole,
  hasRole,
  Role,
} from '../users/enums/role.enum';
import { stackOf } from '../logging/stackOf';
import { queuePositions } from '../common/functions/queuePositions';
import { Step } from '../steps/entities/step.entity';
import { Lab } from '../labs/entities/lab.entity';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { GraderConfig } from '../grader-configs/entities/grader-config.entity';
import { getSystemDefaultConfig } from '../grader-configs/graderConfigStore';
import { pageOf, type PageQueryDto } from '../common/dto/page.dto';
import type { GraderConfigUsageStepDto } from '../grader-configs/dto/grader-config.dto';
import { GraderImageBuild } from './entities/grader-image-build.entity';
import { GraderImageBuildStatusEnum } from './enums/graderImageBuild.enum';
import {
  type ImagePlan,
  type ImagePlanConfig,
  type LayerRecipe,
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

/** Something that uses an image: what the storage page shows as its purpose. */
export interface ImageUsage {
  type: 'CONFIG' | 'STEP' | 'LAB';
  id: number;
  label: string;
  /** The teacher it belongs to (null for the app default config) */
  ownerId: number | null;
  /** Would be used by the next run. False for a lab's earlier runs. */
  current: boolean;
}

interface StepPlan {
  step: Step;
  plan: ImagePlan;
}

/** Which autograded steps to plan. */
type StepFilter =
  | { ids: number[] }
  | { teacherId: number }
  | { config: GraderConfig }
  | { all: true };

function toSummary(
  row: GraderImageBuild,
  queuePosition: number | null,
): GraderImageBuildSummaryDto {
  return {
    id: row.id,
    tag: row.tag,
    kind: row.kind,
    status: row.status,
    error: row.error ?? null,
    retryable: row.retryable,
    sizeBytes: row.sizeBytes ?? null,
    queuedAt: row.queuedAt.toISOString(),
    queuePosition,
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

  /**
   * Autograded steps matching the filter whose runs may need an image of their own, with
   * their configs, in one query. Most steps use the plain platform image, so loading those
   * (with their instructions) only to leave them out is slow. The step's text isn't loaded.
   */
  private findSteps(
    em: EntityManager,
    filter: StepFilter,
    defaultConfig: GraderConfig,
  ): Promise<Step[]> {
    const needsImage: FilterQuery<Step>[] = [
      { buildCommand: { $ne: null } },
      { graderConfig: { setupCommand: { $ne: null } } },
      { graderConfig: { allowDocker: true } },
    ];
    if (defaultConfig.setupCommand?.trim() || defaultConfig.allowDocker) {
      needsImage.push({ graderConfig: null });
    }
    const autograde = {
      gradingType: { type: GradingTypeEnum.AUTOGRADE },
      $and: [{ $or: needsImage }],
    };
    const options = {
      populate: ['graderConfig'] as const,
      exclude: ['step_html', 'step_rich_text', 'gradingNotes'] as const,
      orderBy: { id: 'asc' as const },
    };
    if ('ids' in filter) {
      return em.find(Step, { ...autograde, id: { $in: filter.ids } }, options);
    }
    if ('teacherId' in filter) {
      return em.find(
        Step,
        { ...autograde, assignment: { course: { teacher: filter.teacherId } } },
        options,
      );
    }
    if ('config' in filter) {
      const { config } = filter;
      return em.find(
        Step,
        config.isSystemDefault
          ? {
              ...autograde,
              $or: [{ graderConfig: null }, { graderConfig: config.id }],
            }
          : { ...autograde, graderConfig: config.id },
        options,
      );
    }
    return em.find(Step, autograde, options);
  }

  /**
   * The images each matching step's runs use, worked out in memory from one query (plus the
   * app default config, and a zip hash the first time a step needs one). Steps whose runs
   * use the plain platform image are left out.
   */
  private async planSteps(
    em: EntityManager,
    filter: StepFilter,
  ): Promise<StepPlan[]> {
    const defaultConfig = await getSystemDefaultConfig(em);
    const steps = await this.findSteps(em, filter, defaultConfig);
    const plans: StepPlan[] = [];
    for (const step of steps) {
      const config = step.graderConfig ?? defaultConfig;
      const buildCommand = step.buildCommand?.trim() || null;
      if (!config.setupCommand?.trim() && !buildCommand && !config.allowDocker)
        continue;
      const zipSha = buildCommand ? await this.stepZipSha(em, step) : null;
      const plan = safePlan(
        {
          image: config.image,
          setupCommand: config.setupCommand,
          allowDocker: config.allowDocker,
          buildCommand,
          unwrapSingleFolder: config.unwrapSingleFolder,
        },
        zipSha,
      );
      if (plan) plans.push({ step, plan });
    }
    return plans;
  }

  /** Build rows by tag, in one query. */
  private async rowsByTag(
    em: EntityManager,
    tags: (string | undefined)[],
  ): Promise<Map<string, GraderImageBuild>> {
    const wanted = tags.filter((tag): tag is string => !!tag);
    if (wanted.length === 0) return new Map();
    const rows = await em.find(GraderImageBuild, { tag: { $in: wanted } });
    return new Map(rows.map((row) => [row.tag, row]));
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
      // READY rows, and rows whose command failed, are left alone unless rebuilt: same
      // inputs, same result. A server-side failure is worth another try.
      const retry =
        row.status === GraderImageBuildStatusEnum.FAILED && row.retryable;
      if (force || row.status === GraderImageBuildStatusEnum.QUEUED || retry) {
        await this.queue.enqueueBuild(row.tag, force);
      }
    }
  }

  /** The build rows for a step's plan (created if missing), parent first. */
  private async rowsForPlan(em: EntityManager, target: StepPlan) {
    const layers = [target.plan.setup, target.plan.grader].filter(
      (layer): layer is LayerRecipe => layer !== null,
    );
    const rows: GraderImageBuild[] = [];
    for (const layer of layers) {
      rows.push(
        await upsertBuildRow(
          em,
          layer,
          layer === target.plan.grader
            ? (target.step.gradingFileName ?? null)
            : null,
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
      const rows: GraderImageBuild[] = [];
      for (const target of await this.planSteps(em, { ids: [stepId] })) {
        rows.push(...(await this.rowsForPlan(em, target)));
      }
      await this.enqueue(em, rows, false);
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
      for (const target of await this.planSteps(em, { config })) {
        rows.push(...(await this.rowsForPlan(em, target)));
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

  /** Summaries of the rows, in the same order. */
  private async summaries(
    em: EntityManager,
    rows: GraderImageBuild[],
  ): Promise<GraderImageBuildSummaryDto[]> {
    const positions = await queuePositions(
      em,
      'grader_image_build',
      rows
        .filter((row) => row.status === GraderImageBuildStatusEnum.QUEUED)
        .map((row) => row.id),
    );
    return rows.map((row) => toSummary(row, positions.get(row.id) ?? null));
  }

  /** A config's setup image and one page of the using steps' images, for the config page. */
  async buildsForConfig(
    config: GraderConfig,
    steps: GraderConfigUsageStepDto[],
    query: PageQueryDto = {},
  ): Promise<GraderConfigBuildsDto> {
    const em = this.em.fork();
    const base = safePlan(config, null);
    // A step may add its own build command, so every using step is planned
    const plans = new Map(
      (
        await this.planSteps(em, { ids: steps.map((usage) => usage.stepId) })
      ).map((target) => [target.step.id, target]),
    );
    const rows = await this.rowsByTag(em, [
      base?.setup?.tag,
      ...[...plans.values()].map((target) => topLayer(target.plan)?.tag),
    ]);
    const planned = steps.flatMap((usage) => {
      const target = plans.get(usage.stepId);
      return target ? [{ usage, target }] : [];
    });
    const { info, offset } = pageOf(query, planned.length);
    const page = planned.slice(offset, offset + info.pageSize);
    const shownTags = new Set([
      base?.setup?.tag,
      ...page.map(({ target }) => topLayer(target.plan)?.tag),
    ]);
    const builds = new Map(
      (
        await this.summaries(
          em,
          [...rows.values()].filter((row) => shownTags.has(row.tag)),
        )
      ).map((build) => [build.tag, build]),
    );
    return {
      ...info,
      usesSetupImages: (base?.usesSetupImages ?? false) || plans.size > 0,
      setupImage: (base?.setup && builds.get(base.setup.tag)) ?? null,
      unfinished: [...rows.values()].some(
        (row) =>
          row.status === GraderImageBuildStatusEnum.QUEUED ||
          row.status === GraderImageBuildStatusEnum.BUILDING,
      ),
      steps: page.map(({ usage, target }) => {
        const top = topLayer(target.plan);
        return {
          ...usage,
          hasGradingFile: !!target.step.gradingFileName,
          build: (top && builds.get(top.tag)) ?? null,
        };
      }),
    };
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
    const [target] = await this.planSteps(em, { ids: [stepId] });
    const top = target ? topLayer(target.plan) : null;
    const row = top
      ? await em.findOne(GraderImageBuild, { tag: top.tag })
      : null;
    const [build] = await this.summaries(em, row ? [row] : []);
    return {
      graderConfigId: step.graderConfig?.id ?? null,
      buildCommand: step.buildCommand ?? null,
      usesSetupImages: target?.plan.usesSetupImages ?? false,
      build: build ?? null,
    };
  }

  /**
   * Whether the user may see a build: a setup image of their configs or the app default, or
   * an image of a step in a course they teach. Builds are shared by tag, so this is checked
   * against what the user's own configs and steps would use.
   */
  private async isVisible(
    em: EntityManager,
    user: JwtPayload,
    build: GraderImageBuild,
  ): Promise<boolean> {
    const configs = await em.find(GraderConfig, {
      $or: [{ owner: user.id }, { isSystemDefault: true }],
    });
    if (configs.some((c) => safePlan(c, null)?.setup?.tag === build.tag)) {
      return true;
    }
    const steps = await this.planSteps(em, { teacherId: user.id });
    if (
      steps.some(
        ({ plan }) =>
          plan.setup?.tag === build.tag || plan.grader?.tag === build.tag,
      )
    ) {
      return true;
    }
    // Images earlier runs in their courses used, after the config or grader changed
    const used = await em.execute<{ id: number }[]>(
      `select r."id" from "grading_run" r
      join "step" st on st."id" = r."step_id"
      join "assignment" a on a."id" = st."assignment_id"
      join "course" c on c."id" = a."course_id"
      where r."image_build_id" = ? and c."teacher_id" = ? limit 1`,
      [build.id, user.id],
    );
    return used.length > 0;
  }

  /** One build with its Dockerfile and log. Platform admins and viewers can open any. */
  async findOne(id: number, user: JwtPayload): Promise<GraderImageBuildDto> {
    if (!canViewPlatform(user)) this.requireAuthor(user);
    const em = this.em.fork();
    const row = await em.findOne(GraderImageBuild, { id });
    const allowed =
      row && (canViewPlatform(user) || (await this.isVisible(em, user, row)));
    if (!row || !allowed) {
      throw new NotFoundException(`Image build with id ${id} not found`);
    }
    const [summary] = await this.summaries(em, [row]);
    return {
      ...summary,
      dockerfile: row.dockerfile,
      log: row.log ?? null,
      logTruncated: row.logTruncated,
    };
  }

  // ---------------- Storage ----------------

  /**
   * What uses each setup and grader image: configs (their setup image), autograded steps
   * and playground labs (the images their runs used, and the setup image the next would).
   */
  async tagUsages(): Promise<Map<string, ImageUsage[]>> {
    const em = this.em.fork();
    const usages = new Map<string, ImageUsage[]>();
    const add = (tag: string | undefined, usage: ImageUsage) => {
      if (!tag) return;
      const list = usages.get(tag) ?? [];
      if (!list.some((u) => u.type === usage.type && u.id === usage.id)) {
        list.push(usage);
      }
      usages.set(tag, list);
    };
    const configs = await em.find(GraderConfig, {});
    for (const config of configs) {
      add(safePlan(config, null)?.setup?.tag, {
        type: 'CONFIG',
        id: config.id,
        label: config.isSystemDefault
          ? `${config.name} (app default)`
          : config.name,
        ownerId: config.owner?.id ?? null,
        current: true,
      });
    }
    const plans = await this.planSteps(em, { all: true });
    await em.populate(
      plans.map((p) => p.step),
      ['assignment.course'],
    );
    for (const { step, plan } of plans) {
      const course = step.assignment.course;
      const usage: ImageUsage = {
        type: 'STEP',
        id: step.id,
        label: `${course.title} / ${step.assignment.title} / ${step.title || `Step ${step.order}`}`,
        ownerId: course.teacher.id,
        current: true,
      };
      add(plan.setup?.tag, usage);
      add(plan.grader?.tag, usage);
    }
    const labs = await em.find(Lab, {});
    for (const lab of labs) {
      add(
        safePlan(
          {
            image: lab.settings.image,
            setupCommand: lab.settings.setupCommand,
            allowDocker: lab.settings.allowDocker,
            buildCommand: null,
            unwrapSingleFolder: lab.settings.unwrapSingleFolder,
          },
          null,
        )?.setup?.tag,
        {
          type: 'LAB',
          id: lab.id,
          label: lab.name,
          ownerId: lab.owner.id,
          current: true,
        },
      );
    }
    const labNames = new Map(labs.map((lab) => [lab.id, lab]));
    const ran = await em.execute<{ lab_id: number; image_tag: string }[]>(
      `select distinct "lab_id", "image_tag" from "lab_run" where "image_tag" is not null`,
    );
    for (const { lab_id, image_tag } of ran) {
      const lab = labNames.get(lab_id);
      if (!lab) continue;
      add(image_tag, {
        type: 'LAB',
        id: lab.id,
        label: lab.name,
        ownerId: lab.owner.id,
        current: false,
      });
    }
    return usages;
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
    for (const target of await this.planSteps(em, { all: true })) {
      if (target.plan.setup) tags.add(target.plan.setup.tag);
      if (target.plan.grader) tags.add(target.plan.grader.tag);
    }
    return tags;
  }
}
