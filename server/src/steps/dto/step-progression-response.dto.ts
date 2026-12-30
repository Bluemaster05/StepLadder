import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { GradeOverrideDto } from '../../grade-overrides/dto/grade-override.dto';
import {
  AttemptOverrideDto,
  DueDateOverrideDto,
} from '../../student-overrides/dto/student-override.dto';
import { GradingStatusEnum } from '../../submissions/enums/gradingStatus.enum';
import { GradedByUserSummaryDto } from '../../submissions/dto/submission-response.dto';

export class StepAttemptDto {
  @ApiProperty({ description: 'Submission ID' })
  id!: number;

  @ApiProperty({ description: 'Attempt number (1-based)' })
  attemptNumber!: number;

  @ApiProperty({
    description: 'Status of this attempt',
    enum: ['GRADED', 'SUBMITTED_FOR_REVIEW'],
  })
  status!: 'GRADED' | 'SUBMITTED_FOR_REVIEW';

  @ApiProperty({
    description: 'Where this attempt is in the grading process',
    enum: GradingStatusEnum,
    enumName: 'GradingStatusEnum',
  })
  gradingStatus!: GradingStatusEnum;

  @ApiProperty({
    description:
      'Whether it waits for the grader to pass the grader check. It uses no attempt until it is graded.',
  })
  isOnHold!: boolean;

  @ApiPropertyOptional({
    description: 'Why grading failed. Only set when gradingStatus is ERROR.',
    nullable: true,
    type: String,
  })
  gradingError?: string | null;

  @ApiProperty({ description: 'Timestamp when this attempt was submitted' })
  submittedAt!: string;

  @ApiPropertyOptional({
    description:
      'When the autograde job was queued. Null for manually graded steps.',
    nullable: true,
    type: String,
  })
  gradingQueuedAt?: string | null;

  @ApiPropertyOptional({
    description: 'When the autograder started running',
    nullable: true,
    type: String,
  })
  gradingStartedAt?: string | null;

  @ApiPropertyOptional({
    description: 'When the attempt reached GRADED or ERROR',
    nullable: true,
    type: String,
  })
  gradingFinishedAt?: string | null;

  @ApiPropertyOptional({
    description: 'Grade awarded for this attempt',
    nullable: true,
    type: Number,
  })
  grade?: number | null;

  @ApiPropertyOptional({
    description: 'Submitted content',
    nullable: true,
    type: String,
  })
  content?: string | null;

  @ApiPropertyOptional({
    description: 'Feedback HTML',
    nullable: true,
    type: String,
  })
  feedbackHtml?: string | null;

  @ApiPropertyOptional({
    description: 'The user who manually graded the submission, if any',
    type: () => GradedByUserSummaryDto,
    nullable: true,
  })
  gradedBy?: GradedByUserSummaryDto | null;
}

export class StepProgressEntryDto {
  @ApiProperty({ description: 'Step ID' })
  stepId!: number;

  @ApiProperty({ description: 'Step order' })
  order!: number;

  @ApiProperty({
    description: 'Whether this step is complete for the current user',
  })
  isComplete!: boolean;

  @ApiProperty({
    description: 'Whether this step is currently unlocked for the student',
  })
  isUnlocked!: boolean;

  @ApiProperty({
    description: 'Number of attempts made so far',
  })
  attemptsMade!: number;

  @ApiProperty({
    description: 'Current submission status for this step',
    enum: ['IN_PROGRESS', 'SUBMITTED_FOR_REVIEW', 'GRADED'],
  })
  submissionStatus!: 'IN_PROGRESS' | 'SUBMITTED_FOR_REVIEW' | 'GRADED';

  @ApiPropertyOptional({
    description:
      'Grading status of the latest attempt, or null if nothing has been submitted',
    enum: GradingStatusEnum,
    enumName: 'GradingStatusEnum',
    nullable: true,
  })
  gradingStatus?: GradingStatusEnum | null;

  @ApiPropertyOptional({
    description:
      "The grade that counts for this step: the teacher's override, or the one the step's grade policy keeps",
    type: Number,
    nullable: true,
  })
  grade?: number | null;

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
    description:
      "When the step's resubmission cooldown lets this user submit again. Null when they aren't waiting on it.",
    type: String,
    format: 'date-time',
    nullable: true,
  })
  cooldownEndsAt!: string | null;

  @ApiProperty({
    description: 'List of past attempts for this step',
    type: [StepAttemptDto],
  })
  attempts!: StepAttemptDto[];
}

export class StepProgressInfoDto {
  @ApiProperty({ description: 'Total number of steps in the assignment' })
  totalSteps!: number;

  @ApiProperty({
    description:
      'Current active step index (0-based). The step the student should work on next.',
  })
  currentStepIndex!: number;

  @ApiProperty({ description: 'Whether the student has completed all steps' })
  isComplete!: boolean;

  @ApiProperty({ description: 'Percentage of steps completed (0-100)' })
  progressPercent!: number;

  @ApiPropertyOptional({
    description: 'Next step ID after the current step, or null if on last step',
    nullable: true,
    type: Number,
  })
  nextStepId?: number | null;

  @ApiPropertyOptional({
    description: "Set when the teacher replaced the assignment's grade",
    type: GradeOverrideDto,
    nullable: true,
  })
  gradeOverride?: GradeOverrideDto | null;

  @ApiPropertyOptional({
    description:
      'Set when the teacher granted this student a custom due date on the assignment',
    type: DueDateOverrideDto,
    nullable: true,
  })
  dueDateOverride?: DueDateOverrideDto | null;

  @ApiProperty({
    description: 'Per-step completion status',
    type: [StepProgressEntryDto],
  })
  steps!: StepProgressEntryDto[];
}
