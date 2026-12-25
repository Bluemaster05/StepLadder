import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { GradeOverrideDto } from '../../grade-overrides/dto/grade-override.dto';
import { Transform } from 'class-transformer';
import {
  IsOptionalNotNull,
  IsPositiveId,
  toStrictNumber,
} from '../../common/validation/validationDecorators';
import { DueDateOverrideDto } from '../../student-overrides/dto/student-override.dto';
import { GradedByUserSummaryDto } from '../../submissions/dto/submission-response.dto';
import { StudentSummaryDto } from './assignment-student-breakdown.dto';

export class CourseIdQueryDto {
  @ApiProperty({ description: 'The course', example: 1 })
  @Transform(toStrictNumber)
  @IsPositiveId()
  courseId!: number;
}

export class MyProgressQueryDto {
  @ApiPropertyOptional({
    description: "Only this course's assignments",
    example: 1,
  })
  @Transform(toStrictNumber)
  @IsPositiveId()
  @IsOptionalNotNull()
  courseId?: number;
}

/** How far a student is through one assignment, without its steps. */
export class AssignmentProgressDto {
  @ApiProperty() assignmentId!: number;
  @ApiProperty() assignmentTitle!: string;
  @ApiProperty() completedSteps!: number;
  @ApiProperty() totalSteps!: number;
  @ApiProperty({ description: 'Completion percentage (0 - 100)' })
  progressPercent!: number;
  @ApiProperty({ description: 'Every step is done (true with no steps)' })
  isComplete!: boolean;
  @ApiProperty({ description: 'A step is done or has an attempt' })
  isStarted!: boolean;
  @ApiProperty() pointsEarned!: number;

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

  @ApiProperty() totalPoints!: number;
}

export class LatestFeedbackDto {
  @ApiProperty() assignmentId!: number;
  @ApiProperty() feedbackHtml!: string;
  @ApiProperty() date!: string;
  @ApiProperty({
    type: GradedByUserSummaryDto,
    nullable: true,
    description: 'Null when it came from the autograder',
  })
  gradedBy!: GradedByUserSummaryDto | null;
}

/** The signed-in student's progress on every assignment they can see. */
export class MyProgressDto {
  @ApiProperty({ type: [AssignmentProgressDto] })
  items!: AssignmentProgressDto[];

  @ApiProperty({ type: LatestFeedbackDto, nullable: true })
  latestFeedback!: LatestFeedbackDto | null;
}

/** One student's progress on every assignment of a course, for its staff. */
export class StudentCourseProgressDto {
  @ApiProperty({ type: StudentSummaryDto })
  student!: StudentSummaryDto;

  @ApiProperty({ type: [AssignmentProgressDto] })
  items!: AssignmentProgressDto[];
}
