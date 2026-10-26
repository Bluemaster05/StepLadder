import { ApiProperty } from '@nestjs/swagger';
import { CourseMembershipRole } from '../enums/course-membership-role.enum';

export class CourseInviteResponseDto {
  @ApiProperty({
    description: 'The unique identifier of the invite',
    example: 1,
  })
  id!: number;

  @ApiProperty({
    description: 'The invited email, lowercased',
    example: 'ada@example.com',
  })
  email!: string;

  @ApiProperty({
    description: 'The role the student gets when they join',
    enum: CourseMembershipRole,
  })
  role!: CourseMembershipRole;

  @ApiProperty({
    description: 'When the invite was created',
    example: '2023-01-01T00:00:00.000Z',
  })
  createdAt!: Date;
}
