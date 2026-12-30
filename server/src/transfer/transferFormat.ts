import { OmitType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { BeforeOpenEnum } from '../assignments/enums/beforeOpen.enum';
import { AttachmentKindEnum } from '../assignments/entities/assignment-attachment.entity';
import { MAX_LINK_URL_LENGTH } from '../assignments/attachments/create-attachment-link.dto';
import { ContentFormatEnum } from '../common/content/contentFormat';
import { Semester } from '../courses/enums/semester.enum';
import { CreateGraderConfigDto } from '../grader-configs/dto/grader-config.dto';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import {
  MAX_BUILD_COMMAND_LENGTH,
  MAX_LAB_POINTS,
  MAX_SAMPLE_TEXT_LENGTH,
} from '../labs/dto/lab.dto';
import { LabSampleKindEnum } from '../labs/enums/labSampleKind.enum';
import { MAX_STEP_WAIT_MINUTES } from '../steps/dto/create-step.dto';
import { StepCompletionCriterionEnum } from '../steps/enums/stepCompletionCriterion.enum';
import { StepContentTypeEnum } from '../steps/enums/stepContentType.enum';
import { StepGradePolicyEnum } from '../steps/enums/stepGradePolicy.enum';
import { StepProgressionModeEnum } from '../steps/enums/stepProgressionMode.enum';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import {
  MAX_PG_INT,
  MaxLength,
} from '../common/validation/validationDecorators';

/**
 * What's in an export file (docs/CourseTransfer.md): a gzipped tar with manifest.json first,
 * then each file the manifest mentions. Rows refer to each other by position instead of by
 * database id, because ids mean nothing on another server.
 *
 * Servers may run different versions, so older files must keep importing: only add optional
 * fields, and raise TRANSFER_VERSION for a change an older server would get wrong.
 */
export const TRANSFER_FORMAT = 'stepladder-export';
export const TRANSFER_VERSION = 1;
/** Not .zip or .tar.gz: Safari unpacks those as it downloads them. */
export const TRANSFER_EXTENSION = '.stepladder';
export const MANIFEST_NAME = 'manifest.json';
/** Largest manifest written or read; it's held in memory. */
export const MAX_MANIFEST_BYTES = 64 * 1024 * 1024;

const FILE_NAME = /^files\/\d{1,9}$/;
const MAX_ROWS = 10_000;

const IsFileName = () =>
  Matches(FILE_NAME, { message: '$property must name a file in the export' });

/** A date and time `Date` can read. ISO 8601 also allows week dates like 2026-W01, which it can't. */
function IsDateTime(): PropertyDecorator {
  return (target, property) => {
    IsISO8601({ strict: true })(target, property);
    Matches(/^(?!0000)\d{4}-\d{2}-\d{2}(T|$)/, {
      // COPY-AUDIT: claude-opus
      message: '$property must be a valid date',
    })(target, property);
  };
}

/** An integer the database can hold. */
function IsDbInt(min = -MAX_PG_INT): PropertyDecorator {
  return (target, property) => {
    IsInt()(target, property);
    Min(min)(target, property);
    Max(MAX_PG_INT)(target, property);
  };
}

/** A list of `type`, each checked too. */
function IsListOf(type: () => new () => object): PropertyDecorator {
  return (target, property) => {
    IsArray()(target, property);
    ArrayMaxSize(MAX_ROWS)(target, property);
    // ValidateNested accepts a list in place of an object, and only checks what's in it
    IsObject({ each: true })(target, property);
    ValidateNested({ each: true })(target, property);
    Type(type)(target, property);
  };
}

/**
 * A grader config. Unlike when saving one, any image is accepted here: one this server
 * doesn't offer is swapped on import, so it doesn't stop a whole course from moving.
 */
export class TransferConfig extends OmitType(CreateGraderConfigDto, [
  'image',
] as const) {
  @IsString()
  @MaxLength(255)
  image!: string;
}

/** A config's settings without its name and notes, as a lab holds them. */
export class TransferSettings extends OmitType(TransferConfig, [
  'name',
  'description',
  'notes',
] as const) {}

export class TransferAttachment {
  @IsEnum(AttachmentKindEnum)
  kind!: AttachmentKindEnum;

  /** A file's name, or a link's title. */
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  fileName!: string;

  @ValidateIf((a: TransferAttachment) => a.kind === AttachmentKindEnum.LINK)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(MAX_LINK_URL_LENGTH)
  url?: string | null;

  @ValidateIf((a: TransferAttachment) => a.kind === AttachmentKindEnum.FILE)
  @IsFileName()
  file?: string | null;
}

export class TransferStep {
  @IsString()
  @MaxLength(255)
  @IsOptional()
  title?: string | null;

  @IsBoolean()
  isDraft!: boolean;

  @IsEnum(StepContentTypeEnum)
  contentType!: StepContentTypeEnum;

  /** The instructions, in the format contentType names. */
  @IsString()
  @IsOptional()
  content?: string | null;

  @IsString()
  @IsOptional()
  gradingNotes?: string | null;

  @IsEnum(ContentFormatEnum)
  gradingNotesFormat!: ContentFormatEnum;

  @IsDbInt()
  points!: number;

  @IsDbInt()
  order!: number;

  @IsDbInt()
  @IsOptional()
  maxAttempts?: number | null;

  @IsDbInt()
  @IsOptional()
  minScore?: number | null;

  @IsEnum(StepCompletionCriterionEnum)
  completionCriterion!: StepCompletionCriterionEnum;

  /** Missing from files made before steps had one, which kept the highest grade. */
  @IsEnum(StepGradePolicyEnum)
  @IsOptional()
  gradePolicy?: StepGradePolicyEnum | null;

  /** The waits are missing from files made before steps had them. */
  @IsInt()
  @Min(1)
  @Max(MAX_STEP_WAIT_MINUTES)
  @IsOptional()
  resubmitCooldownMinutes?: number | null;

  @IsInt()
  @Min(1)
  @Max(MAX_STEP_WAIT_MINUTES)
  @IsOptional()
  gradingDelayMinutes?: number | null;

  /** The similarity settings are missing from files made before steps had them. */
  @IsBoolean()
  @IsOptional()
  similarityCheckEnabled?: boolean | null;

  @IsInt()
  @Min(5)
  @Max(100)
  @IsOptional()
  similarityBoilerplatePercent?: number | null;

  @IsInt()
  @Min(30)
  @Max(100)
  @IsOptional()
  similarityThresholdPercent?: number | null;

  @IsDbInt()
  @IsOptional()
  unlockedAttempts?: number | null;

  @IsDbInt(1)
  maxUploadMb!: number;

  @IsEnum(SubmissionTypeEnum)
  submissionType!: SubmissionTypeEnum;

  @IsEnum(GradingTypeEnum)
  gradingType!: GradingTypeEnum;

  /** Position in the manifest's configs. Null means the app default. */
  @IsDbInt(0)
  @IsOptional()
  config?: number | null;

  @IsString()
  @MaxLength(MAX_BUILD_COMMAND_LENGTH)
  @IsOptional()
  buildCommand?: string | null;

  @IsFileName()
  @IsOptional()
  gradingFile?: string | null;

  @IsListOf(() => TransferAttachment)
  attachments!: TransferAttachment[];
}

export class TransferAssignment {
  @IsString()
  @MaxLength(50)
  title!: string;

  @IsDateTime()
  @IsOptional()
  dueDate?: string | null;

  /** This and beforeOpen are missing from files made before they existed. */
  @IsDateTime()
  @IsOptional()
  openDate?: string | null;

  @IsEnum(BeforeOpenEnum)
  @IsOptional()
  beforeOpen?: BeforeOpenEnum;

  @IsBoolean()
  visibleToStudents!: boolean;

  /** This and allowLateSubmissions are missing from files made before they existed. */
  @IsBoolean()
  @IsOptional()
  isClosed?: boolean;

  @IsBoolean()
  @IsOptional()
  allowLateSubmissions?: boolean;

  @IsString()
  @IsOptional()
  instructions?: string | null;

  @IsEnum(ContentFormatEnum)
  instructionsFormat!: ContentFormatEnum;

  @IsEnum(StepProgressionModeEnum)
  stepProgressionMode!: StepProgressionModeEnum;

  @IsBoolean()
  @IsOptional()
  allowTaSimilarityResolution?: boolean | null;

  /** The assignment's own; each step has its own list. */
  @IsListOf(() => TransferAttachment)
  attachments!: TransferAttachment[];

  @IsListOf(() => TransferStep)
  steps!: TransferStep[];
}

export class TransferCourse {
  @IsString()
  @MaxLength(50)
  title!: string;

  @IsDbInt(0)
  @IsOptional()
  sequenceNumber?: number | null;

  @IsEnum(Semester)
  @IsOptional()
  semester?: Semester | null;

  @IsDbInt(0)
  @IsOptional()
  year?: number | null;

  @IsBoolean()
  archived!: boolean;

  @IsListOf(() => TransferAssignment)
  assignments!: TransferAssignment[];
}

export class TransferSample {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;

  @IsEnum(LabSampleKindEnum)
  kind!: LabSampleKindEnum;

  @IsString()
  @MaxLength(MAX_SAMPLE_TEXT_LENGTH)
  @IsOptional()
  textContent?: string | null;

  @IsString()
  @MaxLength(255)
  @IsOptional()
  originalName?: string | null;

  @IsNumber()
  @IsOptional()
  expectedScore?: number | null;

  @ValidateIf((s: TransferSample) => s.kind !== LabSampleKindEnum.TEXT)
  @IsFileName()
  file?: string | null;
}

export class TransferLab {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;

  @IsObject()
  @ValidateNested()
  @Type(() => TransferSettings)
  settings!: TransferSettings;

  @IsString()
  @MaxLength(MAX_BUILD_COMMAND_LENGTH)
  @IsOptional()
  buildCommand?: string | null;

  @IsInt()
  @Min(0)
  @Max(MAX_LAB_POINTS)
  totalPoints!: number;

  @IsFileName()
  @IsOptional()
  graderFile?: string | null;

  @IsString()
  @MaxLength(255)
  @IsOptional()
  graderOriginalName?: string | null;

  /** The config the lab was started from: its position in the manifest's configs. */
  @IsDbInt(0)
  @IsOptional()
  sourceConfig?: number | null;

  @IsListOf(() => TransferSample)
  samples!: TransferSample[];
}

export class TransferManifest {
  @IsIn([TRANSFER_FORMAT])
  format!: typeof TRANSFER_FORMAT;

  @IsInt()
  version!: number;

  @IsDateTime()
  exportedAt!: string;

  /**
   * The exporting server's app default config, when a step grades with it. The importing
   * server's may differ, which the teacher is told about.
   */
  @IsObject()
  @ValidateNested()
  @Type(() => TransferSettings)
  @IsOptional()
  appDefault?: TransferSettings | null;

  @IsListOf(() => TransferConfig)
  configs!: TransferConfig[];

  @IsListOf(() => TransferCourse)
  courses!: TransferCourse[];

  @IsListOf(() => TransferLab)
  labs!: TransferLab[];
}

/** Every file name the manifest mentions. */
export function manifestFiles(manifest: TransferManifest): string[] {
  const names: (string | null | undefined)[] = [];
  for (const course of manifest.courses) {
    for (const assignment of course.assignments) {
      names.push(...assignment.attachments.map((a) => a.file));
      for (const step of assignment.steps) {
        names.push(step.gradingFile, ...step.attachments.map((a) => a.file));
      }
    }
  }
  for (const lab of manifest.labs) {
    names.push(lab.graderFile, ...lab.samples.map((s) => s.file));
  }
  return names.filter((name): name is string => !!name);
}

/** Every position in `configs` the manifest's steps and labs point at. */
export function manifestConfigRefs(manifest: TransferManifest): number[] {
  const refs = [
    ...manifest.courses.flatMap((course) =>
      course.assignments.flatMap((assignment) =>
        assignment.steps.map((step) => step.config),
      ),
    ),
    ...manifest.labs.map((lab) => lab.sourceConfig),
  ];
  return refs.filter((ref): ref is number => typeof ref === 'number');
}
