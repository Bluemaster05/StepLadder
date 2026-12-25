import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import { StepProgressionModeEnum } from '../../steps/enums/stepProgressionMode.enum';
import { BeforeOpenEnum } from '../enums/beforeOpen.enum';
import { ContentFormatEnum } from '../../common/content/contentFormat';
import {
  IsOptionalNotNull,
  IsPositiveId,
  IsValidIsoDate,
  MaxLength,
  trimString,
} from '../../common/validation/validationDecorators';

export class CreateAssignmentDto {
  @ApiProperty({
    description: 'The title of the assignment',
    example: 'Assignment 1',
    maxLength: 50,
  })
  @Transform(trimString)
  @IsNotEmpty()
  @MaxLength(50)
  @IsString()
  title!: string;

  @ApiPropertyOptional({
    description:
      'The date the assignment is due. Must be in ISO 8601 format. Null means no due date.',
    example: '2023-01-01T00:00:00.000Z',
    type: String,
    format: 'date-time',
    nullable: true,
  })
  @IsValidIsoDate()
  @IsOptional()
  due_date?: Date | null;

  @ApiPropertyOptional({
    description:
      'When a published assignment opens to students. Must be in ISO 8601 format and before the due date. Null means it opens as soon as it is published.',
    example: '2023-01-01T00:00:00.000Z',
    type: String,
    format: 'date-time',
    nullable: true,
  })
  @IsValidIsoDate()
  @IsOptional()
  open_date?: Date | null;

  @ApiPropertyOptional({
    description:
      'What students see until the open date: nothing, or the assignment without its steps',
    enum: BeforeOpenEnum,
    example: BeforeOpenEnum.HIDE_ASSIGNMENT,
  })
  @IsEnum(BeforeOpenEnum)
  @IsOptionalNotNull()
  beforeOpen?: BeforeOpenEnum;

  @ApiProperty({
    description: 'The ID of the course the assignment belongs to',
    example: 1,
  })
  @IsPositiveId()
  course_id!: number;

  @ApiProperty({
    description: 'Whether the assignment is visible to students',
    example: true,
  })
  @IsBoolean()
  @IsOptionalNotNull()
  visableToStudents?: boolean;

  @ApiPropertyOptional({
    description:
      'Closes the assignment: students can read it but not hand anything in, whatever its due date',
    example: false,
  })
  @IsBoolean()
  @IsOptionalNotNull()
  isClosed?: boolean;

  @ApiPropertyOptional({
    description: 'Whether students may still hand in work after the due date',
    example: false,
  })
  @IsBoolean()
  @IsOptionalNotNull()
  allowLateSubmissions?: boolean;

  @ApiPropertyOptional({
    description: 'How steps are presented to students',
    example: 'FREE',
    enum: StepProgressionModeEnum,
  })
  @IsEnum(StepProgressionModeEnum)
  @IsOptionalNotNull()
  step_progression_mode?: StepProgressionModeEnum;

  @ApiPropertyOptional({
    description:
      'Overview shown above the steps: a TipTap JSON doc, HTML (sanitized) or plain text, per instructions_format. Empty or null clears it.',
    type: String,
    nullable: true,
  })
  @IsString()
  @IsOptional()
  instructions?: string | null;

  @ApiPropertyOptional({
    description:
      'Format of instructions. Changing it without sending instructions clears them.',
    enum: ContentFormatEnum,
    example: ContentFormatEnum.RICH_TEXT,
  })
  @IsEnum(ContentFormatEnum)
  @IsOptionalNotNull()
  instructions_format?: ContentFormatEnum;

  @ApiPropertyOptional({
    description:
      'Let TAs confirm and dismiss similarity flags (default false). They can always see and add them.',
    example: false,
  })
  @IsBoolean()
  @IsOptionalNotNull()
  allow_ta_similarity_resolution?: boolean;
}
