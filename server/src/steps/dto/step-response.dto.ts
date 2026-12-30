import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SubmissionTypeResponseDto } from '../../submission-type/dto/submission-type-response.dto';
import { GradingTypeResponseDto } from '../../grading-type/dto/grading-type-response.dto';

import { StepCompletionCriterionEnum } from '../enums/stepCompletionCriterion.enum';
import { StepGradePolicyEnum } from '../enums/stepGradePolicy.enum';
import { StepContentTypeEnum } from '../enums/stepContentType.enum';
import { StepGraderStateEnum } from '../../grader-configs/enums/stepGraderState.enum';
import { ContentFormatEnum } from '../../common/content/contentFormat';

export class StepResponseDto {
  @ApiProperty({
    description: 'The unique identifier of the step',
    example: 1,
  })
  id!: number;
  @ApiPropertyOptional({
    description: 'The title of the step',
    example: 'Step 1: Introduction',
  })
  title?: string;
  @ApiProperty({
    description: 'Whether the step is saved as a draft',
    example: false,
  })
  isDraft!: boolean;
  @ApiPropertyOptional({
    description: 'The HTML page for the step, used when contentType is HTML',
    example: '<p>This is a sample step.</p>',
    type: String,
    nullable: true,
  })
  step_html?: string | null;
  @ApiPropertyOptional({
    description:
      'The serialized TipTap document for the step, used when contentType is RICH_TEXT',
    example: '{"type":"doc","content":[]}',
    type: String,
    nullable: true,
  })
  step_rich_text?: string | null;
  @ApiPropertyOptional({
    description: 'The format of the step content (HTML or RICH_TEXT)',
    example: StepContentTypeEnum.RICH_TEXT,
    enum: StepContentTypeEnum,
  })
  contentType?: StepContentTypeEnum;
  @ApiProperty({
    description: 'The points awarded for completing the step',
    example: 10,
  })
  points!: number;
  @ApiPropertyOptional({
    description:
      'The maximum number of attempts allowed for the step (null if unlimited)',
    example: 3,
    type: Number,
    nullable: true,
  })
  max_attempts?: number | null;
  @ApiPropertyOptional({
    description: 'The minimum score required to pass the step (null if none)',
    example: 7,
    type: Number,
    nullable: true,
  })
  min_score?: number | null;
  @ApiPropertyOptional({
    description:
      "Id of the step's grader config; null means it uses the app default",
    type: Number,
    nullable: true,
    example: 3,
  })
  graderConfig?: number | null;
  @ApiProperty({
    description: 'The order of the step in the assignment',
    example: 1,
  })
  order!: number;
  @ApiPropertyOptional({
    description: 'The name of the grading file',
    example: 'grading.zip',
  })
  gradingFileName?: string;
  @ApiProperty({
    description: 'The submission type for the step',
    type: SubmissionTypeResponseDto,
  })
  submissionType!: SubmissionTypeResponseDto;
  @ApiProperty({
    description: 'The grading type for the step',
    type: GradingTypeResponseDto,
  })
  gradingType!: GradingTypeResponseDto;
  @ApiProperty({
    description: 'The id of theassignment to which the step belongs',
    example: 1,
  })
  assignment!: number;
  @ApiPropertyOptional({
    description: 'How step completion is determined',
    example: StepCompletionCriterionEnum.MANUAL_CHECKOFF,
    enum: StepCompletionCriterionEnum,
  })
  completionCriterion?: StepCompletionCriterionEnum;
  @ApiProperty({
    description: 'Which grade counts when a student submits more than once',
    enum: StepGradePolicyEnum,
    enumName: 'StepGradePolicyEnum',
  })
  gradePolicy!: StepGradePolicyEnum;
  @ApiPropertyOptional({
    description: 'Number of attempts required before unlocking next step',
    example: 3,
  })
  unlockedAttempts?: number;
  @ApiProperty({
    description: 'Largest file a student may upload for this step, in MB',
    example: 50,
  })
  maxUploadMb!: number;
  @ApiPropertyOptional({
    description:
      'Minutes a student waits after submitting before they can submit again (null if none)',
    type: Number,
    nullable: true,
    example: 30,
  })
  resubmitCooldownMinutes?: number | null;
  @ApiPropertyOptional({
    description:
      'Minutes an autograded submission waits before it joins the grading queue (null if none)',
    type: Number,
    nullable: true,
    example: 10,
  })
  gradingDelayMinutes?: number | null;
  @ApiPropertyOptional({
    description:
      'Grading reminders for the teacher and TAs, in gradingNotesFormat. Only sent to course staff.',
    type: String,
    nullable: true,
  })
  gradingNotes?: string | null;
  @ApiPropertyOptional({
    description: 'Format of gradingNotes. Only sent to course staff.',
    enum: ContentFormatEnum,
  })
  gradingNotesFormat?: ContentFormatEnum;
  @ApiPropertyOptional({
    description:
      "Whether the grader passed the grader check. Submissions wait until it has, unless student code runs in the grader's container (see StepGraderStateEnum); null without a grader. Only sent to course staff.",
    enum: StepGraderStateEnum,
    enumName: 'StepGraderStateEnum',
    nullable: true,
  })
  graderState?: StepGraderStateEnum | null;
  @ApiPropertyOptional({
    description:
      "Whether student code runs in the grader's container, where it can change its own score. Only sent to course staff.",
  })
  isSingleContainer?: boolean;
  @ApiPropertyOptional({
    description:
      "Whether students' submissions are compared with each other. Only sent to course staff.",
  })
  similarityCheckEnabled?: boolean;
  @ApiPropertyOptional({
    description:
      'Share of the class above which shared work is starter code, in percent; null for the default. Only sent to course staff.',
    type: Number,
    nullable: true,
  })
  similarityBoilerplatePercent?: number | null;
  @ApiPropertyOptional({
    description:
      'How much two submissions must share to be flagged, in percent; null for the default. Only sent to course staff.',
    type: Number,
    nullable: true,
  })
  similarityThresholdPercent?: number | null;
}
