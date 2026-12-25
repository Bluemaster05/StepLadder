import { ApiProperty } from '@nestjs/swagger';
import { IsEmail } from 'class-validator';
import { MaxLength } from '../../common/validation/validationDecorators';

export class UpdateUserEmailDto {
  @ApiProperty({
    description: 'The new email address for the user',
    example: 'user@example.com',
  })
  @MaxLength(255)
  @IsEmail()
  email!: string;
}
