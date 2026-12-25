import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';
import { FileCategory } from '../storageSnapshot';
import { MaxLength } from '../../common/validation/validationDecorators';

export enum StorageImageKindEnum {
  /** A config's setup command, built on a platform image */
  SETUP = 'SETUP',
  /** A step's or lab's grader zip and build command, built on a setup or platform image */
  GRADER = 'GRADER',
  /** An approved image plus what grading needs (stepladder-grader-*) */
  PLATFORM = 'PLATFORM',
  /** A public image pulled to build a platform image from */
  BASE = 'BASE',
  /** Untagged: left behind when a tag was rebuilt */
  DANGLING = 'DANGLING',
  /** Not StepLadder's, e.g. postgres or redis. Never removed from here */
  OTHER = 'OTHER',
}

export enum ImageUsageTypeEnum {
  CONFIG = 'CONFIG',
  STEP = 'STEP',
  LAB = 'LAB',
  PLATFORM = 'PLATFORM',
}

export class DiskSpaceDto {
  @ApiProperty() path!: string;
  @ApiProperty({
    description:
      'What can still be written. For Docker Desktop, capped by the free space of the drive its virtual disk file is on',
  })
  freeBytes!: number;
  @ApiProperty({
    description:
      "The disk's size (for Docker Desktop, the most its virtual disk can grow to)",
  })
  totalBytes!: number;
  @ApiProperty({ description: 'In use, not counting reserved space' })
  usedBytes!: number;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Set when a host drive with less free space than the virtual disk is the limit: the folder holding the disk file',
  })
  limitedByHostPath!: string | null;
}

export class StorageCategoryDto {
  @ApiProperty({ enum: FileCategory, enumName: 'StorageFileCategoryEnum' })
  key!: FileCategory;
  @ApiProperty() label!: string;
  @ApiProperty() bytes!: number;
  @ApiProperty() files!: number;
}

export class ImageUsageDto {
  @ApiProperty({ enum: ImageUsageTypeEnum, enumName: 'ImageUsageTypeEnum' })
  type!: ImageUsageTypeEnum;
  @ApiProperty({ type: Number, nullable: true }) id!: number | null;
  @ApiProperty() label!: string;
  @ApiProperty({ type: Number, nullable: true }) ownerId!: number | null;
  @ApiProperty({ type: String, nullable: true }) ownerName!: string | null;
  @ApiProperty({
    description: "False when only earlier runs used it (the next run won't)",
  })
  current!: boolean;
}

export class StorageImageDto {
  @ApiProperty({ description: 'Docker image id (sha256:...)' })
  id!: string;
  @ApiProperty({ type: [String] }) tags!: string[];
  @ApiProperty({ enum: StorageImageKindEnum, enumName: 'StorageImageKindEnum' })
  kind!: StorageImageKindEnum;
  @ApiProperty({ description: 'Full size, including layers it shares' })
  sizeBytes!: number;
  @ApiProperty({
    description: 'Layers no other image uses: what removing it frees',
  })
  uniqueBytes!: number;
  @ApiProperty() sharedBytes!: number;
  @ApiProperty() containers!: number;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  lastUsedAt!: string | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Its build row' })
  buildId!: number | null;
  @ApiProperty({ type: [ImageUsageDto] }) usedBy!: ImageUsageDto[];
  @ApiProperty({ description: 'In words: what the image is there for' })
  purpose!: string;
  @ApiProperty() removable!: boolean;
  @ApiProperty() pendingRemoval!: boolean;
}

export class DockerCleanupDto {
  @ApiProperty({ type: String, format: 'date-time' }) at!: string;
  @ApiProperty() imagesDeleted!: number;
  @ApiProperty() imageBytesReclaimed!: number;
  @ApiProperty() buildCacheBytesReclaimed!: number;
}

export class DockerRemovalDto {
  @ApiProperty({ type: String, format: 'date-time' }) at!: string;
  @ApiProperty() removed!: number;
  @ApiProperty() kept!: number;
}

export class DockerHostFootprintDto {
  @ApiProperty({
    description:
      "Docker Desktop's virtual disk file, or Docker's data root on a Linux host",
  })
  path!: string;
  @ApiProperty({ enum: ['DISK_FILE', 'DATA_ROOT'] })
  kind!: 'DISK_FILE' | 'DATA_ROOT';
  @ApiProperty({ description: 'Space it takes on that drive' })
  bytes!: number;
  @ApiProperty({
    description: 'On the same drive as the storage folder',
  })
  sameDriveAsFiles!: boolean;
}

export class DockerUsageDto {
  @ApiProperty({
    type: DockerHostFootprintDto,
    nullable: true,
    description: "Where Docker's data takes space on the worker's machine",
  })
  host!: DockerHostFootprintDto | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  measuredAt!: string | null;
  @ApiProperty({ description: 'A measurement or cleanup is queued or running' })
  refreshing!: boolean;
  @ApiProperty({ type: String, nullable: true }) error!: string | null;
  @ApiProperty({ type: String, nullable: true }) rootDir!: string | null;
  @ApiProperty({ type: DiskSpaceDto, nullable: true })
  disk!: DiskSpaceDto | null;
  @ApiProperty({ description: 'Every image layer once' }) imagesBytes!: number;
  @ApiProperty() danglingImages!: number;
  @ApiProperty() danglingBytes!: number;
  @ApiProperty() buildCacheBytes!: number;
  @ApiProperty() buildCacheReclaimableBytes!: number;
  @ApiProperty() containers!: number;
  @ApiProperty() stoppedContainers!: number;
  @ApiProperty() containersBytes!: number;
  @ApiProperty({ type: DockerCleanupDto, nullable: true })
  lastCleanup!: DockerCleanupDto | null;
  @ApiProperty({ type: DockerRemovalDto, nullable: true })
  lastRemoval!: DockerRemovalDto | null;
}

export class DatabaseTableDto {
  @ApiProperty() name!: string;
  @ApiProperty() bytes!: number;
}

export class DatabaseUsageDto {
  @ApiProperty() totalBytes!: number;
  @ApiProperty({ type: [DatabaseTableDto] }) tables!: DatabaseTableDto[];
}

export class OwnedUsageDto {
  @ApiProperty() gradingFiles!: number;
  @ApiProperty() labSamples!: number;
  @ApiProperty() labRuns!: number;
  @ApiProperty() attachments!: number;
  @ApiProperty() studentSubmissions!: number;
  @ApiProperty() activityLogs!: number;
}

export class OwnUsageDto {
  @ApiProperty() submissions!: number;
  @ApiProperty() labSamples!: number;
  @ApiProperty() attachments!: number;
  @ApiProperty() activityLogs!: number;
  @ApiProperty() labRuns!: number;
}

export class StorageUserRefDto {
  @ApiProperty() id!: number;
  @ApiProperty() name!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ type: [String] }) roles!: string[];
}

export class StorageOwnerDto {
  @ApiProperty({ type: StorageUserRefDto }) user!: StorageUserRefDto;
  @ApiProperty({ description: 'Files they own or that sit in their courses' })
  filesBytes!: number;
  @ApiProperty({ type: OwnedUsageDto }) owned!: OwnedUsageDto;
  @ApiProperty({ description: 'Their own uploads and runs' })
  ownBytes!: number;
  @ApiProperty({
    description: 'Unique size of the images their configs, steps and labs use',
  })
  imagesBytes!: number;
  @ApiProperty({ description: 'Of those, images someone else also uses' })
  sharedImages!: number;
  @ApiProperty() images!: number;
}

export class StorageLabDto {
  @ApiProperty() id!: number;
  @ApiProperty() name!: string;
  @ApiProperty() ownerId!: number;
  @ApiProperty({ type: String, nullable: true }) ownerName!: string | null;
  @ApiProperty() samplesBytes!: number;
  @ApiProperty() runsBytes!: number;
  @ApiProperty() runs!: number;
  @ApiProperty() oldRuns!: number;
  @ApiProperty() oldRunsBytes!: number;
  @ApiProperty() imagesBytes!: number;
}

export class StorageCourseDto {
  @ApiProperty() id!: number;
  @ApiProperty() title!: string;
  @ApiProperty() teacherId!: number;
  @ApiProperty({ type: String, nullable: true }) teacherName!: string | null;
  @ApiProperty() submissionsBytes!: number;
  @ApiProperty() activityLogsBytes!: number;
  @ApiProperty() attachmentsBytes!: number;
  @ApiProperty() gradingFilesBytes!: number;
  @ApiProperty() totalBytes!: number;
}

export class StorageAssignmentDto {
  @ApiProperty() id!: number;
  @ApiProperty() title!: string;
  @ApiProperty() courseId!: number;
  @ApiProperty() bytes!: number;
}

export class FilesUsageDto {
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  measuredAt!: string | null;
  @ApiProperty() refreshing!: boolean;
  @ApiProperty({ type: String, nullable: true }) storageRoot!: string | null;
  @ApiProperty({ type: DiskSpaceDto, nullable: true })
  disk!: DiskSpaceDto | null;
  @ApiProperty() totalBytes!: number;
  @ApiProperty() unattributedBytes!: number;
  @ApiProperty({ type: [StorageCategoryDto] })
  categories!: StorageCategoryDto[];
}

/** The platform storage page. */
export class StorageOverviewDto {
  @ApiProperty({ type: FilesUsageDto }) files!: FilesUsageDto;
  @ApiProperty({ type: DockerUsageDto }) docker!: DockerUsageDto;
  @ApiProperty({ type: DatabaseUsageDto }) database!: DatabaseUsageDto;
  @ApiProperty({ type: [StorageImageDto] }) images!: StorageImageDto[];
  @ApiProperty({ type: [StorageOwnerDto], description: 'Biggest first' })
  owners!: StorageOwnerDto[];
  @ApiProperty({ type: [StorageLabDto] }) labs!: StorageLabDto[];
  @ApiProperty({ type: [StorageCourseDto] }) courses!: StorageCourseDto[];
}

/** One person's storage: what they own (as a teacher) and what they uploaded. */
export class StorageUserDto {
  @ApiProperty({ type: StorageUserRefDto }) user!: StorageUserRefDto;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  measuredAt!: string | null;
  @ApiProperty() refreshing!: boolean;
  @ApiProperty({ type: OwnedUsageDto }) owned!: OwnedUsageDto;
  @ApiProperty() ownedBytes!: number;
  @ApiProperty({ type: OwnUsageDto }) own!: OwnUsageDto;
  @ApiProperty() ownBytes!: number;
  @ApiProperty({ type: [StorageImageDto] }) images!: StorageImageDto[];
  @ApiProperty({ type: [StorageLabDto] }) labs!: StorageLabDto[];
  @ApiProperty({ type: [StorageCourseDto] }) courses!: StorageCourseDto[];
  @ApiProperty({ type: [StorageAssignmentDto] })
  assignments!: StorageAssignmentDto[];
}

export class RemoveImageDto {
  @ApiProperty({ description: 'The image id from the storage page' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  imageId!: string;
}

export class PruneLabRunsResultDto {
  @ApiProperty() deletedRuns!: number;
}
