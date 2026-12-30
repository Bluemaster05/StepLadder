import { ApiProperty } from '@nestjs/swagger';
import { IsNewPassword } from '../../common/validation/newPassword';

export class UpdateUserPasswordDto {
  // Named `password` so the request log redacts it
  @ApiProperty({
    description: 'The new password for the user (8 to 128 characters)',
    example: 'password123',
  })
  @IsNewPassword()
  password!: string;
}
