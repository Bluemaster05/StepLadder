import { IsEmail } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { UserNameDto } from '../../users/dto/user-name.dto';
import { MaxLength } from '../../common/validation/validationDecorators';
import { IsNewPassword } from '../../common/validation/newPassword';

export class RegisterDto extends UserNameDto {
  @ApiProperty({
    description: 'The email address of the user',
    example: 'user@example.com',
  })
  @MaxLength(255)
  @IsEmail()
  email!: string;

  @ApiProperty({
    description: 'The password of the user',
    example: 'password123',
  })
  @IsNewPassword()
  password!: string;
}
