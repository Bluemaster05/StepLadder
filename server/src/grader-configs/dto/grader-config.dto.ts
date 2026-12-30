import { PageInfoDto, PageQueryDto } from '../../common/dto/page.dto';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  IsOptionalNotNull,
  MAX_PG_INT,
  MaxLength,
  toStrictNumber,
  trimString,
} from '../../common/validation/validationDecorators';
import { NetworkAccessEnum } from '../enums/networkAccess.enum';
import { StepGraderStateEnum } from '../enums/stepGraderState.enum';
import { StudentNetworkEnum } from '../enums/studentNetwork.enum';
import { APPROVED_GRADER_IMAGES } from '../graderConfigDefaults';

export const MAX_SETUP_COMMAND_LENGTH = 4000;
export const MAX_NOTES_LENGTH = 10000;

/** Everything a teacher sets on a grader config. Paths are relative to /workspace. */
export class CreateGraderConfigDto {
  @ApiProperty({ example: 'Node tests, 5 minutes' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsString()
  @MaxLength(500)
  @IsOptional()
  description?: string | null;

  @ApiPropertyOptional({
    description:
      "The teacher's notes, e.g. the build command and grader zip each step needs. Not used for grading.",
    type: String,
    nullable: true,
  })
  @IsString()
  @MaxLength(MAX_NOTES_LENGTH)
  @IsOptional()
  notes?: string | null;

  @ApiProperty({
    description:
      'Container image, from the approved list (see GET /grader-configs/limits)',
    example: APPROVED_GRADER_IMAGES[0],
  })
  @IsIn([...APPROVED_GRADER_IMAGES])
  image!: string;

  @ApiProperty({
    description:
      "Network access for the container. The student's code runs in it too, so FULL gives their code internet access.",
    enum: NetworkAccessEnum,
    enumName: 'NetworkAccessEnum',
  })
  @IsEnum(NetworkAccessEnum)
  networkAccess!: NetworkAccessEnum;

  @ApiProperty({
    description: 'Time limit in seconds, up to the platform maximum',
    example: 200,
  })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(1)
  @Max(MAX_PG_INT)
  timeoutSeconds!: number;

  @ApiProperty({
    description: 'Memory limit in MB, up to the platform maximum',
    example: 512,
  })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(64)
  @Max(MAX_PG_INT)
  memoryMb!: number;

  @ApiProperty({
    description: 'JSON the app writes for the grader (points and paths)',
    example: 'teachers/assignment.json',
  })
  @IsString()
  @MaxLength(200)
  inputFilePath!: string;

  @ApiProperty({
    description: 'JSON the grader writes: {"score", "feedbackHtml"}',
    example: 'out/out.json',
  })
  @IsString()
  @MaxLength(200)
  outputFilePath!: string;

  @ApiPropertyOptional({
    description:
      'Optional longer log the grader writes; saved on each run for teachers',
    type: String,
    nullable: true,
    example: 'out/report.txt',
  })
  @IsString()
  @MaxLength(200)
  @IsOptional()
  reportFilePath?: string | null;

  @ApiProperty({
    description: "Folder the student's work is placed in",
    example: 'student',
  })
  @IsString()
  @MaxLength(200)
  studentDir!: string;

  @ApiProperty({
    description: "Folder the grader's zip is unpacked into",
    example: 'teachers',
  })
  @IsString()
  @MaxLength(200)
  graderDir!: string;

  @ApiProperty({
    description:
      "File name for a text step's answer, inside the student folder",
    example: 'answer.txt',
  })
  @IsString()
  @MaxLength(100)
  textAnswerFileName!: string;

  @ApiPropertyOptional({
    description:
      'Runs once, as root and with internet, when the setup image is built (bash -e -c). Install runtimes and tools here.',
    type: String,
    nullable: true,
    example: 'apt-get update && apt-get install -y python3-pip',
  })
  @IsString()
  @MaxLength(MAX_SETUP_COMMAND_LENGTH)
  @IsOptional()
  setupCommand?: string | null;

  @ApiProperty({
    description: 'Command that starts the grader, run with bash -c',
    example: 'bash teachers/run.sh',
  })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  command!: string;

  @ApiProperty({
    description: 'Folder the command runs from ("." for /workspace)',
    example: '.',
  })
  @IsString()
  @MaxLength(200)
  workingDir!: string;

  @ApiProperty({
    description:
      'Unpack a zip whose only entry is one folder from inside that folder',
  })
  @IsBoolean()
  unwrapSingleFolder!: boolean;

  @ApiPropertyOptional({
    description:
      'Record an activity log for each run: programs started, network calls, and files created, changed or deleted',
    default: false,
  })
  @IsBoolean()
  @IsOptionalNotNull()
  recordActivity?: boolean;

  @ApiPropertyOptional({
    description:
      'Also record every file opened (needs recordActivity). Much slower on graders that load many files.',
    default: false,
  })
  @IsBoolean()
  @IsOptionalNotNull()
  recordFileOpens?: boolean;

  @ApiPropertyOptional({
    description:
      "Run a Docker daemon in each run's container, so the grader can use docker and docker compose. Needs Sysbox on the grading host; can't be combined with recordActivity.",
    default: false,
  })
  @IsBoolean()
  @IsOptionalNotNull()
  allowDocker?: boolean;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Images loaded into that Docker daemon before the grader starts, one per line (runs have no network to pull them). Needs allowDocker.',
    example: 'postgres:17',
  })
  @IsString()
  @MaxLength(2000)
  @IsOptional()
  dockerImages?: string | null;

  @ApiPropertyOptional({
    description:
      "Isolated runs only. Give the grader container a read-only copy of the student's files, for graders that only read them (images, PDFs, source checks). The grader must never import or run them.",
  })
  @IsBoolean()
  @IsOptionalNotNull()
  shareSubmission?: boolean;

  @ApiPropertyOptional({
    description:
      "Isolated runs only. What the student's code can reach: nothing, or the grader container's network (the same localhost, and the internet if the grader has it).",
    enum: StudentNetworkEnum,
    enumName: 'StudentNetworkEnum',
  })
  @IsEnum(StudentNetworkEnum)
  @IsOptionalNotNull()
  studentNetwork?: StudentNetworkEnum;

  @ApiPropertyOptional({
    description:
      'Isolated runs only. Memory limit in MB of the student container. With memoryMb, up to the platform maximum.',
  })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(64)
  @Max(MAX_PG_INT)
  @IsOptionalNotNull()
  studentMemoryMb?: number;
}

export class UpdateGraderConfigDto extends PartialType(CreateGraderConfigDto, {
  skipNullProperties: false,
}) {}

export class GraderConfigResponseDto {
  @ApiProperty() id!: number;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ type: String, nullable: true }) notes!: string | null;

  @ApiProperty({ description: 'The app-wide default config' })
  isSystemDefault!: boolean;

  @ApiProperty({
    description: 'The current user may change this config',
  })
  canEdit!: boolean;

  @ApiProperty({
    description:
      "Autograded steps using this config (for the default: the user's steps without their own config)",
  })
  usageCount!: number;

  @ApiProperty({
    description:
      'Those that have passed the grader check, whose submissions wait for a new check when these settings change',
  })
  checkedStepCount!: number;

  @ApiProperty() image!: string;

  @ApiProperty({ enum: NetworkAccessEnum, enumName: 'NetworkAccessEnum' })
  networkAccess!: NetworkAccessEnum;

  @ApiProperty() timeoutSeconds!: number;
  @ApiProperty() memoryMb!: number;
  @ApiProperty() inputFilePath!: string;
  @ApiProperty() outputFilePath!: string;
  @ApiProperty({ type: String, nullable: true }) reportFilePath!: string | null;
  @ApiProperty() studentDir!: string;
  @ApiProperty() graderDir!: string;
  @ApiProperty() textAnswerFileName!: string;
  @ApiProperty({ type: String, nullable: true }) setupCommand!: string | null;
  @ApiProperty() command!: string;
  @ApiProperty() workingDir!: string;
  @ApiProperty() unwrapSingleFolder!: boolean;
  @ApiProperty() recordActivity!: boolean;
  @ApiProperty() recordFileOpens!: boolean;
  @ApiProperty() allowDocker!: boolean;
  @ApiProperty({ type: String, nullable: true }) dockerImages!: string | null;
  @ApiProperty() shareSubmission!: boolean;
  @ApiProperty({ enum: StudentNetworkEnum, enumName: 'StudentNetworkEnum' })
  studentNetwork!: StudentNetworkEnum;
  @ApiProperty() studentMemoryMb!: number;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: string;
}

/** A step that grades with a config. */
export class GraderConfigStepDto {
  @ApiProperty() stepId!: number;
  @ApiProperty() stepOrder!: number;
  @ApiProperty() assignmentId!: number;
  @ApiProperty() assignmentTitle!: string;
  @ApiProperty() courseId!: number;
  @ApiProperty() courseTitle!: string;
}

export class GraderConfigUsageStepDto extends GraderConfigStepDto {
  @ApiProperty({
    enum: StepGraderStateEnum,
    enumName: 'StepGraderStateEnum',
    nullable: true,
    description:
      'Whether its grader passed the grader check; null without a grader',
  })
  graderState!: StepGraderStateEnum | null;
}

export class GraderConfigUsageDto extends PageInfoDto {
  @ApiProperty({ type: [GraderConfigUsageStepDto] })
  items!: GraderConfigUsageStepDto[];
}

export class CheckConfirmationsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description: 'Course or assignment title, or who confirmed it',
  })
  @Transform(trimString)
  @IsString()
  @MaxLength(200)
  @IsOptionalNotNull()
  search?: string;
}

/** A step graded on a teacher's word about files the grader check could not test. */
export class CheckConfirmationDto {
  @ApiProperty() stepId!: number;
  @ApiProperty() stepOrder!: number;
  @ApiProperty() assignmentTitle!: string;
  @ApiProperty() courseTitle!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Null if the account is gone',
  })
  confirmedByName!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) confirmedAt!: string;
  @ApiProperty({
    type: [String],
    description: 'The files the check could not test (the first 20)',
  })
  notCovered!: string[];
  @ApiProperty() notCoveredCount!: number;
}

export class CheckConfirmationsDto extends PageInfoDto {
  @ApiProperty({ type: [CheckConfirmationDto] })
  items!: CheckConfirmationDto[];
}

/** An approved grader image and what it comes with. */
export class GraderImageDto {
  @ApiProperty({ example: 'python:3.12-slim-bookworm' })
  image!: string;

  @ApiProperty({ example: 'Python 3.12' })
  name!: string;

  @ApiProperty({
    description: 'The main runtime and operating system',
    example: 'Python 3.12 on Debian 12 (slim)',
  })
  environment!: string;

  @ApiProperty()
  description!: string;

  @ApiProperty({
    type: [String],
    description: 'Tools available without a setup command',
    example: ['Python 3.12', 'pip'],
  })
  included!: string[];
}

export class HostResourcesDto {
  @ApiProperty({ description: 'Logical CPU cores detected on the host' })
  cpuCores!: number;

  @ApiProperty({ description: 'Total RAM detected on the host, in MB' })
  memoryMb!: number;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Free disk space on the grading/storage drive, in MB',
  })
  freeDiskMb!: number | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Total disk space on the grading/storage drive, in MB',
  })
  totalDiskMb!: number | null;

  @ApiProperty({
    enum: ['docker', 'api'],
    description:
      'Whether CPU and RAM came from the grading Docker host or the API host',
  })
  source!: 'docker' | 'api';
}

export class CapacityRecommendationDto {
  @ApiProperty()
  gradingConcurrency!: number;

  @ApiProperty()
  sandboxConcurrency!: number;

  @ApiProperty()
  graderCpuLimit!: number;

  @ApiProperty()
  maxSandboxSessions!: number;

  @ApiProperty()
  maxGraderMemoryMb!: number;

  @ApiProperty()
  maxBuildMemoryMb!: number;

  @ApiProperty()
  summary!: string;
}

export class GraderLimitsDto {
  @ApiProperty({ description: 'Most seconds a grader config may allow' })
  maxGraderTimeoutSeconds!: number;

  @ApiProperty({ description: 'Most MB of memory a grader config may allow' })
  maxGraderMemoryMb!: number;

  @ApiProperty({
    description:
      'Largest upload in MB; also the most a step may allow students',
  })
  maxUploadMb!: number;

  @ApiProperty({
    description: 'Longest a setup or build image may take to build, in seconds',
  })
  maxBuildSeconds!: number;

  @ApiProperty({ description: 'Memory a setup or build image build may use' })
  maxBuildMemoryMb!: number;

  @ApiProperty({ description: 'Largest image a build may produce, in MB' })
  maxImageMb!: number;

  @ApiProperty({ description: 'Teachers may open playground shells' })
  sandboxShellEnabled!: boolean;

  @ApiProperty({
    description:
      "Teachers' coding agents may use the playground with access tokens",
  })
  agentAccessEnabled!: boolean;

  @ApiProperty({ description: 'Playground shell sessions open at once' })
  maxSandboxSessions!: number;

  @ApiProperty({
    description: 'Student submissions the grading worker runs at once',
  })
  gradingConcurrency!: number;

  @ApiProperty({
    description: 'Playground test runs the sandbox worker runs at once',
  })
  sandboxConcurrency!: number;

  @ApiProperty({
    description: 'CPU cap per grading or playground container, in vCPUs',
  })
  graderCpuLimit!: number;

  @ApiProperty({
    description:
      'Grader configs may allow Docker in grading runs (the grading host has Sysbox)',
  })
  dockerEnabled!: boolean;

  @ApiPropertyOptional({
    type: () => HostResourcesDto,
    description:
      'Detected host hardware (platform admins only) for sizing runner capacity',
  })
  hostResources?: HostResourcesDto;

  @ApiPropertyOptional({
    type: () => CapacityRecommendationDto,
    description:
      'Recommended runner settings derived from detected host hardware (platform admins only)',
  })
  recommendedCapacity?: CapacityRecommendationDto;

  @ApiProperty({ type: [String] })
  approvedImages!: string[];

  @ApiProperty({
    type: () => [GraderImageDto],
    description:
      'The approved images with what each one includes, in display order',
  })
  images!: GraderImageDto[];
}

export class UpdateGraderLimitsDto {
  @ApiPropertyOptional({ example: 600 })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(1)
  @Max(MAX_PG_INT)
  @IsOptionalNotNull()
  maxGraderTimeoutSeconds?: number;

  @ApiPropertyOptional({ example: 2048 })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(64)
  @Max(MAX_PG_INT)
  @IsOptionalNotNull()
  maxGraderMemoryMb?: number;

  @ApiPropertyOptional({ example: 500 })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(1)
  @Max(MAX_PG_INT)
  @IsOptionalNotNull()
  maxUploadMb?: number;

  // Capped at a day: the worker's timer can't go past about 24 days, and no build should
  @ApiPropertyOptional({ example: 900, minimum: 30, maximum: 86400 })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(30)
  @Max(86400)
  @IsOptionalNotNull()
  maxBuildSeconds?: number;

  @ApiPropertyOptional({ example: 2048, minimum: 256, maximum: 65536 })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(256)
  @Max(65536)
  @IsOptionalNotNull()
  maxBuildMemoryMb?: number;

  @ApiPropertyOptional({ example: 4096, minimum: 256, maximum: 262144 })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(256)
  @Max(262144)
  @IsOptionalNotNull()
  maxImageMb?: number;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptionalNotNull()
  sandboxShellEnabled?: boolean;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptionalNotNull()
  agentAccessEnabled?: boolean;

  @ApiPropertyOptional({ example: 2, minimum: 0, maximum: 100 })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(0)
  @Max(100)
  @IsOptionalNotNull()
  maxSandboxSessions?: number;

  @ApiPropertyOptional({ example: 1, minimum: 1, maximum: 64 })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(1)
  @Max(64)
  @IsOptionalNotNull()
  gradingConcurrency?: number;

  @ApiPropertyOptional({ example: 1, minimum: 1, maximum: 32 })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(1)
  @Max(32)
  @IsOptionalNotNull()
  sandboxConcurrency?: number;

  @ApiPropertyOptional({ example: 1, minimum: 0.25, maximum: 64 })
  @Transform(toStrictNumber)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.25)
  @Max(64)
  @IsOptionalNotNull()
  graderCpuLimit?: number;
}

export const GRADER_CONFIG_EXPORT_FORMAT = 'stepladder-grader-config';
export const GRADER_CONFIG_EXPORT_VERSION = 1;

/**
 * A grader config as a JSON file, so a teacher can keep it with their grader's source and
 * import it again. Import checks it exactly like saving a config: unknown fields, bad paths
 * and values over the platform limits are all refused.
 */
export class GraderConfigExportDto {
  @ApiProperty({
    enum: [GRADER_CONFIG_EXPORT_FORMAT],
    example: GRADER_CONFIG_EXPORT_FORMAT,
  })
  @IsIn([GRADER_CONFIG_EXPORT_FORMAT], {
    message: `format must be "${GRADER_CONFIG_EXPORT_FORMAT}"`,
  })
  format!: typeof GRADER_CONFIG_EXPORT_FORMAT;

  @ApiProperty({ enum: [GRADER_CONFIG_EXPORT_VERSION], example: 1 })
  @IsIn([GRADER_CONFIG_EXPORT_VERSION], {
    message: `version must be ${GRADER_CONFIG_EXPORT_VERSION}`,
  })
  version!: number;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsString()
  @IsOptionalNotNull()
  exportedAt?: string;

  @ApiProperty({ type: CreateGraderConfigDto })
  @IsObject({ message: 'config must be an object' })
  @ValidateNested()
  @Type(() => CreateGraderConfigDto)
  config!: CreateGraderConfigDto;
}
