import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';
import { MaxLength } from '../../common/validation/validationDecorators';

export class UpdateUserPasswordDto {
  // Named `password` so the request log redacts it
  @ApiProperty({
    description: 'The new password for the user (6 to 128 characters)',
    example: 'password123',
  })
  // Bounds the argon2 work an oversized body can cause
  @MaxLength(128)
  @MinLength(6)
  @IsString()
  password!: string;
}
