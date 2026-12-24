import { promises as fs } from 'fs';
import { EntityManager } from '@mikro-orm/core';
import { StorageSnapshot } from './entities/storage-snapshot.entity';

export enum StorageSnapshotKind {
  FILES = 'FILES',
  DOCKER = 'DOCKER',
}

/** Space on the disk holding a folder. */
export interface DiskSpace {
  path: string;
  /** What can still be written: for a VM's disk, also capped by the drive its file is on */
  freeBytes: number;
  /** The disk's size (for Docker Desktop, the most its virtual disk can grow to) */
  totalBytes: number;
  /** Actually in use, not counting space the filesystem keeps reserved */
  usedBytes: number;
  /**
   * Docker Desktop's virtual disk is a file that grows on the host: the folder holding it,
   * when that drive's free space is what limits `freeBytes`.
   */
  limitedByHostPath?: string | null;
}

/** The disk holding `dir`, or null when it can't be read (e.g. Docker Desktop's VM). */
export async function diskSpace(dir: string): Promise<DiskSpace | null> {
  try {
    const stats = await fs.statfs(dir);
    return {
      path: dir,
      freeBytes: stats.bavail * stats.bsize,
      totalBytes: stats.blocks * stats.bsize,
      usedBytes: (stats.blocks - stats.bfree) * stats.bsize,
    };
  } catch {
    return null;
  }
}

// ---------------- Docker ----------------

export interface DockerImageRecord {
  /** sha256:... */
  id: string;
  /** Empty for a dangling image */
  tags: string[];
  sizeBytes: number;
  /** Layers this image shares with other images */
  sharedBytes: number;
  /** Containers (running or stopped) using it */
  containers: number;
  createdAt: string;
}

export interface DockerCleanupRecord {
  at: string;
  imagesDeleted: number;
  imageBytesReclaimed: number;
  buildCacheBytesReclaimed: number;
}

export interface DockerRemovalRecord {
  at: string;
  removed: number;
  /** Still in use by a container or a child image, or still building */
  kept: number;
}

/** Where Docker's data takes space on the worker's machine, to compare with STORAGE_DIR's. */
export interface DockerHostFootprint {
  /** The worker's machine: only comparable with the API's when they match */
  hostname: string;
  /** fs.stat's dev for it: the same dev as STORAGE_DIR means the same drive */
  dev: number;
  /** Docker Desktop's virtual disk file, or the data root on a Linux host */
  path: string;
  kind: 'DISK_FILE' | 'DATA_ROOT';
  /** Space it takes on that drive */
  bytes: number;
}

/** CPU and RAM on the grading Docker host, from `docker info`. */
export interface DockerHostResources {
  cpuCores: number;
  memoryMb: number;
}

/** What `docker system df -v` reports, as the worker last saw it. */
export interface DockerSnapshot {
  /** Null when it can't be found (e.g. the worker runs in a container) */
  host?: DockerHostFootprint | null;
  /** CPU cores and RAM reported by `docker info` on the grading host */
  hostResources?: DockerHostResources | null;
  rootDir: string | null;
  disk: DiskSpace | null;
  /** Every image layer on disk once, however many images share it */
  layersBytes: number;
  images: DockerImageRecord[];
  buildCache: { entries: number; bytes: number; reclaimableBytes: number };
  containers: { total: number; stopped: number; bytes: number };
  lastCleanup: DockerCleanupRecord | null;
  lastRemoval: DockerRemovalRecord | null;
  /** Why the last measurement failed, e.g. Docker wasn't running */
  error: string | null;
}

// ---------------- Files ----------------

/** The folders under STORAGE_DIR. */
export enum FileCategory {
  SUBMISSIONS = 'SUBMISSIONS',
  GRADING_FILES = 'GRADING_FILES',
  LAB_SAMPLES = 'LAB_SAMPLES',
  LAB_RUNS = 'LAB_RUNS',
  ACTIVITY_LOGS = 'ACTIVITY_LOGS',
  ATTACHMENTS = 'ATTACHMENTS',
  UPLOAD_TMP = 'UPLOAD_TMP',
  OTHER = 'OTHER',
}

export interface ByteCount {
  bytes: number;
  files: number;
}

/**
 * What a teacher is answerable for: their own grader files, labs and attachments, and what
 * students left in their courses.
 */
export interface OwnedUsage {
  gradingFiles: number;
  labSamples: number;
  labRuns: number;
  attachments: number;
  studentSubmissions: number;
  activityLogs: number;
}

/** What one person uploaded, and what their own grading runs left behind. */
export interface OwnUsage {
  submissions: number;
  labSamples: number;
  attachments: number;
  activityLogs: number;
  labRuns: number;
}

export interface LabUsage {
  id: number;
  name: string;
  ownerId: number;
  samplesBytes: number;
  runsBytes: number;
  runs: number;
  /** Finished runs that aren't the newest of their sample: what "Delete old runs" frees */
  oldRuns: number;
  oldRunsBytes: number;
}

export interface CourseUsage {
  id: number;
  title: string;
  teacherId: number;
  submissionsBytes: number;
  activityLogsBytes: number;
  attachmentsBytes: number;
  gradingFilesBytes: number;
}

export interface AssignmentUsage {
  id: number;
  title: string;
  courseId: number;
  teacherId: number;
  bytes: number;
}

export interface FilesSnapshot {
  storageRoot: string;
  disk: DiskSpace | null;
  categories: Record<FileCategory, ByteCount>;
  /** Files no row points at (left behind, or uploads that never finished) */
  unattributedBytes: number;
  /** By user id */
  owned: Record<string, OwnedUsage>;
  own: Record<string, OwnUsage>;
  labs: LabUsage[];
  courses: CourseUsage[];
  assignments: AssignmentUsage[];
}

// ---------------- Rows ----------------

// Snapshots are only written by saveSnapshot, so a row's shape is checked loosely

/** A row's data as a Docker snapshot, or null before the first measurement. */
export function asDockerSnapshot(data: unknown): DockerSnapshot | null {
  return typeof data === 'object' && data !== null && 'images' in data
    ? (data as DockerSnapshot)
    : null;
}

/** A row's data as a files snapshot, or null before the first measurement. */
export function asFilesSnapshot(data: unknown): FilesSnapshot | null {
  return typeof data === 'object' && data !== null && 'categories' in data
    ? (data as FilesSnapshot)
    : null;
}

/** The row for a kind, created empty if there isn't one. */
export async function snapshotRow(
  em: EntityManager,
  kind: StorageSnapshotKind,
): Promise<StorageSnapshot> {
  await em.getConnection().execute(
    `insert into "storage_snapshot" ("kind", "pending_removal")
      values (?, '[]') on conflict ("kind") do nothing`,
    [kind],
  );
  return em.findOneOrFail(
    StorageSnapshot,
    { kind },
    { refresh: true, disableIdentityMap: true },
  );
}

/** Save a measurement, leaving the other columns (written by the other process) alone. */
export async function saveSnapshot(
  em: EntityManager,
  kind: StorageSnapshotKind,
  data: FilesSnapshot | DockerSnapshot,
  measuredAt: Date,
  extra: Partial<Pick<StorageSnapshot, 'pendingRemoval'>> = {},
): Promise<void> {
  await snapshotRow(em, kind);
  await em
    .fork()
    .nativeUpdate(StorageSnapshot, { kind }, { data, measuredAt, ...extra });
}

/** Note that a measurement was asked for, so the page can show it's in progress. */
export async function markRequested(
  em: EntityManager,
  kind: StorageSnapshotKind,
  requestedAt = new Date(),
): Promise<void> {
  await snapshotRow(em, kind);
  await em.fork().nativeUpdate(StorageSnapshot, { kind }, { requestedAt });
}
