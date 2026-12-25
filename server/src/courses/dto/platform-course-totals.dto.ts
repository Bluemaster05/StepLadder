import { ApiProperty } from '@nestjs/swagger';

/** Counts across every course on the platform, archived ones included. */
export class PlatformCourseTotalsDto {
  @ApiProperty({ description: 'Courses that are not archived' })
  activeCourses!: number;

  @ApiProperty() archivedCourses!: number;

  @ApiProperty({ description: 'Assignments students can see' })
  visibleAssignments!: number;

  @ApiProperty({ description: 'Assignments hidden from students' })
  hiddenAssignments!: number;

  @ApiProperty({
    description: 'A student in two courses counts as two enrollments',
  })
  studentEnrollments!: number;

  @ApiProperty() teachingAssistantEnrollments!: number;
}
