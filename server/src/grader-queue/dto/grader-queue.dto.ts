import { ApiProperty } from '@nestjs/swagger';
import { PageInfoDto } from '../../common/dto/page.dto';
import { GradingTypeEnum } from '../../grading-type/enums/gradingType.enum';
import { StepResponseDto } from '../../steps/dto/step-response.dto';
import { SubmissionResponseDto } from '../../submissions/dto/submission-response.dto';
import { GradingStatusEnum } from '../../submissions/enums/gradingStatus.enum';

/** The latest attempt of a queue row, without what the student handed in. */
export class GraderQueueLatestDto {
  @ApiProperty({ description: 'The submission id' })
  id!: number;

  @ApiProperty({ type: Number, nullable: true })
  grade!: number | null;

  @ApiProperty({ enum: GradingStatusEnum, enumName: 'GradingStatusEnum' })
  status!: GradingStatusEnum;

  @ApiProperty({ type: String, nullable: true })
  gradingError!: string | null;

  @ApiProperty() createdAt!: string;

  @ApiProperty({ type: String, nullable: true })
  gradingQueuedAt!: string | null;

  @ApiProperty({ type: String, nullable: true })
  gradingStartedAt!: string | null;

  @ApiProperty({ type: String, nullable: true })
  gradingFinishedAt!: string | null;
}

/** One student's work on one step. */
export class GraderQueueItemDto {
  @ApiProperty({ description: 'Identifies the row: the student and step' })
  solutionId!: number;

  @ApiProperty() stepId!: number;
  @ApiProperty() stepOrder!: number;
  @ApiProperty({ type: String, nullable: true }) stepTitle!: string | null;
  @ApiProperty() stepPoints!: number;

  @ApiProperty({ enum: GradingTypeEnum, enumName: 'GradingTypeEnum' })
  gradingType!: GradingTypeEnum;

  @ApiProperty() assignmentId!: number;
  @ApiProperty() assignmentTitle!: string;
  @ApiProperty() courseId!: number;
  @ApiProperty() courseTitle!: string;
  @ApiProperty() studentId!: number;
  @ApiProperty() studentName!: string;
  @ApiProperty() studentEmail!: string;

  @ApiProperty({
    description: "Made by the course's teacher or a TA, trying the step out",
  })
  isStaffSubmission!: boolean;

  @ApiProperty() attemptCount!: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: "The grade the teacher set in place of the attempts' own",
  })
  gradeOverride!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Extra attempts granted to this student on top of the step limit',
  })
  extraAttempts!: number | null;

  @ApiProperty({ type: GraderQueueLatestDto })
  latest!: GraderQueueLatestDto;
}

export class GraderQueueTotalsDto {
  @ApiProperty() needsGrading!: number;
  @ApiProperty() graded!: number;
}

/** One student of a course, with how much of their work is graded. */
export class GraderQueueStudentDto {
  @ApiProperty() courseId!: number;
  @ApiProperty() courseTitle!: string;
  @ApiProperty() studentId!: number;
  @ApiProperty() studentName!: string;
  @ApiProperty() studentEmail!: string;

  @ApiProperty({ description: 'Steps whose latest attempt has no grade' })
  needsGrading!: number;

  @ApiProperty({ description: 'Steps whose latest attempt has a grade' })
  graded!: number;

  @ApiProperty({
    description: 'Published steps, and any others the student has work on',
  })
  steps!: number;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'When the oldest work without a grade was handed in',
  })
  oldestWaitingAt!: string | null;
}

export class GraderQueueStudentsResponseDto extends PageInfoDto {
  @ApiProperty({
    type: [GraderQueueStudentDto],
    description:
      'By course, the ones with work to grade first, then by last name',
  })
  items!: GraderQueueStudentDto[];
}

export class GraderQueueStudentStepDto {
  @ApiProperty() stepId!: number;
  @ApiProperty() stepOrder!: number;
  @ApiProperty({ type: String, nullable: true }) stepTitle!: string | null;
  @ApiProperty() stepPoints!: number;

  @ApiProperty({
    type: GraderQueueItemDto,
    nullable: true,
    description: 'Null when the student has handed in nothing for the step',
  })
  item!: GraderQueueItemDto | null;
}

export class GraderQueueStudentAssignmentDto {
  @ApiProperty() assignmentId!: number;
  @ApiProperty() assignmentTitle!: string;

  @ApiProperty({ type: [GraderQueueStudentStepDto] })
  steps!: GraderQueueStudentStepDto[];
}

/** One person's work across a course, without what they handed in. */
export class GraderQueueStudentWorkDto {
  @ApiProperty() courseId!: number;
  @ApiProperty() courseTitle!: string;
  @ApiProperty() studentId!: number;
  @ApiProperty() studentName!: string;
  @ApiProperty() studentEmail!: string;

  @ApiProperty({ description: "The course's teacher or a TA" })
  isStaff!: boolean;

  @ApiProperty({ description: "Only the course's teacher can" })
  canOverrideGrade!: boolean;

  @ApiProperty({
    type: [GraderQueueStudentAssignmentDto],
    description:
      'By due date. Unpublished assignments and steps are left out unless there is work on them',
  })
  assignments!: GraderQueueStudentAssignmentDto[];
}

/** Everything the grader shows for one step of a student's work. */
export class GraderQueueDetailDto {
  @ApiProperty({ type: GraderQueueItemDto })
  item!: GraderQueueItemDto;

  @ApiProperty({ description: "Only the course's teacher can" })
  canOverrideGrade!: boolean;

  @ApiProperty({ type: StepResponseDto })
  step!: unknown;

  @ApiProperty({
    type: [SubmissionResponseDto],
    description: "The student's attempts on the step, newest first",
  })
  attempts!: unknown[];
}

export class GraderQueueStepCountDto {
  @ApiProperty() courseId!: number;
  @ApiProperty() assignmentId!: number;
  @ApiProperty() stepId!: number;

  @ApiProperty({ description: 'Students whose latest attempt has no grade' })
  needsGrading!: number;

  @ApiProperty({
    description: 'Students (not staff trying it out) with an attempt',
  })
  studentsSubmitted!: number;

  @ApiProperty({ description: 'Latest attempts being autograded right now' })
  autograding!: number;
}

export class GraderQueueCountsDto {
  @ApiProperty({
    type: [GraderQueueStepCountDto],
    description: 'One row per step that has any work',
  })
  steps!: GraderQueueStepCountDto[];

  @ApiProperty({ description: 'Sum over the steps' })
  needsGrading!: number;
}

export class GraderQueueResponseDto {
  @ApiProperty({ type: [GraderQueueItemDto] })
  items!: GraderQueueItemDto[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Pass as cursor for the next page; null on the last page',
  })
  nextCursor!: string | null;

  @ApiProperty({
    type: GraderQueueTotalsDto,
    description: 'Rows matching every filter but the state, for the tabs',
  })
  totals!: GraderQueueTotalsDto;
}
