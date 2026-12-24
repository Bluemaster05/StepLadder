import type {
  ImageUsageDto,
  OwnedUsageDto,
  OwnUsageDto,
  StorageImageDto,
  StorageImageKind,
  StorageLabDto,
  StorageOwnerDto,
} from '@/lib/api/storage.api';

export type {
  DatabaseUsageDto,
  DiskSpaceDto,
  DockerUsageDto,
  FilesUsageDto,
  ImageUsageDto,
  OwnedUsageDto,
  OwnUsageDto,
  StorageAssignmentDto,
  StorageCategoryDto,
  StorageCourseDto,
  StorageImageDto,
  StorageImageKind,
  StorageLabDto,
  StorageOverviewDto,
  StorageOwnerDto,
  StorageUserDto,
} from '@/lib/api/storage.api';

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

/** "1.4 GB", "312 KB", "0 B". */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), UNITS.length - 1);
  const value = bytes / 1024 ** exp;
  return `${value >= 100 || exp === 0 ? Math.round(value) : value.toFixed(1)} ${UNITS[exp]}`;
}

export const IMAGE_KIND_LABELS: Record<StorageImageKind, string> = {
  SETUP: 'Setup',
  GRADER: 'Grader',
  PLATFORM: 'Platform',
  BASE: 'Base',
  DANGLING: 'Dangling',
  OTHER: 'Not StepLadder',
};

export const OWNED_LABELS: Record<keyof OwnedUsageDto, string> = {
  gradingFiles: 'Grader zips',
  labSamples: 'Playground samples',
  labRuns: 'Playground runs and checkpoints',
  attachments: 'Assignment attachments',
  studentSubmissions: 'Student submissions in their courses',
  activityLogs: 'Activity logs in their courses',
};

export const OWN_LABELS: Record<keyof OwnUsageDto, string> = {
  submissions: 'Submissions',
  labSamples: 'Playground samples',
  attachments: 'Attachments uploaded',
  activityLogs: 'Activity logs from their runs',
  labRuns: 'Playground runs',
};

export const USAGE_TYPE_LABELS: Record<ImageUsageDto['type'], string> = {
  CONFIG: 'Config',
  STEP: 'Step',
  LAB: 'Lab',
  PLATFORM: 'Platform',
};

/** Rows per page in every storage table; there are several on one page */
export const STORAGE_PAGE_SIZE = 10;

/** Image filter tabs on the storage page. */
export type ImageFilter = 'all' | 'unused' | 'dangling' | 'stepladder' | 'other';

export const IMAGE_FILTERS: { key: ImageFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'stepladder', label: 'StepLadder' },
  { key: 'unused', label: 'Unused' },
  { key: 'dangling', label: 'Dangling' },
  { key: 'other', label: 'Other' },
];

/** Nothing would use it on the next run: safe to clear first. */
export function isUnusedImage(image: StorageImageDto): boolean {
  if (image.kind === 'DANGLING') return true;
  if (image.kind !== 'SETUP' && image.kind !== 'GRADER') return false;
  return !image.usedBy.some((usage) => usage.current);
}

export function filterImages(images: StorageImageDto[], filter: ImageFilter): StorageImageDto[] {
  switch (filter) {
    case 'unused':
      return images.filter(isUnusedImage);
    case 'dangling':
      return images.filter((i) => i.kind === 'DANGLING');
    case 'stepladder':
      return images.filter((i) => i.kind !== 'OTHER' && i.kind !== 'DANGLING');
    case 'other':
      return images.filter((i) => i.kind === 'OTHER');
    default:
      return images;
  }
}

/** The 12-character id Docker shows, without the sha256: prefix. */
export function shortImageId(id: string): string {
  return id.replace(/^sha256:/, '').slice(0, 12);
}

export function labTotalBytes(lab: StorageLabDto): number {
  return lab.samplesBytes + lab.runsBytes + lab.imagesBytes;
}

/** People table columns that can be sorted. */
export type OwnerSort = 'total' | 'files' | 'own' | 'images' | 'name';

export function ownerTotalBytes(owner: StorageOwnerDto): number {
  return owner.filesBytes + owner.imagesBytes;
}

export function sortOwners(owners: StorageOwnerDto[], sort: OwnerSort): StorageOwnerDto[] {
  const by: Record<OwnerSort, (a: StorageOwnerDto, b: StorageOwnerDto) => number> = {
    total: (a, b) => ownerTotalBytes(b) - ownerTotalBytes(a),
    files: (a, b) => b.filesBytes - a.filesBytes,
    own: (a, b) => b.ownBytes - a.ownBytes,
    images: (a, b) => b.imagesBytes - a.imagesBytes,
    name: (a, b) => a.user.name.localeCompare(b.user.name),
  };
  return [...owners].sort(by[sort]);
}

/** Percent of `part` in `whole`, for usage bars. */
export function percentOf(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.min(100, Math.max(0, (part / whole) * 100));
}
