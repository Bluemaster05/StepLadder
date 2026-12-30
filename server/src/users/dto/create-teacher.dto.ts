import { IsBoolean, IsEmail } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import {
  IsOptionalNotNull,
  MaxLength,
} from '../../common/validation/validationDecorators';
import { UserNameDto } from './user-name.dto';
import { IsNewPassword } from '../../common/validation/newPassword';

export class CreateTeacherDto extends UserNameDto {
  @ApiProperty({
    description: 'The email address of the new teacher',
    example: 'teacher@example.com',
  })
  @MaxLength(255)
  @IsEmail()
  email!: string;

  @ApiProperty({
    description:
      'The password of the new teacher (8 to 128 characters). Leave it out to email them a link to choose their own instead.',
    example: 'password123',
    required: false,
  })
  @IsOptionalNotNull()
  @IsNewPassword()
  password?: string;

  @ApiProperty({
    description: 'Also make the new teacher a platform admin',
    required: false,
    default: false,
  })
  @IsOptionalNotNull()
  @IsBoolean()
  platformAdmin?: boolean;
}
