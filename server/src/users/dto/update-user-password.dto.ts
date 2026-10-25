import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class UpdateUserPasswordDto {
  // Named `password` so the request log redacts it
  @ApiProperty({
    description: 'The new password for the user (minimum 6 characters)',
    example: 'password123',
  })
  @MinLength(6)
  @IsString()
  password!: string;
}
