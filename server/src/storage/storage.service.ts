import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { promises as fs } from 'fs';
import * as os from 'os';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { hasRole, Role } from '../users/enums/role.enum';
import { User } from '../users/entities/user.entity';
import { Lab } from '../labs/entities/lab.entity';
import { LabRun } from '../labs/entities/lab-run.entity';
import { GraderConfig } from '../grader-configs/entities/grader-config.entity';
import { APPROVED_GRADER_IMAGES } from '../grader-configs/graderImageCatalog';
import { getLabRunDir, getStorageRoot } from '../common/functions/storagePaths';
import { stackOf } from '../logging/stackOf';
import { GraderImageBuild } from '../grader-images/entities/grader-image-build.entity';
import { GraderImageKindEnum } from '../grader-images/enums/graderImageBuild.enum';
import {
  GraderImageBuildsService,
  type ImageUsage,
} from '../grader-images/grader-image-builds.service';
import { GraderImageQueueService } from '../grader-images/graderImageQueue';
import { platformImageFor } from '../submissions/graderImages';
import { UNUSED_IMAGE_DAYS } from '../jobs/definitions/pruneGraderImages.job';
import { StorageSnapshot } from './entities/storage-snapshot.entity';
import { measureFiles } from './fileUsage';
import {
  asDockerSnapshot,
  asFilesSnapshot,
  type DiskSpace,
  type DockerImageRecord,
  type DockerSnapshot,
  FileCategory,
  type FilesSnapshot,
  markRequested,
  type OwnedUsage,
  type OwnUsage,
  saveSnapshot,
  snapshotRow,
  StorageSnapshotKind,
} from './storageSnapshot';
import {
  DatabaseUsageDto,
  DockerHostFootprintDto,
  DiskSpaceDto,
  DockerUsageDto,
  FilesUsageDto,
  ImageUsageDto,
  ImageUsageTypeEnum,
  PruneLabRunsResultDto,
  StorageCourseDto,
  StorageImageDto,
  StorageImageKindEnum,
  StorageLabDto,
  StorageOverviewDto,
  StorageOwnerDto,
  StorageUserDto,
  StorageUserRefDto,
} from './dto/storage.dto';

const CATEGORY_LABELS: Record<FileCategory, string> = {
  [FileCategory.SUBMISSIONS]: 'Student submissions',
  [FileCategory.GRADING_FILES]: 'Grader zips',
  [FileCategory.LAB_SAMPLES]: 'Playground samples',
  [FileCategory.LAB_RUNS]: 'Playground runs and checkpoints',
  [FileCategory.ACTIVITY_LOGS]: 'Activity logs',
  [FileCategory.ATTACHMENTS]: 'Assignment attachments',
  [FileCategory.UPLOAD_TMP]: 'Unfinished uploads',
  [FileCategory.OTHER]: 'Other files',
};

/** A measurement asked for longer ago than this is treated as lost (e.g. no worker). */
const REFRESH_TIMEOUT_MS = 10 * 60 * 1000;

const emptyOwned = (): OwnedUsage => ({
  gradingFiles: 0,
  labSamples: 0,
  labRuns: 0,
  attachments: 0,
  studentSubmissions: 0,
  activityLogs: 0,
});

const emptyOwn = (): OwnUsage => ({
  submissions: 0,
  labSamples: 0,
  attachments: 0,
  activityLogs: 0,
  labRuns: 0,
});

function sum(values: object): number {
  return Object.values(values).reduce<number>(
    (total, value) => total + (typeof value === 'number' ? value : 0),
    0,
  );
}

/** Snapshots from before usedBytes was kept work it out from total and free. */
function toDiskDto(disk: DiskSpace | null | undefined): DiskSpaceDto | null {
  if (!disk) return null;
  return {
    path: disk.path,
    freeBytes: disk.freeBytes,
    totalBytes: disk.totalBytes,
    usedBytes: disk.usedBytes ?? Math.max(0, disk.totalBytes - disk.freeBytes),
    limitedByHostPath: disk.limitedByHostPath ?? null,
  };
}

function refreshing(row: StorageSnapshot, now = Date.now()): boolean {
  if (!row.requestedAt) return false;
  if (now - row.requestedAt.getTime() > REFRESH_TIMEOUT_MS) return false;
  return !row.measuredAt || row.requestedAt > row.measuredAt;
}

/** How the purpose of an image that names its users starts. */
const IMAGE_FOR_LEAD: Partial<Record<StorageImageKindEnum, string>> = {
  [StorageImageKindEnum.SETUP]: 'Setup image for',
  [StorageImageKindEnum.GRADER]: 'Grader image (zip unpacked and built) for',
};

/** What one image is in the cache for. */
interface ImageInfo {
  record: DockerImageRecord;
  dto: StorageImageDto;
  /** User ids of everyone whose configs, steps or labs use it */
  owners: Set<number>;
  labIds: Set<number>;
}

interface Context {
  files: FilesSnapshot | null;
  filesRow: StorageSnapshot;
  docker: DockerSnapshot | null;
  dockerRow: StorageSnapshot;
  /** The people asked for */
  users: Map<number, StorageUser>;
  images: ImageInfo[];
}

const USER_FIELDS = ['firstName', 'lastName', 'email', 'roles'] as const;
type StorageUser = Pick<User, 'id' | (typeof USER_FIELDS)[number]>;

/**
 * The storage page: what StepLadder keeps on disk, in Docker and in the database, who it
 * belongs to, and the actions that free it. Files are measured here (the API owns
 * STORAGE_DIR); Docker is measured by the worker, which has the socket.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private measuring: Promise<FilesSnapshot> | null = null;

  constructor(
    private readonly em: EntityManager,
    private readonly builds: GraderImageBuildsService,
    private readonly queue: GraderImageQueueService,
  ) {}

  // ---------------- Measuring ----------------

  /** Walk STORAGE_DIR now and save the result. One measurement at a time. */
  measureFiles(): Promise<FilesSnapshot> {
    this.measuring ??= (async () => {
      const em = this.em.fork();
      try {
        await markRequested(em, StorageSnapshotKind.FILES);
        const snapshot = await measureFiles(em);
        await saveSnapshot(em, StorageSnapshotKind.FILES, snapshot, new Date());
        return snapshot;
      } finally {
        this.measuring = null;
      }
    })();
    return this.measuring;
  }

  /** Ask the worker to measure Docker. */
  async measureDocker(): Promise<void> {
    await markRequested(this.em.fork(), StorageSnapshotKind.DOCKER);
    await this.askWorker(() => this.queue.enqueueInventory());
  }

  /** Queue work for the grading worker, which has Docker. A 503 while Redis is down. */
  private async askWorker(enqueue: () => Promise<void>): Promise<void> {
    try {
      await enqueue();
    } catch (err) {
      this.logger.error('Could not queue Docker work', stackOf(err));
      throw new ServiceUnavailableException(
        'Could not queue this action for the grading worker. Try again in a moment.',
      );
    }
  }

  /** Measure files and Docker again, without waiting for either. */
  async refresh(): Promise<void> {
    this.measureFilesInBackground();
    await this.measureDocker();
  }

  private measureFilesInBackground() {
    this.measureFiles().catch((err: unknown) =>
      this.logger.error('Measuring storage failed', stackOf(err)),
    );
  }

  // ---------------- Actions ----------------

  /** Remove one image now, ignoring the prune cutoff. A run that needs it rebuilds it. */
  async removeImage(imageId: string): Promise<void> {
    const ctx = await this.context([]);
    const image = ctx.images.find((i) => i.record.id === imageId);
    if (!image) {
      throw new NotFoundException(
        "That image isn't in the last measurement. Refresh and try again.",
      );
    }
    if (!image.dto.removable) {
      throw new BadRequestException(
        "This image isn't StepLadder's, so it can't be removed here",
      );
    }
    const refs =
      image.record.tags.length > 0 ? image.record.tags : [image.record.id];
    const em = this.em.fork();
    const row = await snapshotRow(em, StorageSnapshotKind.DOCKER);
    await em.nativeUpdate(
      StorageSnapshot,
      { kind: StorageSnapshotKind.DOCKER },
      {
        pendingRemoval: [...new Set([...row.pendingRemoval, ...refs])],
        requestedAt: new Date(),
      },
    );
    await this.askWorker(() => this.queue.enqueuePrune(refs));
  }

  /** Remove dangling images and unused build cache. */
  async pruneDangling(): Promise<void> {
    await markRequested(this.em.fork(), StorageSnapshotKind.DOCKER);
    await this.askWorker(() => this.queue.enqueuePruneDangling());
  }

  /**
   * Delete a lab's finished runs except the newest of each sample, with their checkpoints
   * and logs. The lab's owner or a platform admin.
   */
  async pruneLabRuns(
    labId: number,
    user: JwtPayload,
  ): Promise<PruneLabRunsResultDto> {
    const em = this.em.fork();
    const lab = await em.findOne(Lab, { id: labId });
    if (
      !lab ||
      (lab.owner.id !== user.id && !hasRole(user, Role.PLATFORM_ADMIN))
    ) {
      throw new NotFoundException(`Lab with id ${labId} not found`);
    }
    const old = await em.execute<{ id: number }[]>(
      `select "id" from (
        select "id", "status",
          row_number() over (partition by "sample_id" order by "queued_at" desc, "id" desc) as "rank"
        from "lab_run" where "lab_id" = ?
      ) r where r."rank" > 1 and r."status" in ('GRADED', 'ERROR')`,
      [lab.id],
    );
    const ids = old.map((row) => row.id);
    if (ids.length > 0) {
      await em.nativeDelete(LabRun, { id: { $in: ids } });
      await Promise.all(
        ids.map((id) =>
          fs.rm(getLabRunDir(id), { recursive: true, force: true }),
        ),
      );
      this.measureFilesInBackground();
    }
    return { deletedRuns: ids.length };
  }

  // ---------------- Reading ----------------

  /** The whole platform, for platform admins and viewers. */
  async overview(): Promise<StorageOverviewDto> {
    const ctx = await this.context('everyone');
    const files = ctx.files;

    const ownerIds = new Set<number>();
    for (const id of Object.keys(files?.owned ?? {})) ownerIds.add(Number(id));
    for (const id of Object.keys(files?.own ?? {})) ownerIds.add(Number(id));
    for (const image of ctx.images) {
      for (const id of image.owners) ownerIds.add(id);
    }
    const owners: StorageOwnerDto[] = [];
    for (const id of ownerIds) {
      const user = ctx.users.get(id);
      if (!user) continue;
      const owned = files?.owned[id] ?? emptyOwned();
      const own = files?.own[id] ?? emptyOwn();
      const theirs = ctx.images.filter((image) => image.owners.has(id));
      owners.push({
        user: this.userRef(user),
        filesBytes: sum(owned),
        owned,
        ownBytes: sum(own),
        imagesBytes: theirs.reduce((t, image) => t + image.dto.uniqueBytes, 0),
        images: theirs.length,
        sharedImages: theirs.filter((image) => image.owners.size > 1).length,
      });
    }
    owners.sort(
      (a, b) =>
        b.filesBytes + b.imagesBytes - (a.filesBytes + a.imagesBytes) ||
        b.ownBytes - a.ownBytes,
    );

    return {
      files: this.filesUsage(ctx),
      docker: this.dockerUsage(ctx, await this.dockerHost(ctx.docker)),
      database: await this.databaseUsage(),
      images: ctx.images.map((image) => image.dto),
      owners,
      labs: this.labs(ctx, () => true),
      courses: this.courses(ctx, () => true),
    };
  }

  /** One person's storage. Platform admins and viewers for anyone; everyone else for themselves. */
  async forUser(userId: number): Promise<StorageUserDto> {
    const ctx = await this.context([userId]);
    const user = ctx.users.get(userId);
    if (!user) throw new NotFoundException(`User with id ${userId} not found`);
    const owned = ctx.files?.owned[userId] ?? emptyOwned();
    const own = ctx.files?.own[userId] ?? emptyOwn();
    const courses = this.courses(ctx, (c) => c.teacherId === userId);
    const courseIds = new Set(courses.map((c) => c.id));
    return {
      user: this.userRef(user),
      measuredAt: ctx.filesRow.measuredAt?.toISOString() ?? null,
      refreshing: refreshing(ctx.filesRow),
      owned,
      ownedBytes: sum(owned),
      own,
      ownBytes: sum(own),
      images: ctx.images
        .filter((image) => image.owners.has(userId))
        .map((image) => this.imageForUser(image.dto, userId)),
      labs: this.labs(ctx, (lab) => lab.ownerId === userId),
      courses,
      assignments: (ctx.files?.assignments ?? [])
        .filter((a) => courseIds.has(a.courseId))
        .sort((a, b) => b.bytes - a.bytes)
        .map(({ id, title, courseId, bytes }) => ({
          id,
          title,
          courseId,
          bytes,
        })),
    };
  }

  // ---------------- Building the page ----------------

  private userRef(user: StorageUser): StorageUserRefDto {
    return {
      id: user.id,
      name: `${user.firstName} ${user.lastName}`.trim(),
      email: user.email,
      roles: user.roles,
    };
  }

  private async usersById(
    em: EntityManager,
    ids: number[] | 'everyone',
  ): Promise<Map<number, StorageUser>> {
    const users = await em.find(
      User,
      ids === 'everyone' ? {} : { id: { $in: ids } },
      { fields: USER_FIELDS },
    );
    return new Map(users.map((user) => [user.id, user]));
  }

  private async context(userIds: number[] | 'everyone'): Promise<Context> {
    const em = this.em.fork();
    const filesRow = await snapshotRow(em, StorageSnapshotKind.FILES);
    const dockerRow = await snapshotRow(em, StorageSnapshotKind.DOCKER);
    const files = asFilesSnapshot(filesRow.data);
    const docker = asDockerSnapshot(dockerRow.data);
    const users = await this.usersById(em, userIds);
    const images = docker
      ? await this.images(em, docker, new Set(dockerRow.pendingRemoval))
      : [];
    return { files, filesRow, docker, dockerRow, users, images };
  }

  private async images(
    em: EntityManager,
    docker: DockerSnapshot,
    pending: Set<string>,
  ): Promise<ImageInfo[]> {
    const usages = await this.builds.tagUsages();
    const rows = new Map(
      (await em.find(GraderImageBuild, {})).map((row) => [row.tag, row]),
    );
    const configs = await em.find(GraderConfig, {});
    // Whoever's configs, steps and labs the images are for
    const ownerIds = new Set<number>();
    for (const usage of [...usages.values()].flat()) {
      if (usage.ownerId !== null) ownerIds.add(usage.ownerId);
    }
    for (const { owner } of configs) if (owner) ownerIds.add(owner.id);
    const users = await this.usersById(em, [...ownerIds]);
    const ownerName = (id: number | null) => {
      const user = id === null ? undefined : users.get(id);
      return user ? `${user.firstName} ${user.lastName}`.trim() : null;
    };
    const toUsage = (usage: ImageUsage): ImageUsageDto => ({
      type: ImageUsageTypeEnum[usage.type],
      id: usage.id,
      label: usage.label,
      ownerId: usage.ownerId,
      ownerName: ownerName(usage.ownerId),
      current: usage.current,
    });

    // Platform image tag -> the approved image it's for (current Dockerfiles only)
    const platformTags = new Map(
      APPROVED_GRADER_IMAGES.map((image) => [
        platformImageFor(image).tag,
        image,
      ]),
    );

    return docker.images.map((record) => {
      const row = record.tags
        .map((tag) => rows.get(tag))
        .find((r) => r !== undefined);
      const used = record.tags.flatMap((tag) => usages.get(tag) ?? []);
      const usedBy: ImageUsageDto[] = [];
      for (const usage of used) {
        const dto = toUsage(usage);
        if (!usedBy.some((u) => u.type === dto.type && u.id === dto.id)) {
          usedBy.push(dto);
        }
      }
      let kind: StorageImageKindEnum;
      let purpose: string;
      const platformFor = record.tags
        .map((tag) => platformTags.get(tag))
        .find((image) => image !== undefined);
      if (record.tags.length === 0) {
        kind = StorageImageKindEnum.DANGLING;
        purpose =
          'Untagged leftover from a rebuild. Nothing uses it; the dangling image job removes it.';
      } else if (
        row?.kind === GraderImageKindEnum.SETUP ||
        record.tags.some((t) => t.startsWith('stepladder-setup:'))
      ) {
        kind = StorageImageKindEnum.SETUP;
        purpose = usedBy.some((u) => u.current)
          ? `${IMAGE_FOR_LEAD.SETUP} ${this.describeUsers(usedBy)}`
          : `Setup image nothing uses now. The prune job removes it ${UNUSED_IMAGE_DAYS} days after its last use.`;
      } else if (
        row?.kind === GraderImageKindEnum.GRADER ||
        record.tags.some((t) => t.startsWith('stepladder-build:'))
      ) {
        kind = StorageImageKindEnum.GRADER;
        purpose = usedBy.some((u) => u.current)
          ? `${IMAGE_FOR_LEAD.GRADER} ${this.describeUsers(usedBy)}`
          : `Grader image nothing uses now. The prune job removes it ${UNUSED_IMAGE_DAYS} days after its last use.`;
      } else if (platformFor) {
        kind = StorageImageKindEnum.PLATFORM;
        purpose = `Platform image for ${platformFor}: what every run on it starts from`;
        for (const config of configs) {
          if (config.image !== platformFor) continue;
          usedBy.push({
            type: ImageUsageTypeEnum.CONFIG,
            id: config.id,
            label: config.isSystemDefault
              ? `${config.name} (app default)`
              : config.name,
            ownerId: config.owner?.id ?? null,
            ownerName: ownerName(config.owner?.id ?? null),
            current: true,
          });
        }
      } else if (record.tags.some((t) => t.startsWith('stepladder-grader-'))) {
        kind = StorageImageKindEnum.PLATFORM;
        purpose =
          'Older platform image: its Dockerfile has changed since, so new runs use a newer one';
      } else if (
        record.tags.some((tag) =>
          APPROVED_GRADER_IMAGES.some((image) => image === tag),
        )
      ) {
        kind = StorageImageKindEnum.BASE;
        purpose = `Public image pulled to build the ${record.tags.join(', ')} platform image. Pulled again if needed.`;
      } else {
        kind = StorageImageKindEnum.OTHER;
        purpose = 'Not managed by StepLadder (e.g. the database or Redis)';
      }

      const refs = record.tags.length > 0 ? record.tags : [record.id];
      const owners = new Set<number>();
      const labIds = new Set<number>();
      for (const usage of usedBy) {
        if (usage.ownerId !== null) owners.add(usage.ownerId);
        if (usage.type === ImageUsageTypeEnum.LAB && usage.id !== null) {
          labIds.add(usage.id);
        }
      }
      return {
        record,
        owners,
        labIds,
        dto: {
          id: record.id,
          tags: record.tags,
          kind,
          sizeBytes: record.sizeBytes,
          uniqueBytes: Math.max(0, record.sizeBytes - record.sharedBytes),
          sharedBytes: record.sharedBytes,
          containers: record.containers,
          createdAt: record.createdAt,
          lastUsedAt: row?.lastUsedAt?.toISOString() ?? null,
          buildId: row?.id ?? null,
          usedBy,
          purpose,
          removable: kind !== StorageImageKindEnum.OTHER,
          pendingRemoval: refs.some((ref) => pending.has(ref)),
        },
      };
    });
  }

  /**
   * An image as one of its users sees it. Teachers share images, and the names of others'
   * courses, configs and labs aren't theirs to see.
   */
  private imageForUser(
    image: StorageImageDto,
    userId: number,
  ): StorageImageDto {
    const usedBy = image.usedBy.filter(
      (usage) => usage.ownerId === userId || usage.ownerId === null,
    );
    const lead = IMAGE_FOR_LEAD[image.kind];
    return {
      ...image,
      usedBy,
      purpose:
        lead && image.usedBy.some((usage) => usage.current)
          ? `${lead} ${this.describeUsers(usedBy)}`
          : image.purpose,
    };
  }

  /** "config Python (app default), 2 steps and lab CryoERP" */
  private describeUsers(usedBy: ImageUsageDto[]): string {
    const current = usedBy.filter((u) => u.current);
    const parts: string[] = [];
    const named = (type: ImageUsageTypeEnum, one: string, many: string) => {
      const list = current.filter((u) => u.type === type);
      if (list.length === 1) parts.push(`${one} ${list[0].label}`);
      else if (list.length > 1) parts.push(`${list.length} ${many}`);
    };
    named(ImageUsageTypeEnum.CONFIG, 'config', 'configs');
    named(ImageUsageTypeEnum.STEP, 'step', 'steps');
    named(ImageUsageTypeEnum.LAB, 'lab', 'labs');
    if (parts.length <= 1) return parts[0] ?? 'nothing';
    return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  }

  private filesUsage(ctx: Context): FilesUsageDto {
    const files = ctx.files;
    const categories = Object.values(FileCategory).map((key) => ({
      key,
      label: CATEGORY_LABELS[key],
      bytes: files?.categories[key]?.bytes ?? 0,
      files: files?.categories[key]?.files ?? 0,
    }));
    return {
      measuredAt: ctx.filesRow.measuredAt?.toISOString() ?? null,
      refreshing: refreshing(ctx.filesRow),
      storageRoot: files?.storageRoot ?? null,
      disk: toDiskDto(files?.disk),
      totalBytes: categories.reduce((t, c) => t + c.bytes, 0),
      unattributedBytes: files?.unattributedBytes ?? 0,
      categories,
    };
  }

  /** Docker's footprint on the worker's machine, and whether it shares STORAGE_DIR's drive. */
  private async dockerHost(
    docker: DockerSnapshot | null,
  ): Promise<DockerHostFootprintDto | null> {
    const host = docker?.host;
    if (!host) return null;
    let sameDriveAsFiles = false;
    // Device ids only mean the same drive on the same machine
    if (host.hostname === os.hostname()) {
      const stat = await fs.stat(getStorageRoot()).catch(() => null);
      sameDriveAsFiles = stat !== null && stat.dev === host.dev;
    }
    return {
      path: host.path,
      kind: host.kind,
      bytes: host.bytes,
      sameDriveAsFiles,
    };
  }

  private dockerUsage(
    ctx: Context,
    host: DockerHostFootprintDto | null,
  ): DockerUsageDto {
    const docker = ctx.docker;
    const dangling = ctx.images.filter(
      (i) => i.dto.kind === StorageImageKindEnum.DANGLING,
    );
    return {
      host,
      measuredAt: ctx.dockerRow.measuredAt?.toISOString() ?? null,
      refreshing: refreshing(ctx.dockerRow),
      error: docker?.error ?? null,
      rootDir: docker?.rootDir ?? null,
      disk: toDiskDto(docker?.disk),
      imagesBytes: docker?.layersBytes ?? 0,
      danglingImages: dangling.length,
      danglingBytes: dangling.reduce((t, i) => t + i.dto.uniqueBytes, 0),
      buildCacheBytes: docker?.buildCache.bytes ?? 0,
      buildCacheReclaimableBytes: docker?.buildCache.reclaimableBytes ?? 0,
      containers: docker?.containers.total ?? 0,
      stoppedContainers: docker?.containers.stopped ?? 0,
      containersBytes: docker?.containers.bytes ?? 0,
      lastCleanup: docker?.lastCleanup ?? null,
      lastRemoval: docker?.lastRemoval ?? null,
    };
  }

  private labs(
    ctx: Context,
    include: (lab: FilesSnapshot['labs'][number]) => boolean,
  ): StorageLabDto[] {
    return (ctx.files?.labs ?? [])
      .filter(include)
      .map((lab) => {
        const owner = ctx.users.get(lab.ownerId);
        return {
          ...lab,
          ownerName: owner
            ? `${owner.firstName} ${owner.lastName}`.trim()
            : null,
          imagesBytes: ctx.images
            .filter((image) => image.labIds.has(lab.id))
            .reduce((t, image) => t + image.dto.uniqueBytes, 0),
        };
      })
      .sort(
        (a, b) =>
          b.samplesBytes +
          b.runsBytes +
          b.imagesBytes -
          (a.samplesBytes + a.runsBytes + a.imagesBytes),
      );
  }

  private courses(
    ctx: Context,
    include: (course: FilesSnapshot['courses'][number]) => boolean,
  ): StorageCourseDto[] {
    return (ctx.files?.courses ?? [])
      .filter(include)
      .map((course) => {
        const teacher = ctx.users.get(course.teacherId);
        return {
          ...course,
          teacherName: teacher
            ? `${teacher.firstName} ${teacher.lastName}`.trim()
            : null,
          totalBytes:
            course.submissionsBytes +
            course.activityLogsBytes +
            course.attachmentsBytes +
            course.gradingFilesBytes,
        };
      })
      .sort((a, b) => b.totalBytes - a.totalBytes);
  }

  /** Table sizes, read live: cheap for Postgres. */
  private async databaseUsage(): Promise<DatabaseUsageDto> {
    const conn = this.em.getConnection();
    const [db] = await conn.execute<{ bytes: string }[]>(
      `select pg_database_size(current_database()) as "bytes"`,
    );
    const tables = await conn.execute<{ name: string; bytes: string }[]>(
      `select c.relname as "name", pg_total_relation_size(c.oid) as "bytes"
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where c.relkind = 'r' and n.nspname = current_schema()
        order by pg_total_relation_size(c.oid) desc`,
    );
    return {
      totalBytes: Number(db?.bytes ?? 0),
      tables: tables.map((t) => ({ name: t.name, bytes: Number(t.bytes) })),
    };
  }
}
