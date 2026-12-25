import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString } from 'class-validator';
import { MaxLength } from '../../common/validation/validationDecorators';

export class LoginDto {
  @ApiProperty({
    description: 'The email address of the user',
    example: 'user@example.com',
  })
  @MaxLength(255)
  @IsEmail()
  @IsString()
  email!: string;

  @ApiProperty({
    description: 'The password of the user',
    example: 'password123',
  })
  @MaxLength(128)
  @IsString()
  password!: string;
}
