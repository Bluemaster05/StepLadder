import { ApiProperty } from '@nestjs/swagger';
import { CourseResponseDto } from '../../courses/dto/course-response.dto';
import { UserResponseDto } from '../../users/dto/user-response.dto';

export class AppShellDto {
  @ApiProperty({ type: UserResponseDto }) user!: UserResponseDto;

  @ApiProperty({
    type: [CourseResponseDto],
    description: 'Current courses, most recently opened first',
  })
  courses!: CourseResponseDto[];

  @ApiProperty() archivedCourseCount!: number;

  @ApiProperty({ description: 'Whether this server collects feedback' })
  feedbackEnabled!: boolean;
}
