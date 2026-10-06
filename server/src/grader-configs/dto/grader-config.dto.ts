import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { NetworkAccessEnum } from '../enums/networkAccess.enum';
import { APPROVED_GRADER_IMAGES } from '../graderConfigDefaults';

/** Everything a teacher sets on a grader config. Paths are relative to /workspace. */
export class CreateGraderConfigDto {
  @ApiProperty({ example: 'Node tests, 5 minutes' })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsString()
  @MaxLength(500)
  @IsOptional()
  description?: string | null;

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
  @Type(() => Number)
  @IsInt()
  @Min(1)
  timeoutSeconds!: number;

  @ApiProperty({
    description: 'Memory limit in MB, up to the platform maximum',
    example: 512,
  })
  @Type(() => Number)
  @IsInt()
  @Min(64)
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

  @ApiProperty({
    description: 'Command that starts the grader, run with bash -c',
    example: 'bash teachers/run.sh',
  })
  @IsString()
  @MinLength(1)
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
  @IsOptional()
  recordActivity?: boolean;

  @ApiPropertyOptional({
    description:
      'Also record every file opened (needs recordActivity). Much slower on graders that load many files.',
    default: false,
  })
  @IsBoolean()
  @IsOptional()
  recordFileOpens?: boolean;
}

export class UpdateGraderConfigDto extends PartialType(CreateGraderConfigDto) {}

export class GraderConfigResponseDto {
  @ApiProperty() id!: number;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;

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
  @ApiProperty() command!: string;
  @ApiProperty() workingDir!: string;
  @ApiProperty() unwrapSingleFolder!: boolean;
  @ApiProperty() recordActivity!: boolean;
  @ApiProperty() recordFileOpens!: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: string;
}

export class GraderConfigUsageStepDto {
  @ApiProperty() stepId!: number;
  @ApiProperty() stepOrder!: number;
  @ApiProperty() assignmentId!: number;
  @ApiProperty() assignmentTitle!: string;
  @ApiProperty() courseId!: number;
  @ApiProperty() courseTitle!: string;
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

  @ApiProperty({ type: [String] })
  approvedImages!: string[];
}

export class UpdateGraderLimitsDto {
  @ApiPropertyOptional({ example: 600 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  maxGraderTimeoutSeconds?: number;

  @ApiPropertyOptional({ example: 2048 })
  @Type(() => Number)
  @IsInt()
  @Min(64)
  @IsOptional()
  maxGraderMemoryMb?: number;

  @ApiPropertyOptional({ example: 500 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  maxUploadMb?: number;
}
