import { IsEnum } from 'class-validator';
import { CourseMembershipRole } from '../enums/course-membership-role.enum';
import { ApiProperty } from '@nestjs/swagger';
import { IsPositiveId } from '../../common/validation/validationDecorators';

export class CreateCourseMemberDto {
  @ApiProperty({
    description: 'The ID of the user to add to the course',
    example: 1,
  })
  @IsPositiveId()
  userId!: number;

  @ApiProperty({
    description: 'The role of the user in the course',
    enum: CourseMembershipRole,
  })
  @IsEnum(CourseMembershipRole)
  role!: CourseMembershipRole;
}
