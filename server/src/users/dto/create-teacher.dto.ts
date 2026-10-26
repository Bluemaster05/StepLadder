import {
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { UserNameDto } from './user-name.dto';

export class CreateTeacherDto extends UserNameDto {
  @ApiProperty({
    description: 'The email address of the new teacher',
    example: 'teacher@example.com',
  })
  @MaxLength(255)
  @IsEmail()
  email!: string;

  @ApiProperty({
    description: 'The password of the new teacher (6 to 128 characters)',
    example: 'password123',
  })
  @MaxLength(128)
  @MinLength(6)
  @IsString()
  password!: string;

  @ApiProperty({
    description: 'Also make the new teacher a platform admin',
    required: false,
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  platformAdmin?: boolean;
}
