import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsValidDate,
  toStrictDate,
} from '../../common/validation/validationDecorators';
import { CourseMembershipRole } from '../../courses/enums/course-membership-role.enum';
import {
  GradingRunGroupDto,
  GradingRunStatusCountsDto,
} from '../../grading-runs/dto/grading-run.dto';
import { Role } from '../../users/enums/role.enum';

export class TeacherDashboardQueryDto {
  @ApiProperty({
    description:
      "When today started in the teacher's time zone. Assignments due before it aren't upcoming.",
    type: String,
    format: 'date-time',
  })
  @Transform(toStrictDate)
  @IsValidDate()
  today!: Date;
}

export class DashboardCourseDto {
  @ApiProperty() courseId!: number;
  @ApiProperty() studentCount!: number;
}

export class DashboardAssignmentDto {
  @ApiProperty() id!: number;
  @ApiProperty() title!: string;
  @ApiProperty() courseId!: number;
  @ApiProperty() courseTitle!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  dueDate!: string | null;
}

export class AssignmentCompletionDto {
  @ApiProperty() assignmentId!: number;
  @ApiProperty({ description: 'Students who finished every step' })
  completedCount!: number;
}

export class DashboardGraderConfigDto {
  @ApiProperty() id!: number;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty() usageCount!: number;
}

/** Everything the teacher dashboard shows that isn't in the course list. */
export class TeacherDashboardDto {
  @ApiProperty({ type: [DashboardCourseDto] })
  courses!: DashboardCourseDto[];

  @ApiProperty({
    type: [DashboardAssignmentDto],
    description: 'Published assignments, earliest due first and undated last',
  })
  assignments!: DashboardAssignmentDto[];

  @ApiProperty({
    type: [AssignmentCompletionDto],
    description: 'For the next few upcoming assignments only',
  })
  completion!: AssignmentCompletionDto[];

  @ApiProperty({ description: 'Submissions to grade in published assignments' })
  needsGrading!: number;

  @ApiProperty({
    type: [GradingRunGroupDto],
    description: 'The assignments with the newest grading runs',
  })
  runGroups!: GradingRunGroupDto[];

  @ApiProperty({
    type: GradingRunStatusCountsDto,
    description: 'Grading runs of the last 7 days',
  })
  runCounts!: GradingRunStatusCountsDto;

  @ApiProperty({
    type: [DashboardGraderConfigDto],
    description: 'The most used grader configs',
  })
  graderConfigs!: DashboardGraderConfigDto[];

  @ApiProperty() graderConfigCount!: number;
}

export class PersonEnrollmentDto {
  @ApiProperty() membershipId!: number;
  @ApiProperty() courseId!: number;
  @ApiProperty({ enum: CourseMembershipRole })
  role!: CourseMembershipRole;
  @ApiProperty({ type: String, format: 'date-time' }) joinedAt!: string;
}

export class TeacherPersonDto {
  @ApiProperty() userId!: number;
  @ApiProperty() email!: string;
  @ApiProperty() firstName!: string;
  @ApiProperty() lastName!: string;
  @ApiProperty({ enum: Role, enumName: 'Role', isArray: true }) roles!: Role[];
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When their account was created',
  })
  createdAt!: string | null;
  @ApiProperty({ type: [PersonEnrollmentDto] })
  enrollments!: PersonEnrollmentDto[];
}

export class CourseInviteCountDto {
  @ApiProperty() courseId!: number;
  @ApiProperty() count!: number;
}

export class TeacherPeopleDto {
  @ApiProperty({
    type: [TeacherPersonDto],
    description: "Everyone in the teacher's courses, once each",
  })
  people!: TeacherPersonDto[];

  @ApiProperty({
    type: [CourseInviteCountDto],
    description: 'Pending invites, for courses that have any',
  })
  invites!: CourseInviteCountDto[];
}
