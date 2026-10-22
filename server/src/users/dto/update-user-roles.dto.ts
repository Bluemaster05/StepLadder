import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, IsArray, IsEnum } from 'class-validator';
import { Role } from '../enums/role.enum';

export class UpdateUserRolesDto {
  @ApiProperty({
    description:
      'The account roles. Allowed sets: STUDENT, TEACHER, PLATFORM_ADMIN, or TEACHER and PLATFORM_ADMIN together.',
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
