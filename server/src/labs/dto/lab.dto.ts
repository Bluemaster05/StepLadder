import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  IsOptionalNotNull,
  IsPositiveId,
  MAX_PG_INT,
  MaxLength,
  toNullableNumber,
  toStrictNumber,
  trimString,
} from '../../common/validation/validationDecorators';
import { CreateGraderConfigDto } from '../../grader-configs/dto/grader-config.dto';
import {
  ActivitySummaryDto,
  GraderConfigSnapshotDto,
} from '../../grading-runs/dto/grading-run.dto';
import { GradingStatusEnum } from '../../submissions/enums/gradingStatus.enum';
import { GradingRunPhaseEnum } from '../../grading-runs/enums/gradingRunPhase.enum';
import { ActivityStatusEnum } from '../../submissions/activityLog';
import { NetworkAccessEnum } from '../../grader-configs/enums/networkAccess.enum';
import { StudentNetworkEnum } from '../../grader-configs/enums/studentNetwork.enum';
import { LabSampleKindEnum } from '../enums/labSampleKind.enum';

export const MAX_BUILD_COMMAND_LENGTH = 4000;
export const MAX_SAMPLE_TEXT_LENGTH = 200_000;
export const MAX_LAB_POINTS = 10_000;

/** A lab's grader settings: a config's fields without its name, description and notes. */
export class LabSettingsDto extends OmitType(CreateGraderConfigDto, [
  'name',
  'description',
  'notes',
] as const) {}

export class UpdateLabSettingsDto extends PartialType(LabSettingsDto, {
  skipNullProperties: false,
}) {}

export class CreateLabDto {
  @ApiProperty({ example: 'Python unit tests' })
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;

  @ApiPropertyOptional({
    description:
      'Start from this saved config (yours or the app default). Without it the lab starts from the app default.',
  })
  @Transform(toStrictNumber)
  @IsPositiveId()
  @IsOptionalNotNull()
  fromConfigId?: number;
}

export class UpdateLabDto {
  @ApiPropertyOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  @IsOptionalNotNull()
  name?: string;

  @ApiPropertyOptional({ type: UpdateLabSettingsDto })
  @IsObject()
  @ValidateNested()
  @Type(() => UpdateLabSettingsDto)
  @IsOptionalNotNull()
  settings?: UpdateLabSettingsDto;

  @ApiPropertyOptional({
    description:
      "Like a step's build command: runs once after setup, baked into the grader image",
    type: String,
    nullable: true,
  })
  @IsString()
  @MaxLength(MAX_BUILD_COMMAND_LENGTH)
  @IsOptional()
  buildCommand?: string | null;

  @ApiPropertyOptional({ description: 'Points handed to the grader' })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(0)
  @Max(MAX_LAB_POINTS)
  @IsOptionalNotNull()
  totalPoints?: number;

  @ApiPropertyOptional({
    description:
      "The lab is for a grader that imports student code: the web app and coding agents run its samples and shells with student code in the grader's container unless asked otherwise",
  })
  @IsBoolean()
  @IsOptionalNotNull()
  singleContainer?: boolean;
}

/** Sent as multipart form fields, with the file (for ZIP and FILE samples) as "file". */
export class CreateLabSampleDto {
  @ApiProperty({ example: 'Correct solution' })
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;

  @ApiProperty({ enum: LabSampleKindEnum, enumName: 'LabSampleKindEnum' })
  @IsEnum(LabSampleKindEnum)
  kind!: LabSampleKindEnum;

  @ApiPropertyOptional({ description: 'The answer, for a TEXT sample' })
  @IsString()
  @MaxLength(MAX_SAMPLE_TEXT_LENGTH)
  @IsOptionalNotNull()
  textContent?: string;

  @ApiPropertyOptional({ description: 'The score you expect, if any' })
  @Transform(toNullableNumber)
  @IsNumber()
  @Min(0)
  @Max(MAX_PG_INT)
  @IsOptional()
  expectedScore?: number;

  @ApiPropertyOptional({ type: 'string', format: 'binary' })
  @IsOptional()
  file?: unknown;
}

export class UpdateLabSampleDto {
  @ApiPropertyOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  @IsOptionalNotNull()
  name?: string;

  @ApiPropertyOptional({ description: 'The answer, for a TEXT sample' })
  @IsString()
  @MaxLength(MAX_SAMPLE_TEXT_LENGTH)
  @IsOptionalNotNull()
  textContent?: string;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @Transform(toStrictNumber)
  @IsNumber()
  @Min(0)
  @Max(MAX_PG_INT)
  @IsOptional()
  expectedScore?: number | null;
}

export class RunLabDto {
  @ApiPropertyOptional({
    type: [Number],
    description: 'Samples to run; all of them when left out',
  })
  @IsArray()
  @ArrayMaxSize(100)
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? value.map((item) => toStrictNumber({ value: item }))
      : value,
  )
  @IsPositiveId({ each: true })
  @IsOptionalNotNull()
  sampleIds?: number[];

  @ApiPropertyOptional({
    description: 'Run the submission in a container of its own',
  })
  @IsBoolean()
  @IsOptionalNotNull()
  isolated?: boolean;
}

export class CheckLabGraderDto {
  @ApiProperty({
    description:
      "A sample that should get full credit: its expected score is the lab's total points",
  })
  @IsPositiveId()
  sampleId!: number;
}

export class SaveLabConfigDto {
  @ApiProperty({
    enum: ['new', 'update'],
    description:
      'new: save as a new config; update: overwrite the config the lab was started from',
  })
  @IsIn(['new', 'update'])
  mode!: 'new' | 'update';

  @ApiPropertyOptional({ description: 'Name for a new config' })
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  @IsOptionalNotNull()
  name?: string;
}

// ---------------- Responses ----------------

export class LabSettingsResponseDto {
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
}

export class LabRunSummaryDto {
  @ApiProperty() id!: number;
  @ApiProperty() sampleId!: number;
  @ApiProperty({ enum: GradingStatusEnum, enumName: 'GradingStatusEnum' })
  status!: GradingStatusEnum;
  @ApiProperty({
    enum: GradingRunPhaseEnum,
    enumName: 'GradingRunPhaseEnum',
    nullable: true,
    description:
      'While running: the part in progress (SETUP while its image builds). After a failure: where it failed.',
  })
  phase!: GradingRunPhaseEnum | null;
  @ApiProperty({ type: String, format: 'date-time' }) queuedAt!: string;
  @ApiProperty({
    description:
      'Place in the playground queue, across every lab: 1 is next. Null unless status is QUEUED.',
    example: 3,
    type: Number,
    nullable: true,
  })
  queuePosition!: number | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  startedAt!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  finishedAt!: string | null;
  @ApiProperty({ type: Number, nullable: true }) durationMs!: number | null;
  @ApiProperty({ type: Number, nullable: true }) score!: number | null;
  @ApiProperty({ type: Number, nullable: true }) exitCode!: number | null;
  @ApiProperty() timedOut!: boolean;
  @ApiProperty({ type: String, nullable: true }) errorReason!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: "The access token's name when a coding agent started the run",
  })
  agentName!: string | null;
  @ApiProperty({
    description: 'The submission ran in a container of its own',
  })
  isolated!: boolean;
  @ApiProperty({
    description: "A grader check; its result is the lab's graderCheck",
  })
  isCheck!: boolean;
}

export class LabCheckpointDto {
  @ApiProperty({ enum: ['before', 'after'] }) name!: 'before' | 'after';
  @ApiProperty() label!: string;
  @ApiProperty({ description: 'Size of the saved tar, gzipped' })
  bytes!: number;
  @ApiProperty({ description: 'The workspace was too big and was cut off' })
  truncated!: boolean;
}

export class LabRunDetailDto extends LabRunSummaryDto {
  @ApiProperty() labId!: number;
  @ApiProperty() sampleName!: string;
  @ApiProperty({ type: String, nullable: true }) feedbackHtml!: string | null;
  @ApiProperty({ type: String, nullable: true }) rawOutput!: string | null;
  @ApiProperty({ type: String, nullable: true }) errorDetail!: string | null;
  @ApiProperty({ type: String, nullable: true }) stdout!: string | null;
  @ApiProperty() stdoutTruncated!: boolean;
  @ApiProperty({ type: String, nullable: true }) stderr!: string | null;
  @ApiProperty() stderrTruncated!: boolean;
  @ApiProperty({ type: String, nullable: true }) report!: string | null;
  @ApiProperty() reportTruncated!: boolean;
  @ApiProperty({ enum: ActivityStatusEnum, enumName: 'ActivityStatusEnum' })
  activityStatus!: ActivityStatusEnum;
  @ApiProperty({ type: () => ActivitySummaryDto, nullable: true })
  activitySummary!: ActivitySummaryDto | null;
  @ApiProperty({ type: String, nullable: true }) imageTag!: string | null;
  @ApiProperty({ type: Number, nullable: true }) imageBuildId!: number | null;
  @ApiProperty({ type: () => GraderConfigSnapshotDto, nullable: true })
  configSnapshot!: GraderConfigSnapshotDto | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Which upload of the grader zip the run used',
  })
  graderFileName!: string | null;
  @ApiProperty({
    type: () => [LabCheckpointDto],
    description: 'Workspace checkpoints the run took, in order',
  })
  checkpoints!: LabCheckpointDto[];
}

export class CheckpointEntryDto {
  @ApiProperty({ description: 'Relative to /workspace' }) path!: string;
  @ApiProperty({ enum: ['file', 'dir', 'link', 'other'] })
  type!: 'file' | 'dir' | 'link' | 'other';
  @ApiProperty() size!: number;
  @ApiProperty() mode!: number;
  @ApiProperty({ type: String, nullable: true }) hash!: string | null;
  @ApiProperty({ type: String, nullable: true }) linkTarget!: string | null;
}

export class CheckpointTreeDto {
  @ApiProperty({ type: () => [CheckpointEntryDto] })
  entries!: CheckpointEntryDto[];
  @ApiProperty({
    description: 'The checkpoint was cut off, or had more entries than listed',
  })
  incomplete!: boolean;
}

export class CheckpointFileDto {
  @ApiProperty() path!: string;
  @ApiProperty() size!: number;
  @ApiProperty({ description: 'Only the first 1 MB is returned' })
  truncated!: boolean;
  @ApiProperty() binary!: boolean;
  @ApiProperty({ type: String, nullable: true }) content!: string | null;
}

export class CheckpointChangeDto {
  @ApiProperty() path!: string;
  @ApiProperty({ enum: ['file', 'dir', 'link', 'other'] })
  type!: 'file' | 'dir' | 'link' | 'other';
  @ApiProperty({ enum: ['added', 'removed', 'changed'] })
  change!: 'added' | 'removed' | 'changed';
}

export class CheckpointDiffDto {
  @ApiProperty({ type: () => [CheckpointChangeDto] })
  changes!: CheckpointChangeDto[];
  @ApiProperty() incomplete!: boolean;
}

export class CheckpointFileDiffDto {
  @ApiProperty() path!: string;
  @ApiProperty({ type: String, nullable: true, description: 'A unified diff' })
  patch!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Why there is no diff',
  })
  reason!: string | null;
}

export class LabSampleDto {
  @ApiProperty() id!: number;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: LabSampleKindEnum, enumName: 'LabSampleKindEnum' })
  kind!: LabSampleKindEnum;
  @ApiProperty({ type: String, nullable: true }) textContent!: string | null;
  @ApiProperty({ type: String, nullable: true }) originalName!: string | null;
  @ApiProperty({ type: Number, nullable: true }) expectedScore!: number | null;
  @ApiProperty({ type: () => LabRunSummaryDto, nullable: true })
  latestRun!: LabRunSummaryDto | null;
}

export class LabSummaryDto {
  @ApiProperty() id!: number;
  @ApiProperty() name!: string;
  @ApiProperty() image!: string;
  @ApiProperty() sampleCount!: number;
  @ApiProperty() hasGrader!: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: string;
}

/** A lab's latest grader check. A pass means no known problems were found. */
export class LabGraderCheckDto {
  @ApiProperty() passed!: boolean;
  @ApiProperty({
    description:
      'The grader zip, build command and settings are still the ones checked',
  })
  isCurrent!: boolean;
  @ApiProperty({ type: [String], description: 'Why it failed' })
  problems!: string[];
  @ApiProperty({
    type: [String],
    description:
      'Shared files the check cannot test, e.g. in other languages (the first few; see notCoveredCount)',
  })
  notCovered!: string[];
  @ApiProperty() notCoveredCount!: number;
  @ApiProperty({
    description:
      'It passed, but only counts once the teacher confirms that the grader never runs the files in notCovered',
  })
  needsConfirmation!: boolean;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  confirmedAt!: string | null;
  @ApiProperty() runId!: number;
  @ApiProperty() sampleName!: string;
  @ApiProperty({ type: String, format: 'date-time' }) checkedAt!: string;
}

export class LabDto {
  @ApiProperty() id!: number;
  @ApiProperty() name!: string;
  @ApiProperty({ type: () => LabSettingsResponseDto })
  settings!: LabSettingsResponseDto;
  @ApiProperty({ type: String, nullable: true }) buildCommand!: string | null;
  @ApiProperty() totalPoints!: number;
  @ApiProperty({
    description: "The lab runs student code in the grader's container",
  })
  singleContainer!: boolean;
  @ApiProperty() hasGrader!: boolean;
  @ApiProperty({ type: String, nullable: true })
  graderOriginalName!: string | null;
  @ApiProperty({ type: Number, nullable: true })
  sourceConfigId!: number | null;
  @ApiProperty({ type: String, nullable: true })
  sourceConfigName!: string | null;
  @ApiProperty({
    description: 'The lab was started from a config this user may overwrite',
  })
  canUpdateSourceConfig!: boolean;
  @ApiProperty({
    description:
      'Autograded steps using that config that have passed the grader check, whose submissions wait for a new check when its settings change',
  })
  sourceConfigCheckedStepCount!: number;
  @ApiProperty({ type: () => [LabSampleDto] }) samples!: LabSampleDto[];
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: string;
  @ApiProperty({
    type: () => GraderConfigSnapshotDto,
    nullable: true,
    description:
      'The saved settings as a run started now would use them (platform caps applied), to compare runs and shells with',
  })
  activeConfig!: GraderConfigSnapshotDto | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Which upload of the grader zip runs use now',
  })
  graderFileName!: string | null;
  @ApiProperty({ type: () => LabGraderCheckDto, nullable: true })
  graderCheck!: LabGraderCheckDto | null;
  @ApiProperty({
    description:
      'Whether the sandbox process is up. Queued runs wait until it is.',
  })
  sandboxRunning!: boolean;
}

export class LabRunsResponseDto {
  @ApiProperty({ type: () => [LabRunSummaryDto] }) items!: LabRunSummaryDto[];
}

export class SavedLabConfigDto {
  @ApiProperty() configId!: number;
  @ApiProperty() name!: string;
}
