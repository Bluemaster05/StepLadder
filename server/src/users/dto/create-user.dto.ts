import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayNotEmpty,
  IsArray,
  IsEmail,
  IsEnum,
  IsString,
  MinLength,
} from 'class-validator';
import {
  IsOptionalNotNull,
  MaxLength,
} from '../../common/validation/validationDecorators';
import { Role } from '../enums/role.enum';
import { UserNameDto } from './user-name.dto';

export class CreateUserDto extends UserNameDto {
  @ApiProperty({
    description: 'The email address of the new user',
    example: 'user@example.com',
  })
  @MaxLength(255)
  @IsEmail()
  email!: string;

  @ApiProperty({
    description:
      'The password of the new user (6 to 128 characters). Leave it out to email them a link to choose their own instead.',
    example: 'password123',
    required: false,
  })
  @IsOptionalNotNull()
  @MaxLength(128)
  @MinLength(6)
  @IsString()
  password?: string;

  @ApiProperty({
    description:
      'The account roles. Allowed sets: STUDENT, TEACHER, PLATFORM_ADMIN, or TEACHER and PLATFORM_ADMIN together.',
    enum: Role,
    enumName: 'Role',
    isArray: true,
    example: [Role.TEACHER],
  })
  @IsArray()
  @ArrayNotEmpty()
  @IsEnum(Role, { each: true })
  roles!: Role[];
}
