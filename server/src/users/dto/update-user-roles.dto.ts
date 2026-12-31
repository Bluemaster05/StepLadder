import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, IsArray, IsEnum } from 'class-validator';
import { Role } from '../enums/role.enum';

export class UpdateUserRolesDto {
  @ApiProperty({
    description:
      'The account roles. Allowed sets: STUDENT, TEACHER or PLATFORM_ADMIN alone, TEACHER with PLATFORM_ADMIN, or STUDENT or TEACHER with PLATFORM_VIEWER.',
    enum: Role,
    enumName: 'Role',
    isArray: true,
    example: [Role.TEACHER, Role.PLATFORM_ADMIN],
  })
  @IsArray()
  @ArrayNotEmpty()
  @IsEnum(Role, { each: true })
  roles!: Role[];
}
