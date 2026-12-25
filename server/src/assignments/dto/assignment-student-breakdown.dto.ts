import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { GradeOverrideDto } from '../../grade-overrides/dto/grade-override.dto';
import { DueDateOverrideDto } from '../../student-overrides/dto/student-override.dto';
import { CourseMembershipRole } from '../../courses/enums/course-membership-role.enum';

export class StudentSummaryDto {
  @ApiProperty({
    description: 'The unique identifier of the student',
    example: 2,
  })
  id!: number;

  @ApiProperty({
    description: 'The email address of the student',
    example: 'student@example.com',
  })
  email!: string;

  @ApiProperty({
    description: 'The first name of the student',
    example: 'Ada',
  })
  firstName!: string;

  @ApiProperty({
    description: 'The last name of the student',
    example: 'Lovelace',
  })
  lastName!: string;

  @ApiPropertyOptional({
    description: 'The role of the student in the course',
    enum: CourseMembershipRole,
    example: CourseMembershipRole.STUDENT,
  })
  role?: CourseMembershipRole;
}

export class AssignmentStudentBreakdownDto {
  @ApiProperty({ description: 'Student details', type: StudentSummaryDto })
  student!: StudentSummaryDto;

  @ApiProperty({
    description: 'Number of steps completed by the student',
    example: 2,
  })
  completedSteps!: number;

  @ApiProperty({
    description: 'Total number of steps in the assignment',
    example: 5,
  })
  totalSteps!: number;

  @ApiProperty({ description: 'Completion percentage (0 - 100)', example: 40 })
  progressPercent!: number;

  @ApiProperty({
    description: 'Whether all steps in the assignment are completed',
    example: false,
  })
  isComplete!: boolean;

  @ApiProperty({
    description: 'Whether the student has completed or attempted any step',
    example: true,
  })
  isStarted!: boolean;

  @ApiPropertyOptional({
    description: 'The order number of the step the student is currently on',
    type: Number,
    example: 3,
    nullable: true,
  })
  currentStepOrder?: number | null;

  @ApiPropertyOptional({
    description: 'The ID of the step the student is currently on',
    type: Number,
    example: 12,
    nullable: true,
  })
  currentStepId?: number | null;

  @ApiProperty({
    description: 'Whether the student has a step awaiting manual checkoff',
    example: true,
  })
  hasStepAwaitingCheckoff!: boolean;

  @ApiPropertyOptional({
    description: 'The ID of the step awaiting checkoff, if any',
    example: 12,
    nullable: true,
  })
  awaitingCheckoffStepId?: number | null;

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
}
