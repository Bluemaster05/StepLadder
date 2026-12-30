import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

import { type Express } from 'express';
import { StepCompletionCriterionEnum } from '../enums/stepCompletionCriterion.enum';
import { StepGradePolicyEnum } from '../enums/stepGradePolicy.enum';
import { StepContentTypeEnum } from '../enums/stepContentType.enum';
import { ContentFormatEnum } from '../../common/content/contentFormat';
import {
  IsOptionalNotNull,
  IsPositiveId,
  MAX_PG_INT,
  MaxLength,
  toNullableNumber,
  toStrictBoolean,
  toStrictNumber,
} from '../../common/validation/validationDecorators';

export const MAX_BUILD_COMMAND_LENGTH = 4000;
export const MAX_STEP_TITLE_LENGTH = 255;
/** Largest points, scores and attempt counts a step takes; well inside the integer columns. */
export const MAX_STEP_NUMBER = 100_000;
/** Longest resubmission cooldown and grading delay: 7 days. */
export const MAX_STEP_WAIT_MINUTES = 7 * 24 * 60;

export class CreateStepDto {
  @ApiPropertyOptional({
    description: 'The title of the step',
    example: 'Step 1: Introduction',
  })
  @IsString()
  @MaxLength(MAX_STEP_TITLE_LENGTH)
  @IsOptionalNotNull()
  title?: string;

  @ApiPropertyOptional({
    description: 'Whether this step is saved as a draft',
    example: false,
  })
  @Transform(toStrictBoolean)
  @IsBoolean()
  @IsOptionalNotNull()
  is_draft?: boolean;

  @ApiPropertyOptional({
    description:
      'The HTML page for the step, used when content_type is HTML. Scripts and other unsafe markup are removed.',
    example: '<p>This is the introduction step.</p>',
  })
  @IsString()
  @IsOptionalNotNull()
  step_html?: string;

  @ApiPropertyOptional({
    description:
      'The serialized TipTap document for the step, used when content_type is RICH_TEXT',
    example: '{"type":"doc","content":[]}',
  })
  @IsString()
  @IsOptionalNotNull()
  step_rich_text?: string;

  @ApiPropertyOptional({
    description: 'The content format of the step (HTML or RICH_TEXT)',
    example: StepContentTypeEnum.RICH_TEXT,
    enum: StepContentTypeEnum,
  })
  @IsEnum(StepContentTypeEnum)
  @IsOptionalNotNull()
  content_type?: StepContentTypeEnum;

  @ApiPropertyOptional({
    description:
      'Reminders for the teacher and TAs on what to look for when grading. Never shown to students. A TipTap JSON doc, HTML (sanitized) or plain text, per grading_notes_format. Empty clears it.',
    type: String,
    nullable: true,
  })
  @IsString()
  @IsOptional()
  grading_notes?: string | null;

  @ApiPropertyOptional({
    description:
      'Format of grading_notes. Changing it without sending grading_notes clears them.',
    enum: ContentFormatEnum,
    example: ContentFormatEnum.RICH_TEXT,
  })
  @IsEnum(ContentFormatEnum)
  @IsOptionalNotNull()
  grading_notes_format?: ContentFormatEnum;

  @ApiPropertyOptional({
    description: 'The points for the step',
    example: 10,
  })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(0)
  @Max(MAX_STEP_NUMBER)
  @IsOptionalNotNull()
  points?: number;

  @ApiPropertyOptional({
    description:
      'The maximum number of attempts for the step (null or omitted for unlimited)',
    example: 3,
    type: Number,
    nullable: true,
  })
  // Sent as a multipart field, so "" and "null" mean unlimited
  @Transform(toNullableNumber)
  @IsInt()
  @Min(0)
  @Max(MAX_STEP_NUMBER)
  @IsOptional()
  max_attempts?: number | null;

  @ApiPropertyOptional({
    description: 'The minimum score required to pass the step',
    example: 7,
    type: Number,
    nullable: true,
  })
  // Sent as a multipart field, so "" and "null" clear the passing score
  @Transform(toNullableNumber)
  @IsInt()
  @Min(0)
  @Max(MAX_STEP_NUMBER)
  @IsOptional()
  min_score?: number | null;

  @ApiPropertyOptional({
    description:
      'The order of the step in the assignment (defaults to next order)',
    example: 1,
  })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(0)
  @Max(MAX_STEP_NUMBER)
  @IsOptionalNotNull()
  order?: number;

  @ApiPropertyOptional({
    description: 'How step completion is determined',
    example: 'MANUAL_CHECKOFF',
    enum: StepCompletionCriterionEnum,
  })
  @IsEnum(StepCompletionCriterionEnum)
  @IsOptionalNotNull()
  completion_criterion?: StepCompletionCriterionEnum;

  @ApiPropertyOptional({
    description:
      'Which grade counts when a student submits more than once: the highest (default) or the latest graded attempt',
    example: StepGradePolicyEnum.HIGHEST,
    enum: StepGradePolicyEnum,
    enumName: 'StepGradePolicyEnum',
  })
  @IsEnum(StepGradePolicyEnum)
  @IsOptionalNotNull()
  grade_policy?: StepGradePolicyEnum;

  @ApiPropertyOptional({
    description:
      "Grader config for autograded steps: one of the course teacher's configs. Null, empty or omitted means the app default.",
    type: Number,
    nullable: true,
    example: 3,
  })
  // Sent as a multipart field, so "" and "null" also mean "use the default"
  @Transform(toNullableNumber)
  @IsPositiveId()
  @IsOptional()
  grader_config_id?: number | null;

  @ApiPropertyOptional({
    description:
      'Autograded steps: runs once per grading file, as the grader user and with internet, in the unpacked grader (bash -e -c). The result is built into the grader image. Install dependencies or compile here. Empty clears it.',
    type: String,
    nullable: true,
    example: 'npm ci',
  })
  @IsString()
  @MaxLength(MAX_BUILD_COMMAND_LENGTH)
  @IsOptional()
  build_command?: string | null;

  @ApiPropertyOptional({
    description:
      "Autograded steps: run student code in the grader's container, so the grader can import it. Submissions are then graded without a grader check, and students can change their own scores. Default false.",
    example: false,
  })
  @Transform(toStrictBoolean)
  @IsBoolean()
  @IsOptionalNotNull()
  single_container?: boolean;

  @ApiPropertyOptional({
    description:
      'Number of attempts required before unlocking next step (used when criterion is ATTEMPT_THRESHOLD)',
    example: 3,
  })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(0)
  @Max(MAX_STEP_NUMBER)
  @IsOptionalNotNull()
  unlocked_attempts?: number;

  @ApiPropertyOptional({
    description:
      'Largest file a student may upload for this step, in MB (default 50). Can be at most the platform maximum.',
    example: 50,
  })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(1)
  @Max(MAX_PG_INT)
  @IsOptionalNotNull()
  max_upload_mb?: number;

  @ApiPropertyOptional({
    description:
      'Minutes a student waits after submitting before they can submit again. Null, empty or omitted means no wait.',
    type: Number,
    nullable: true,
    minimum: 1,
    maximum: MAX_STEP_WAIT_MINUTES,
  })
  // Sent as a multipart field, so "" and "null" turn it off
  @Transform(toNullableNumber)
  @IsInt()
  @Min(1)
  @Max(MAX_STEP_WAIT_MINUTES)
  @IsOptional()
  resubmit_cooldown_minutes?: number | null;

  @ApiPropertyOptional({
    description:
      'Autograded steps: minutes a submission waits before it joins the grading queue. Null, empty or omitted means no wait.',
    type: Number,
    nullable: true,
    minimum: 1,
    maximum: MAX_STEP_WAIT_MINUTES,
  })
  @Transform(toNullableNumber)
  @IsInt()
  @Min(1)
  @Max(MAX_STEP_WAIT_MINUTES)
  @IsOptional()
  grading_delay_minutes?: number | null;

  @ApiPropertyOptional({
    description:
      "Compare students' submissions on this step and flag ones that look alike (default true)",
    example: true,
  })
  @Transform(toStrictBoolean)
  @IsBoolean()
  @IsOptionalNotNull()
  similarity_check_enabled?: boolean;

  @ApiPropertyOptional({
    description:
      'Work shared by more than this share of the class counts as starter code and is not compared, in percent. Null, empty or omitted means the default (30).',
    type: Number,
    nullable: true,
    minimum: 5,
    maximum: 100,
  })
  @Transform(toNullableNumber)
  @IsInt()
  @Min(5)
  @Max(100)
  @IsOptional()
  similarity_boilerplate_percent?: number | null;

  @ApiPropertyOptional({
    description:
      'How much two submissions must share to be flagged, in percent. Null, empty or omitted means the default (70).',
    type: Number,
    nullable: true,
    minimum: 30,
    maximum: 100,
  })
  @Transform(toNullableNumber)
  @IsInt()
  @Min(30)
  @Max(100)
  @IsOptional()
  similarity_threshold_percent?: number | null;

  @ApiPropertyOptional({
    description: 'The ID of the submission type for the step',
    example: 1,
  })
  @Transform(toStrictNumber)
  @IsPositiveId()
  @IsOptionalNotNull()
  submission_type_id?: number;

  @ApiPropertyOptional({
    description: 'The ID of the grading type for the step',
    example: 1,
  })
  @Transform(toStrictNumber)
  @IsPositiveId()
  @IsOptionalNotNull()
  grading_type_id?: number;

  @ApiProperty({
    description: 'The ID of the assignment for the step',
    example: 1,
  })
  @Transform(toStrictNumber)
  @IsPositiveId()
  assignment_id!: number;

  @ApiPropertyOptional({
    description:
      'The file for the step, if applicable. This should be a zip file containing any necessary grading files.',
    type: 'string',
    format: 'binary',
  })
  @IsOptional()
  file?: Express.Multer.File;
}
