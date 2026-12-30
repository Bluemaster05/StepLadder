import { ApiProperty } from '@nestjs/swagger';
import { GradingStatusEnum } from '../enums/gradingStatus.enum';

export class GradingStatusResponseDto {
  @ApiProperty({ description: 'The ID of the submission', example: 1 })
  submissionId!: number;

  @ApiProperty({
    description: 'Where the submission is in the grading process',
    enum: GradingStatusEnum,
    enumName: 'GradingStatusEnum',
    example: GradingStatusEnum.RUNNING,
  })
  status!: GradingStatusEnum;

  @ApiProperty({
    description:
      'True when the status is GRADED or ERROR. It will only change again if a teacher or TA acts, so clients can stop polling.',
    example: false,
  })
  isFinal!: boolean;

  @ApiProperty({
    description: 'The grade, once status is GRADED',
    example: 85,
    nullable: true,
    type: Number,
  })
  grade!: number | null;

  @ApiProperty({
    description: 'Why grading failed. Only set when status is ERROR.',
    example: 'Grader exited with code 1',
    nullable: true,
    type: String,
  })
  errorReason!: string | null;

  @ApiProperty({
    description: 'When the student submitted',
    example: '2026-09-29T12:00:00.000Z',
  })
  submittedAt!: Date;

  @ApiProperty({
    description:
      'Whether it waits for the grader to pass the grader check. It uses no attempt until it is graded.',
  })
  isOnHold!: boolean;

  @ApiProperty({
    description:
      'When the current autograde job was queued. Differs from submittedAt after a re-run, and is in the future while the step delays grading. Null for manually graded steps.',
    example: '2026-09-29T12:00:00.000Z',
    nullable: true,
    type: Date,
  })
  queuedAt!: Date | null;

  @ApiProperty({
    description: 'When a worker started running the grader',
    example: '2026-09-29T12:00:05.000Z',
    nullable: true,
    type: Date,
  })
  startedAt!: Date | null;

  @ApiProperty({
    description: 'When the submission reached GRADED or ERROR',
    example: '2026-09-29T12:00:42.000Z',
    nullable: true,
    type: Date,
  })
  finishedAt!: Date | null;

  @ApiProperty({
    description:
      'Server clock when this response was built. Use it with the durations below to keep a live timer without trusting the client clock.',
    example: '2026-09-29T12:00:30.000Z',
  })
  serverTime!: Date;

  @ApiProperty({
    description: 'Milliseconds from submittedAt to serverTime',
    example: 30000,
  })
  sinceSubmissionMs!: number;

  @ApiProperty({
    description:
      'Milliseconds spent waiting in the queue. Still counting while QUEUED. Null when the submission was never queued.',
    example: 5000,
    nullable: true,
    type: Number,
  })
  queueWaitMs!: number | null;

  @ApiProperty({
    description:
      'Place in the grading queue, across every course: 1 is next. Null unless status is QUEUED and queuedAt has passed.',
    example: 3,
    type: Number,
    nullable: true,
  })
  queuePosition!: number | null;

  @ApiProperty({
    description:
      'Milliseconds the grader has been running. Still counting while RUNNING. Null until grading starts.',
    example: 25000,
    nullable: true,
    type: Number,
  })
  gradingDurationMs!: number | null;
}
