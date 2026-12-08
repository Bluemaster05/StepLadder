import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Semester } from '../enums/semester.enum';
import { CourseRole } from '../enums/course-role.enum';

export class CourseResponseDto {
  @ApiProperty({
    description: 'The unique identifier for the course',
    example: 1,
  })
  id!: number;

  @ApiProperty({
    description: 'The title of the course',
    example: 'Web Services',
  })
  title!: string;

  @ApiPropertyOptional({
    description: 'The sequence number of the course',
    example: 465,
  })
  sequence_number?: number;

  @ApiPropertyOptional({
    description: 'The semester in which the course is offered',
    enum: Semester,
  })
  semester?: Semester;

  @ApiPropertyOptional({
    description: 'The year in which the course is offered',
    example: 2023,
  })
  year?: number;
  @ApiProperty({
    description: 'The date and time when the course was created',
    example: '2023-01-01T00:00:00.000Z',
  })
  createdAt!: Date;

  @ApiProperty({
    description: 'The date and time when the course was last updated',
    example: '2023-01-01T00:00:00.000Z',
  })
  updatedAt!: Date;

  @ApiPropertyOptional({
    description:
      'When the course was archived; null while the course is active',
    example: null,
    type: Date,
    nullable: true,
  })
  archivedAt?: Date | null;

  @ApiProperty({
    description: 'The ID of the teacher who owns the course',
    example: 1,
  })
  teacher_id!: number;

  @ApiPropertyOptional({
    description: "The current user's role in the course",
    enum: CourseRole,
    example: CourseRole.STUDENT,
  })
  role?: CourseRole;
}
