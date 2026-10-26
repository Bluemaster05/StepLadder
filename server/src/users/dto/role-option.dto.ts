import { ApiProperty } from '@nestjs/swagger';
import { Role } from '../enums/role.enum';

/** One role set a user could be given, and whether it can be given right now */
export class RoleOptionDto {
  @ApiProperty({
    description: 'The roles, in the order they are stored',
    enum: Role,
    enumName: 'Role',
    isArray: true,
    example: [Role.TEACHER, Role.PLATFORM_ADMIN],
  })
  roles!: Role[];
  @ApiProperty({
    description: 'Whether these are the roles the user has now',
    example: false,
  })
  current!: boolean;
  @ApiProperty({
    description:
      'Why changing to these roles would be refused right now (the 409 message), or null when it would be allowed',
    type: String,
    nullable: true,
    example:
      'Remove this user from their courses before changing whether they are a student',
  })
  conflict!: string | null;
}
