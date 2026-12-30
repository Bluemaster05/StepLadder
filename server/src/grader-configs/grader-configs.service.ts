import * as os from 'os';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
} from '@nestjs/common';
import { EntityManager, wrap } from '@mikro-orm/postgresql';
import { containing } from '../common/functions/containing';
import { pageOf, PageQueryDto } from '../common/dto/page.dto';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import {
  canViewPlatform,
  hasAnyRole,
  hasRole,
  Role,
} from '../users/enums/role.enum';
import { fullNameSql, User } from '../users/entities/user.entity';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { graderStatesOf } from '../steps/stepGraderStates';
import { GraderConfig } from './entities/grader-config.entity';
import {
  getPlatformSettings,
  getSystemDefaultConfig,
} from './graderConfigStore';
import {
  checkGraderSettings,
  normalizeGraderSettings,
} from './graderConfigValues';
import {
  APPROVED_GRADER_IMAGES,
  GRADER_IMAGE_CATALOG,
} from './graderConfigDefaults';
import {
  CheckConfirmationsDto,
  CheckConfirmationsQueryDto,
  CreateGraderConfigDto,
  GRADER_CONFIG_EXPORT_FORMAT,
  GRADER_CONFIG_EXPORT_VERSION,
  GraderConfigExportDto,
  GraderConfigResponseDto,
  GraderConfigUsageDto,
  GraderConfigStepDto,
  GraderLimitsDto,
  UpdateGraderConfigDto,
  UpdateGraderLimitsDto,
} from './dto/grader-config.dto';
import { GraderImageBuildsService } from '../grader-images/grader-image-builds.service';
import { GraderConfigBuildsDto } from '../grader-images/dto/grader-image-build.dto';
import { graderDockerEnabled } from './graderDocker';
import {
  recommendCapacity,
  type HostResources,
} from './capacityRecommendation';
import {
  closeConcurrencyPublisher,
  publishConcurrencyUpdate,
} from './concurrencySync';
import { StorageSnapshot } from '../storage/entities/storage-snapshot.entity';
import {
  asDockerSnapshot,
  diskSpace,
  StorageSnapshotKind,
} from '../storage/storageSnapshot';
import { getStorageRoot } from '../common/functions/storagePaths';

const BYTES_PER_MB = 1024 * 1024;

/** Autograded steps using a config, and how many of them have passed the grader check. */
interface ConfigUsage {
  steps: number;
  checked: number;
}

const UNUSED: ConfigUsage = { steps: 0, checked: 0 };

/** A step using a config, before its state is looked up. */
type UsageStep = GraderConfigStepDto & { hasGrader: boolean };

/** Who confirmed a check, in checkConfirmations. */
const CONFIRMED_BY = fullNameSql('u');

interface ConfirmationRow {
  step_id: number;
  step_order: number;
  assignment_title: string;
  course_title: string;
  confirmed_by: string | null;
  confirmed_at: string;
  not_covered: string[];
  not_covered_count: number;
}

/**
 * Grader configs for teachers: each teacher manages their own and can view (and copy) the
 * app-wide default; platform admins edit the default and the platform caps. Platform viewers
 * read what admins can. Other TAs and students have no access.
 */
@Injectable()
export class GraderConfigsService implements OnModuleDestroy {
  constructor(
    private readonly em: EntityManager,
    private readonly imageBuilds: GraderImageBuildsService,
  ) {}

  async onModuleDestroy() {
    await closeConcurrencyPublisher();
  }

  private requireAuthor(user: JwtPayload) {
    if (!hasAnyRole(user, Role.TEACHER, Role.PLATFORM_ADMIN)) {
      throw new ForbiddenException(
        'Only teachers can view and manage grader configs',
      );
    }
  }

  /** Reading is also for platform viewers, who may be students. */
  private requireReader(user: JwtPayload) {
    if (!canViewPlatform(user)) this.requireAuthor(user);
  }

  private isAdmin(user: JwtPayload) {
    return hasRole(user, Role.PLATFORM_ADMIN);
  }

  private canEdit(config: GraderConfig, user: JwtPayload) {
    return config.isSystemDefault
      ? this.isAdmin(user)
      : config.owner?.id === user.id &&
          hasAnyRole(user, Role.TEACHER, Role.PLATFORM_ADMIN);
  }

  private async findVisible(
    id: number,
    user: JwtPayload,
  ): Promise<GraderConfig> {
    this.requireReader(user);
    const config = await this.em.findOne(GraderConfig, { id });
    const visible =
      config &&
      (config.isSystemDefault ||
        config.owner?.id === user.id ||
        canViewPlatform(user));
    if (!config || !visible) {
      throw new NotFoundException(`Grader config with id ${id} not found`);
    }
    return config;
  }

  /** Autograded steps using each config, among the steps the user can manage. */
  private async usageCounts(
    user: JwtPayload,
    configs: GraderConfig[],
    defaultId: number,
  ): Promise<Map<number, ConfigUsage>> {
    const scope = canViewPlatform(user) ? 'true' : 'c."teacher_id" = ?';
    const rows = await this.em.execute<
      { config_id: number | null; n: number; checked: number }[]
    >(
      `select st."grader_config_id" as "config_id", count(*)::int as "n",
        count(st."grader_check") filter (where st."single_container" is null)::int as "checked"
      from "step" st
      join "grading_type" gt on gt."id" = st."grading_type_id"
      join "assignment" a on a."id" = st."assignment_id"
      join "course" c on c."id" = a."course_id"
      where gt."type" = ? and ${scope}
      group by st."grader_config_id"`,
      canViewPlatform(user)
        ? [GradingTypeEnum.AUTOGRADE]
        : [GradingTypeEnum.AUTOGRADE, user.id],
    );
    const counts = new Map<number, ConfigUsage>(
      configs.map((c) => [c.id, UNUSED]),
    );
    for (const row of rows) {
      // No config of its own means the step uses the default
      const id = row.config_id ?? defaultId;
      const { steps, checked } = counts.get(id) ?? UNUSED;
      counts.set(id, {
        steps: steps + row.n,
        checked: checked + row.checked,
      });
    }
    return counts;
  }

  private toDto(
    config: GraderConfig,
    user: JwtPayload,
    usage: ConfigUsage = UNUSED,
  ): GraderConfigResponseDto {
    return {
      id: config.id,
      name: config.name,
      description: config.description ?? null,
      notes: config.notes ?? null,
      isSystemDefault: config.isSystemDefault,
      canEdit: this.canEdit(config, user),
      usageCount: usage.steps,
      checkedStepCount: usage.checked,
      image: config.image,
      networkAccess: config.networkAccess,
      timeoutSeconds: config.timeoutSeconds,
      memoryMb: config.memoryMb,
      inputFilePath: config.inputFilePath,
      outputFilePath: config.outputFilePath,
      reportFilePath: config.reportFilePath ?? null,
      studentDir: config.studentDir,
      graderDir: config.graderDir,
      textAnswerFileName: config.textAnswerFileName,
      setupCommand: config.setupCommand ?? null,
      command: config.command,
      workingDir: config.workingDir,
      unwrapSingleFolder: config.unwrapSingleFolder,
      recordActivity: config.recordActivity,
      recordFileOpens: config.recordFileOpens,
      allowDocker: config.allowDocker,
      dockerImages: config.dockerImages ?? null,
      shareSubmission: config.shareSubmission,
      studentNetwork: config.studentNetwork,
      studentMemoryMb: config.studentMemoryMb,
      updatedAt: config.updatedAt.toISOString(),
    };
  }

  private async withUsage(
    config: GraderConfig,
    user: JwtPayload,
  ): Promise<GraderConfigResponseDto> {
    const defaultConfig = await getSystemDefaultConfig(this.em);
    const counts = await this.usageCounts(user, [config], defaultConfig.id);
    return this.toDto(config, user, counts.get(config.id));
  }

  /** The app default first, then the user's own configs by name. */
  async list(user: JwtPayload): Promise<GraderConfigResponseDto[]> {
    this.requireReader(user);
    const defaultConfig = await getSystemDefaultConfig(this.em);
    const own = await this.em.find(
      GraderConfig,
      { owner: user.id, isSystemDefault: false },
      { orderBy: { name: 'asc' } },
    );
    const configs = [defaultConfig, ...own];
    const counts = await this.usageCounts(user, configs, defaultConfig.id);
    return configs.map((c) => this.toDto(c, user, counts.get(c.id)));
  }

  async findOne(id: number, user: JwtPayload) {
    return this.withUsage(await this.findVisible(id, user), user);
  }

  /** One page of the steps (in the user's courses) that grade with this config. */
  async usage(
    id: number,
    user: JwtPayload,
    query: PageQueryDto = {},
  ): Promise<GraderConfigUsageDto> {
    const config = await this.findVisible(id, user);
    const defaultConfig = config.isSystemDefault
      ? config
      : await getSystemDefaultConfig(this.em);
    const counts = await this.usageCounts(user, [config], defaultConfig.id);
    const { info, offset } = pageOf(query, counts.get(config.id)?.steps ?? 0);
    const steps = await this.usageSteps(config, user, {
      limit: info.pageSize,
      offset,
    });
    const states = await graderStatesOf(
      this.em,
      steps.filter((step) => step.hasGrader).map((step) => step.stepId),
    );
    return {
      ...info,
      items: steps.map(({ hasGrader: _, ...step }) => ({
        ...step,
        graderState: states.get(step.stepId) ?? null,
      })),
    };
  }

  /**
   * Steps graded on a teacher's word that their grader never runs the shared files its check
   * could not test, the most recently confirmed first.
   */
  async checkConfirmations(
    query: CheckConfirmationsQueryDto,
  ): Promise<CheckConfirmationsDto> {
    const params: unknown[] = [GradingTypeEnum.AUTOGRADE];
    let matches = '';
    if (query.search) {
      const pattern = containing(query.search);
      matches = `and (c."title" ilike ? or a."title" ilike ? or u."email" ilike ?
        or ${CONFIRMED_BY} ilike ?)`;
      params.push(pattern, pattern, pattern, pattern);
    }
    const from = `from "step" st
      join "grading_type" gt on gt."id" = st."grading_type_id"
      join "assignment" a on a."id" = st."assignment_id"
      join "course" c on c."id" = a."course_id"
      left join "user" u on u."id" = (st."grader_check"->'confirmation'->>'userId')::int
      where gt."type" = ? and st."grader_check"->'confirmation'->>'at' is not null ${matches}`;
    const [{ n }] = await this.em.execute<{ n: number }[]>(
      `select count(*)::int as "n" ${from}`,
      params,
    );
    const { info, offset } = pageOf(query, n);
    const rows = await this.em.execute<ConfirmationRow[]>(
      `select st."id" as "step_id", st."order" as "step_order",
        a."title" as "assignment_title", c."title" as "course_title",
        ${CONFIRMED_BY} as "confirmed_by",
        st."grader_check"->'confirmation'->>'at' as "confirmed_at",
        st."grader_check"->'notCovered' as "not_covered",
        (st."grader_check"->>'notCoveredCount')::int as "not_covered_count"
      ${from}
      order by "confirmed_at" desc, st."id" limit ? offset ?`,
      [...params, info.pageSize, offset],
    );
    return {
      ...info,
      items: rows.map((row) => ({
        stepId: row.step_id,
        stepOrder: row.step_order,
        assignmentTitle: row.assignment_title,
        courseTitle: row.course_title,
        confirmedByName: row.confirmed_by,
        confirmedAt: row.confirmed_at,
        notCovered: row.not_covered,
        notCoveredCount: row.not_covered_count,
      })),
    };
  }

  /** Steps (in the user's courses) that grade with this config; all of them without a page. */
  private async usageSteps(
    config: GraderConfig,
    user: JwtPayload,
    page?: { limit: number; offset: number },
  ): Promise<UsageStep[]> {
    const scope = canViewPlatform(user) ? 'true' : 'c."teacher_id" = ?';
    const configMatch = config.isSystemDefault
      ? '(st."grader_config_id" is null or st."grader_config_id" = ?)'
      : 'st."grader_config_id" = ?';
    const rows = await this.em.execute<Record<string, unknown>[]>(
      `select st."id" as "step_id", st."order" as "step_order", a."id" as "assignment_id",
        st."grading_file_name" is not null as "has_grader",
        a."title" as "assignment_title", c."id" as "course_id", c."title" as "course_title"
      from "step" st
      join "grading_type" gt on gt."id" = st."grading_type_id"
      join "assignment" a on a."id" = st."assignment_id"
      join "course" c on c."id" = a."course_id"
      where gt."type" = ? and ${configMatch} and ${scope}
      order by c."title", a."title", st."order", st."id"${page ? ' limit ? offset ?' : ''}`,
      [
        GradingTypeEnum.AUTOGRADE,
        config.id,
        ...(canViewPlatform(user) ? [] : [user.id]),
        ...(page ? [page.limit, page.offset] : []),
      ],
    );
    return rows.map((row) => ({
      stepId: Number(row.step_id),
      stepOrder: Number(row.step_order),
      assignmentId: Number(row.assignment_id),
      assignmentTitle: String(row.assignment_title),
      courseId: Number(row.course_id),
      courseTitle: String(row.course_title),
      hasGrader: row.has_grader === true,
    }));
  }

  /** Normalize and check a config's values; throws 400 listing every problem. */
  private async validate(values: CreateGraderConfigDto): Promise<void> {
    const errors = checkGraderSettings(
      values,
      await getPlatformSettings(this.em),
    );
    if (!values.name.trim()) {
      errors.push('Name is required');
    }
    if (errors.length > 0) {
      throw new BadRequestException(errors);
    }
  }

  private normalized(values: CreateGraderConfigDto): CreateGraderConfigDto {
    return {
      ...normalizeGraderSettings(values),
      name: values.name.trim(),
      description: values.description?.trim() || null,
      notes: values.notes?.trim() || null,
    };
  }

  async create(
    user: JwtPayload,
    dto: CreateGraderConfigDto,
  ): Promise<GraderConfigResponseDto> {
    this.requireAuthor(user);
    await this.validate(dto);
    const values = this.normalized(dto);
    const config = this.em.create(GraderConfig, {
      ...values,
      isSystemDefault: false,
      owner: this.em.getReference(User, user.id),
    });
    await this.em.persist(config).flush();
    await this.imageBuilds.queueForConfig(config.id);
    return this.withUsage(config, user);
  }

  private current(config: GraderConfig): CreateGraderConfigDto {
    const values: CreateGraderConfigDto = {
      name: config.name,
      description: config.description ?? null,
      notes: config.notes ?? null,
      image: config.image,
      networkAccess: config.networkAccess,
      timeoutSeconds: config.timeoutSeconds,
      memoryMb: config.memoryMb,
      inputFilePath: config.inputFilePath,
      outputFilePath: config.outputFilePath,
      reportFilePath: config.reportFilePath ?? null,
      studentDir: config.studentDir,
      graderDir: config.graderDir,
      textAnswerFileName: config.textAnswerFileName,
      setupCommand: config.setupCommand ?? null,
      command: config.command,
      workingDir: config.workingDir,
      unwrapSingleFolder: config.unwrapSingleFolder,
      recordActivity: config.recordActivity,
      recordFileOpens: config.recordFileOpens,
      allowDocker: config.allowDocker,
      dockerImages: config.dockerImages ?? null,
      shareSubmission: config.shareSubmission,
      studentNetwork: config.studentNetwork,
      studentMemoryMb: config.studentMemoryMb,
    };
    return values;
  }

  async update(
    id: number,
    user: JwtPayload,
    dto: UpdateGraderConfigDto,
  ): Promise<GraderConfigResponseDto> {
    const config = await this.findVisible(id, user);
    if (!this.canEdit(config, user)) {
      throw new ForbiddenException(
        config.isSystemDefault
          ? 'Only platform admins can change the app default config'
          : 'You can only change your own grader configs',
      );
    }
    const merged = { ...this.current(config), ...dto };
    await this.validate(merged);
    wrap(config).assign(this.normalized(merged));
    await this.em.flush();
    // Only images whose inputs changed get new tags; the rest are already built
    await this.imageBuilds.queueForConfig(config.id);
    return this.withUsage(config, user);
  }

  /** The config's setup image and each using step's image, with their build status. */
  async builds(
    id: number,
    user: JwtPayload,
    query: PageQueryDto = {},
  ): Promise<GraderConfigBuildsDto> {
    const config = await this.findVisible(id, user);
    return this.imageBuilds.buildsForConfig(
      config,
      await this.usageSteps(config, user),
      query,
    );
  }

  /** Build the config's images again from scratch (e.g. for newer packages, or a retry). */
  async rebuild(id: number, user: JwtPayload): Promise<GraderConfigBuildsDto> {
    const config = await this.findVisible(id, user);
    if (!this.canEdit(config, user)) {
      throw new ForbiddenException(
        config.isSystemDefault
          ? 'Only platform admins can rebuild the app default config'
          : 'You can only rebuild your own grader configs',
      );
    }
    await this.imageBuilds.queueForConfig(config.id, true);
    return this.builds(id, user);
  }

  /** The config as a JSON file the teacher can keep with their grader and import later. */
  async exportConfig(
    id: number,
    user: JwtPayload,
  ): Promise<GraderConfigExportDto> {
    const config = await this.findVisible(id, user);
    return {
      format: GRADER_CONFIG_EXPORT_FORMAT,
      version: GRADER_CONFIG_EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
      config: this.current(config),
    };
  }

  /**
   * A new config owned by the user from an exported file. The file was already checked
   * field by field (the DTO); this applies the same path and limit checks as saving.
   */
  async importConfig(
    user: JwtPayload,
    file: GraderConfigExportDto,
  ): Promise<GraderConfigResponseDto> {
    return this.create(user, file.config);
  }

  /** Copy a config (e.g. the default) into a new one owned by the user. */
  async duplicate(
    id: number,
    user: JwtPayload,
  ): Promise<GraderConfigResponseDto> {
    this.requireAuthor(user);
    const source = await this.findVisible(id, user);
    const copy = this.em.create(GraderConfig, {
      ...this.current(source),
      name: `Copy of ${source.name}`.slice(0, 80),
      isSystemDefault: false,
      owner: this.em.getReference(User, user.id),
    });
    await this.em.persist(copy).flush();
    await this.imageBuilds.queueForConfig(copy.id);
    return this.withUsage(copy, user);
  }

  async remove(id: number, user: JwtPayload): Promise<void> {
    this.requireAuthor(user);
    const config = await this.findVisible(id, user);
    if (config.isSystemDefault) {
      throw new ConflictException("The app default config can't be deleted");
    }
    if (config.owner?.id !== user.id) {
      throw new ForbiddenException('You can only delete your own configs');
    }
    const inUse = await this.em.execute<{ n: number }[]>(
      `select count(*)::int as "n" from "step" where "grader_config_id" = ?`,
      [config.id],
    );
    const count = inUse[0]?.n ?? 0;
    if (count > 0) {
      throw new ConflictException(
        `This config is used by ${count} step${count === 1 ? '' : 's'}. Switch them to another config first.`,
      );
    }
    await this.em.remove(config).flush();
  }

  private async detectHostResources(): Promise<HostResources> {
    const dockerRow = await this.em
      .findOne(StorageSnapshot, { kind: StorageSnapshotKind.DOCKER })
      .catch(() => null);
    const dockerSnapshot = dockerRow ? asDockerSnapshot(dockerRow.data) : null;
    const dockerHost = dockerSnapshot?.hostResources ?? null;

    const cpuCores =
      dockerHost && dockerHost.cpuCores > 0
        ? dockerHost.cpuCores
        : Math.max(1, os.cpus().length);
    const memoryMb =
      dockerHost && dockerHost.memoryMb > 0
        ? dockerHost.memoryMb
        : Math.max(256, Math.round(os.totalmem() / BYTES_PER_MB));
    const source: 'docker' | 'api' =
      dockerHost && dockerHost.cpuCores > 0 && dockerHost.memoryMb > 0
        ? 'docker'
        : 'api';

    const disk = dockerSnapshot?.disk ?? (await diskSpace(getStorageRoot()));
    return {
      cpuCores,
      memoryMb,
      freeDiskMb: disk ? Math.round(disk.freeBytes / BYTES_PER_MB) : null,
      totalDiskMb: disk ? Math.round(disk.totalBytes / BYTES_PER_MB) : null,
      source,
    };
  }

  async limits(user: JwtPayload): Promise<GraderLimitsDto> {
    this.requireReader(user);
    const settings = await getPlatformSettings(this.em);
    const hostResources = canViewPlatform(user)
      ? await this.detectHostResources()
      : undefined;
    const recommendedCapacity = hostResources
      ? recommendCapacity(hostResources.cpuCores, hostResources.memoryMb)
      : undefined;
    return {
      maxGraderTimeoutSeconds: settings.maxGraderTimeoutSeconds,
      maxGraderMemoryMb: settings.maxGraderMemoryMb,
      maxUploadMb: settings.maxUploadMb,
      maxBuildSeconds: settings.maxBuildSeconds,
      maxBuildMemoryMb: settings.maxBuildMemoryMb,
      maxImageMb: settings.maxImageMb,
      sandboxShellEnabled: settings.sandboxShellEnabled,
      agentAccessEnabled: settings.agentAccessEnabled,
      maxSandboxSessions: settings.maxSandboxSessions,
      gradingConcurrency: settings.gradingConcurrency,
      sandboxConcurrency: settings.sandboxConcurrency,
      graderCpuLimit: settings.graderCpuLimit,
      dockerEnabled: graderDockerEnabled(),
      ...(hostResources && { hostResources }),
      ...(recommendedCapacity && { recommendedCapacity }),
      approvedImages: [...APPROVED_GRADER_IMAGES],
      images: GRADER_IMAGE_CATALOG.map((entry) => ({
        ...entry,
        included: [...entry.included],
      })),
    };
  }

  /** Platform admins only (enforced by the controller's @Roles). */
  async updateLimits(
    user: JwtPayload,
    dto: UpdateGraderLimitsDto,
  ): Promise<GraderLimitsDto> {
    const settings = await getPlatformSettings(this.em);
    const concurrencyChanged =
      (dto.gradingConcurrency !== undefined &&
        dto.gradingConcurrency !== settings.gradingConcurrency) ||
      (dto.sandboxConcurrency !== undefined &&
        dto.sandboxConcurrency !== settings.sandboxConcurrency);
    wrap(settings).assign({
      ...(dto.maxGraderTimeoutSeconds !== undefined && {
        maxGraderTimeoutSeconds: dto.maxGraderTimeoutSeconds,
      }),
      ...(dto.maxGraderMemoryMb !== undefined && {
        maxGraderMemoryMb: dto.maxGraderMemoryMb,
      }),
      ...(dto.maxUploadMb !== undefined && {
        maxUploadMb: dto.maxUploadMb,
      }),
      ...(dto.maxBuildSeconds !== undefined && {
        maxBuildSeconds: dto.maxBuildSeconds,
      }),
      ...(dto.maxBuildMemoryMb !== undefined && {
        maxBuildMemoryMb: dto.maxBuildMemoryMb,
      }),
      ...(dto.maxImageMb !== undefined && {
        maxImageMb: dto.maxImageMb,
      }),
      ...(dto.sandboxShellEnabled !== undefined && {
        sandboxShellEnabled: dto.sandboxShellEnabled,
      }),
      ...(dto.agentAccessEnabled !== undefined && {
        agentAccessEnabled: dto.agentAccessEnabled,
      }),
      ...(dto.maxSandboxSessions !== undefined && {
        maxSandboxSessions: dto.maxSandboxSessions,
      }),
      ...(dto.gradingConcurrency !== undefined && {
        gradingConcurrency: dto.gradingConcurrency,
      }),
      ...(dto.sandboxConcurrency !== undefined && {
        sandboxConcurrency: dto.sandboxConcurrency,
      }),
      ...(dto.graderCpuLimit !== undefined && {
        graderCpuLimit: dto.graderCpuLimit,
      }),
    });
    await this.em.flush();
    if (concurrencyChanged) {
      await publishConcurrencyUpdate({
        gradingConcurrency: settings.gradingConcurrency,
        sandboxConcurrency: settings.sandboxConcurrency,
      });
    }
    return this.limits(user);
  }

  /**
   * The config id a step should store: null for the app default, or a config owned by the
   * course's teacher. Stops a step from pointing at another teacher's config.
   */
  async resolveForStep(
    configId: number | null,
    courseTeacherId: number,
  ): Promise<GraderConfig | null> {
    if (configId === null) return null;
    const config = await this.em.findOne(GraderConfig, { id: configId });
    if (!config) {
      throw new BadRequestException(`Grader config ${configId} not found`);
    }
    if (config.isSystemDefault) return null;
    if (config.owner?.id !== courseTeacherId) {
      throw new BadRequestException(
        "A step can only use the course teacher's own grader configs or the app default",
      );
    }
    return config;
  }
}
