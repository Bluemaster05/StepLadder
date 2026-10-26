import { ApiProperty } from '@nestjs/swagger';
import { CourseInviteStatus } from '../enums/course-invite-status.enum';

export class CourseInviteResultDto {
  @ApiProperty({
    description: 'The email as it was sent',
    example: 'Ada@Example.com',
  })
  email!: string;

  @ApiProperty({
    description: 'What happened to this email',
    enum: CourseInviteStatus,
    enumName: 'CourseInviteStatus',
  })
  status!: CourseInviteStatus;
}
