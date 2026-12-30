import { ApiProperty } from '@nestjs/swagger';
import { GradingStatusEnum } from '../../submissions/enums/gradingStatus.enum';

/** A student's work on one step. */
class LiveStudentStepDto {
  @ApiProperty() studentId!: number;

  @ApiProperty() studentName!: string;

  @ApiProperty() studentEmail!: string;

  @ApiProperty() stepId!: number;

  @ApiProperty() stepOrder!: number;

  @ApiProperty({ type: String, nullable: true })
  stepTitle!: string | null;

  @ApiProperty() submissionId!: number;

  @ApiProperty({ enum: GradingStatusEnum, enumName: 'GradingStatusEnum' })
  status!: GradingStatusEnum;

  @ApiProperty({ type: String, format: 'date-time' })
  submittedAt!: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      "When it joined the grading queue. In the future while the step's grading delay holds it back.",
  })
  queuedAt!: string | null;
}

export class LiveSubmissionDto extends LiveStudentStepDto {
  @ApiProperty() stepPoints!: number;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  startedAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  finishedAt!: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Place in the grading queue, across every course: 1 is next',
  })
  queuePosition!: number | null;

  @ApiProperty({
    description: 'Whether it waits for the grader to pass the grader check',
  })
  isOnHold!: boolean;

  @ApiProperty({ type: Number, nullable: true })
  grade!: number | null;

  @ApiProperty({ type: String, nullable: true })
  errorReason!: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Its latest grading run',
  })
  runId!: number | null;
}

export class LiveCooldownDto extends LiveStudentStepDto {
  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'When the student can submit again',
  })
  endsAt!: string;
}

export class LiveGradingDto {
  @ApiProperty({ type: String, format: 'date-time' })
  serverTime!: string;

  @ApiProperty({
    type: [LiveSubmissionDto],
    description:
      "Students' submissions being autograded or waiting to be, and ones graded in the last few minutes",
  })
  submissions!: LiveSubmissionDto[];

  @ApiProperty({
    type: [LiveCooldownDto],
    description: 'Students who must wait before their next attempt',
  })
  cooldowns!: LiveCooldownDto[];
}
