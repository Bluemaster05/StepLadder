import { ApiProperty } from "@nestjs/swagger";
import { UserResponseDto } from "../../users/dto/user-response.dto";
import { CourseMembershipRole } from "../enums/course-membership-role.enum";

export class MembershipResponseDto {
    @ApiProperty({ 
        description: 'The unique identifier of the course membership',
        example: 1
    })
    id!: number
    @ApiProperty({ 
        description: 'The unique identifier of the course',
        example: 1
    })
    course!: number;
    @ApiProperty({ 
        description: 'The user associated with the course membership',
        type: UserResponseDto
    })
    user!: UserResponseDto;
    @ApiProperty({ 
        description: 'The role of the user in the course',
        enum: CourseMembershipRole
    })
    role!: CourseMembershipRole;
    @ApiProperty({ 
        description: 'The date and time when the course membership was created',
        example: '2023-01-01T00:00:00.000Z'
    })
    createdAt!: Date;
    @ApiProperty({ 
        description: 'The date and time when the course membership was last updated',
        example: '2023-01-01T00:00:00.000Z'
    })
    updatedAt!: Date;
}