import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { GradeOverrideDto } from '../../grade-overrides/dto/grade-override.dto';
import {
  AttemptOverrideDto,
  DueDateOverrideDto,
} from '../../student-overrides/dto/student-override.dto';
import { StepCompletionCriterionEnum } from '../../steps/enums/stepCompletionCriterion.enum';
import { StepContentTypeEnum } from '../../steps/enums/stepContentType.enum';
import { StepProgressionModeEnum } from '../../steps/enums/stepProgressionMode.enum';
import { GradingTypeResponseDto } from '../../grading-type/dto/grading-type-response.dto';
import { SubmissionTypeResponseDto } from '../../submission-type/dto/submission-type-response.dto';
import { StudentSummaryDto } from './assignment-student-breakdown.dto';
import { GradingStatusEnum } from '../../submissions/enums/gradingStatus.enum';
import { GradedByUserSummaryDto } from '../../submissions/dto/submission-response.dto';

export class StudentStepSubmissionDto {
  @ApiProperty({
    description: 'The unique identifier of the submission',
    example: 1,
  })
  id!: number;

  @ApiPropertyOptional({
    description: 'The content or file path of the submission',
    example: '1_2_17777939.zip',
  })
  content?: string;

  @ApiPropertyOptional({
    description: 'The grade for the submission',
    type: Number,
    example: 10,
    nullable: true,
  })
  grade?: number | null;

  @ApiPropertyOptional({
    description: 'HTML feedback for the submission',
    example: '<p>Good job!</p>',
  })
  feedback_html?: string;

  @ApiPropertyOptional({
    description: 'Grading status of the submission',
    enum: GradingStatusEnum,
    enumName: 'GradingStatusEnum',
  })
  status?: GradingStatusEnum;

  @ApiPropertyOptional({
    description: 'Why grading failed. Only set when status is ERROR.',
    nullable: true,
    type: String,
  })
  gradingError?: string | null;

  @ApiPropertyOptional({
    description: 'The user who manually graded the submission, if any',
    type: () => GradedByUserSummaryDto,
    nullable: true,
  })
  gradedBy?: GradedByUserSummaryDto | null;

  @ApiProperty({ description: 'When the submission was created' })
  createdAt!: Date;

  @ApiProperty({ description: 'When the submission was updated' })
  updatedAt!: Date;
}

export class StudentStepDetailDto {
  @ApiProperty({ description: 'Step ID', example: 1 })
  id!: number;

  @ApiProperty({ description: 'Step order in assignment', example: 1 })
  order!: number;

  @ApiProperty({ description: 'Points for this step', example: 10 })
  points!: number;

  @ApiPropertyOptional({
    description: 'Max attempts allowed (null if unlimited)',
    example: 5,
    type: Number,
    nullable: true,
  })
  max_attempts?: number | null;

  @ApiPropertyOptional({
    description: 'Which field holds the instructions (HTML or RICH_TEXT)',
    enum: StepContentTypeEnum,
  })
  contentType?: StepContentTypeEnum;

  @ApiPropertyOptional({
    description:
      'HTML instructions for the step, used when contentType is HTML',
    type: String,
    nullable: true,
  })
  step_html?: string | null;

  @ApiPropertyOptional({
    description:
      'Serialized TipTap instructions for the step, used when contentType is RICH_TEXT',
    type: String,
    nullable: true,
  })
  step_rich_text?: string | null;

  @ApiProperty({
    description: 'Completion criterion',
    enum: StepCompletionCriterionEnum,
  })
  completionCriterion!: StepCompletionCriterionEnum;

  @ApiPropertyOptional({
    description:
      'Number of attempts required to unlock if criterion is ATTEMPT_THRESHOLD',
  })
  unlockedAttempts?: number;

  @ApiProperty({
    description: 'Grading type of the step',
    type: GradingTypeResponseDto,
  })
  gradingType!: GradingTypeResponseDto;

  @ApiProperty({
    description: 'Submission type of the step',
    type: SubmissionTypeResponseDto,
  })
  submissionType!: SubmissionTypeResponseDto;

  @ApiProperty({
    description: 'Whether the student has completed this step',
    example: true,
  })
  isComplete!: boolean;

  @ApiProperty({
    description: 'Whether this is the step the student is currently on',
    example: false,
  })
  isCurrent!: boolean;

  @ApiProperty({
    description: 'Whether this step is unlocked for the student',
    example: true,
  })
  isUnlocked!: boolean;

  @ApiProperty({
    description: 'Number of attempts the student has made',
    example: 1,
  })
  attempts!: number;

  @ApiProperty({
    description: 'Whether this step has a submission awaiting checkoff',
    example: false,
  })
  hasAwaitingCheckoff!: boolean;

  @ApiPropertyOptional({
    description: 'Title of the step',
    example: 'Step 1: Introduction',
  })
  title?: string;

  @ApiPropertyOptional({
    description: 'Score earned by the student on this step',
    example: 10,
  })
  score?: number;

  @ApiPropertyOptional({
    description: "Set when the teacher replaced the step's grade",
    type: GradeOverrideDto,
    nullable: true,
  })
  gradeOverride?: GradeOverrideDto | null;

  @ApiPropertyOptional({
    description: 'Set when the teacher granted this student extra attempts',
    type: AttemptOverrideDto,
    nullable: true,
  })
  attemptOverride?: AttemptOverrideDto | null;

  @ApiProperty({
    description: 'Submissions made by the student for this step',
    type: [StudentStepSubmissionDto],
  })
  submissions!: StudentStepSubmissionDto[];
}

export class StudentAssignmentProgressResponseDto {
  @ApiProperty({ description: 'Student details', type: StudentSummaryDto })
  student!: StudentSummaryDto;

  @ApiProperty({ description: 'Assignment ID', example: 1 })
  assignmentId!: number;

  @ApiProperty({ description: 'Assignment title', example: 'Assignment 1' })
  assignmentTitle!: string;

  @ApiProperty({
    description: 'Step progression mode',
    enum: StepProgressionModeEnum,
  })
  stepProgressionMode!: StepProgressionModeEnum;

  @ApiProperty({
    description: 'Total number of steps in assignment',
    example: 5,
  })
  totalSteps!: number;

  @ApiProperty({ description: 'Number of completed steps', example: 2 })
  completedSteps!: number;

  @ApiProperty({ description: 'Progress percentage (0 - 100)', example: 40 })
  progressPercent!: number;

  @ApiPropertyOptional({
    description: 'Total points earned by the student on this assignment',
    example: 40,
  })
  pointsEarned?: number;

  @ApiPropertyOptional({
    description: "Set when the teacher replaced the assignment's grade",
    type: GradeOverrideDto,
    nullable: true,
  })
  gradeOverride?: GradeOverrideDto | null;

  @ApiPropertyOptional({
    description: "The assignment's class due date, or null if none is set",
    type: String,
    nullable: true,
  })
  dueDate?: string | null;

  @ApiPropertyOptional({
    description:
      'Set when the teacher granted this student a custom due date on the assignment',
    type: DueDateOverrideDto,
    nullable: true,
  })
  dueDateOverride?: DueDateOverrideDto | null;

  @ApiPropertyOptional({
    description: 'Total points possible for this assignment',
    example: 40,
  })
  totalPoints?: number;

  @ApiProperty({
    description: 'Whether the assignment is complete for the student',
    example: false,
  })
  isComplete!: boolean;

  @ApiPropertyOptional({
    description: 'The ID of the step the student is currently on',
    type: Number,
    nullable: true,
    example: 3,
  })
  currentStepId?: number | null;

  @ApiPropertyOptional({
    description: 'The order of the step the student is currently on',
    type: Number,
    nullable: true,
    example: 2,
  })
  currentStepOrder?: number | null;

  @ApiProperty({
    description:
      'All steps for the assignment with student progress and submissions',
    type: [StudentStepDetailDto],
  })
  steps!: StudentStepDetailDto[];
}
