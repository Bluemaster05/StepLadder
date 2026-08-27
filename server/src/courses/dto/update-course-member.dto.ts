import { ApiProperty } from '@nestjs/swagger';
import { CourseMembershipRole } from '../enums/course-membership-role.enum';
import { IsEnum } from 'class-validator';

export class UpdateCourseMemberDto {
    @ApiProperty({ 
        description: 'The role of the user in the course',
        enum: CourseMembershipRole
    })
    @IsEnum(CourseMembershipRole)
    role!: CourseMembershipRole;
}
