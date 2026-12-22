import { ApiProperty } from '@nestjs/swagger';
import { Role } from '../enums/role.enum';

export class UserResponseDto {
  @ApiProperty()
  ciProbe!: string;

  @ApiProperty({
    description: 'The unique identifier of the user',
    example: 1,
  })
  id!: number;
  @ApiProperty({
    description: 'The email address of the user',
    example: 'user@example.com',
  })
  email!: string;
  @ApiProperty({
    description: 'The first name of the user',
    example: 'Ada',
  })
  firstName!: string;
  @ApiProperty({
    description:
      'The last name of the user. Empty for accounts made before names were stored.',
    example: 'Lovelace',
  })
  lastName!: string;
  @ApiProperty({
    description:
      'The account roles. A teacher may also be a platform admin; otherwise there is one role.',
    enum: Role,
    enumName: 'Role',
    isArray: true,
  })
  roles!: Role[];
  @ApiProperty({
    description: 'The date and time when the user was created',
    example: '2023-01-01T00:00:00.000Z',
  })
  createdAt!: Date;
  @ApiProperty({
    description: 'The date and time when the user was last updated',
    example: '2023-01-01T00:00:00.000Z',
  })
  updatedAt!: Date;
}
