import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { StepProgressionModeEnum } from '../../steps/enums/stepProgressionMode.enum';
import { ContentFormatEnum } from '../../common/content/contentFormat';

export class CreateAssignmentDto {
  @ApiProperty({
    description: 'The title of the assignment',
    example: 'Assignment 1',
    maxLength: 50,
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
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
  @IsISO8601()
  @IsOptional()
  due_date?: Date | null;

  @ApiProperty({
    description: 'The ID of the course the assignment belongs to',
    example: 1,
  })
  @IsNumber()
  course_id!: number;

  @ApiProperty({
    description: 'Whether the assignment is visible to students',
    example: true,
  })
  @IsBoolean()
  @IsOptional()
  visableToStudents?: boolean;

  @ApiPropertyOptional({
    description:
      'Closes the assignment: students can read it but not hand anything in, whatever its due date',
    example: false,
  })
  @IsBoolean()
  @IsOptional()
  isClosed?: boolean;

  @ApiPropertyOptional({
    description: 'Whether students may still hand in work after the due date',
    example: false,
  })
  @IsBoolean()
  @IsOptional()
  allowLateSubmissions?: boolean;

  @ApiPropertyOptional({
    description: 'How steps are presented to students',
    example: 'FREE',
    enum: StepProgressionModeEnum,
  })
  @IsEnum(StepProgressionModeEnum)
  @IsOptional()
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
  @IsOptional()
  instructions_format?: ContentFormatEnum;
}
