import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CourseResponseDto } from '../../courses/dto/course-response.dto';
import { StepProgressionModeEnum } from '../../steps/enums/stepProgressionMode.enum';
import { BeforeOpenEnum } from '../enums/beforeOpen.enum';
import { ContentFormatEnum } from '../../common/content/contentFormat';

export class AssignmentResponseDto {
  @ApiProperty({
    description: 'The unique identifier for the assignment',
    example: 1,
  })
  id!: number;
  @ApiProperty({
    description: 'The title of the assignment',
    example: 'Assignment 1',
  })
  title!: string;
  @ApiPropertyOptional({
    description: 'The date the assignment is due',
    example: '2023-01-01T00:00:00.000Z',
  })
  due_date?: Date;
  @ApiPropertyOptional({
    description:
      'When the assignment opens to students. Null means as soon as it is published.',
    example: '2023-01-01T00:00:00.000Z',
    type: String,
    format: 'date-time',
    nullable: true,
  })
  open_date?: Date | null;
  @ApiProperty({
    description:
      'What students see until the open date: nothing, or the assignment without its steps',
    enum: BeforeOpenEnum,
    example: BeforeOpenEnum.HIDE_ASSIGNMENT,
  })
  beforeOpen!: BeforeOpenEnum;
  @ApiProperty({
    description:
      'Whether the open date has come (always true without one). Students get no steps until then.',
    example: true,
  })
  isOpen!: boolean;
  @ApiProperty({
    description: 'The date and time when the assignment was created',
    example: '2023-01-01T00:00:00.000Z',
  })
  createdAt!: Date;
  @ApiProperty({
    description: 'The date and time when the assignment was last updated',
    example: '2023-01-01T00:00:00.000Z',
  })
  updatedAt!: Date;
  @ApiProperty({
    description: 'Whether the assignment is visible to students',
    example: true,
  })
  visableToStudents!: boolean;
  @ApiProperty({
    description: 'Whether the teacher closed the assignment',
    example: false,
  })
  isClosed!: boolean;
  @ApiProperty({
    description: 'Whether students may still hand in work after the due date',
    example: false,
  })
  allowLateSubmissions!: boolean;
  @ApiProperty({
    description:
      'Whether students can hand in work right now: open, not closed, and not past a due date that is enforced',
    example: true,
  })
  acceptsSubmissions!: boolean;
  @ApiProperty({
    description: 'The course associated with the assignment',
    type: CourseResponseDto,
  })
  course!: CourseResponseDto;
  @ApiPropertyOptional({
    description: 'How steps are presented to students',
    enum: StepProgressionModeEnum,
    example: 'FREE',
  })
  stepProgressionMode?: StepProgressionModeEnum;
  @ApiPropertyOptional({
    description:
      'Overview shown above the steps, in instructionsFormat (a TipTap JSON doc, sanitized HTML or plain text)',
    type: String,
    nullable: true,
  })
  instructions?: string | null;
  @ApiProperty({
    description: 'Format of instructions',
    enum: ContentFormatEnum,
    example: ContentFormatEnum.RICH_TEXT,
  })
  instructionsFormat!: ContentFormatEnum;
  @ApiPropertyOptional({
    description:
      'Whether TAs may confirm and dismiss similarity flags. Only sent to course staff.',
  })
  allowTaSimilarityResolution?: boolean;
}
