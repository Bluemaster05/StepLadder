import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateTeacherDto {
  @ApiProperty({
    description: 'The email address of the new teacher',
    example: 'teacher@example.com',
  })
  @MaxLength(255)
  @IsEmail()
  email!: string;

  @ApiProperty({
    description: 'The password of the new teacher (minimum 6 characters)',
    example: 'password123',
  })
  @MinLength(6)
  @IsString()
  password!: string;
}
