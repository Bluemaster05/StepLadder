import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MinLength } from 'class-validator';
import { MaxLength } from '../../common/validation/validationDecorators';

/** The token from a link in an email */
export class EmailTokenDto {
  @ApiProperty({
    description: 'The token from the link in the email',
    example: 'q7Kx...',
  })
  @MaxLength(200)
  @IsString()
  token!: string;
}

export class ForgotPasswordDto {
  @ApiProperty({
    description: 'The email of the account to send a reset link to',
    example: 'user@example.com',
  })
  @MaxLength(255)
  @IsEmail()
  email!: string;
}

export class ResetPasswordDto extends EmailTokenDto {
  // Named `password` so the request log redacts it
  @ApiProperty({
    description: 'The new password (6 to 128 characters)',
    example: 'password123',
  })
  @MaxLength(128)
  @MinLength(6)
  @IsString()
  password!: string;
}

export class ChangeEmailDto {
  @ApiProperty({
    description: 'The new email. It changes once this address confirms.',
    example: 'new@example.com',
  })
  @MaxLength(255)
  @IsEmail()
  newEmail!: string;

  @ApiProperty({
    description:
      "The user's current password, so a borrowed session can't take the account",
    example: 'password123',
  })
  @MaxLength(128)
  @IsString()
  password!: string;
}

export class ChangePasswordDto {
  @ApiProperty({
    description:
      "The user's current password, so a borrowed session can't take the account",
    example: 'password123',
  })
  @MaxLength(128)
  @IsString()
  currentPassword!: string;

  // Named `password` so the request log redacts it
  @ApiProperty({
    description: 'The new password (6 to 128 characters)',
    example: 'password456',
  })
  @MaxLength(128)
  @MinLength(6)
  @IsString()
  password!: string;
}

export class MessageResponseDto {
  @ApiProperty({
    description: 'What happened, to show the user',
    example: 'Check your email for a link.',
  })
  message!: string;
}
