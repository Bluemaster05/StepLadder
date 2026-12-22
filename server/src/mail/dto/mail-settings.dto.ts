import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class MailSettingsDto {
  @ApiProperty({
    description: 'The SMTP server. Empty: emails are only written to the log',
    example: 'smtp.resend.com',
  })
  host!: string;

  @ApiProperty({ example: 587 })
  port!: number;

  @ApiProperty({
    description:
      'TLS from the start (usually port 465). Otherwise STARTTLS is used when offered',
  })
  secure!: boolean;

  @ApiProperty({ description: 'SMTP login, empty for none', example: 'resend' })
  username!: string;

  @ApiProperty({
    description: 'Whether a password is saved. It is never sent back',
  })
  passwordSet!: boolean;

  @ApiProperty({
    description:
      "A password is saved but can't be read, because JWT_SECRET changed since. Enter it again",
  })
  passwordUnreadable!: boolean;

  @ApiProperty({ example: 'StepLadder <noreply@labs.example.edu>' })
  fromAddress!: string;

  @ApiProperty({
    description: "IANA time zone for times in emails. Empty: the server's",
    example: 'America/New_York',
  })
  timeZone!: string;

  @ApiProperty({
    description: 'The time zone used when timeZone is empty',
    example: 'UTC',
  })
  serverTimeZone!: string;

  @ApiProperty({
    description:
      'The site links in emails point to (PUBLIC_APP_URL on the server)',
    example: 'https://labs.example.edu',
  })
  appUrl!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;
}

export class UpdateMailSettingsDto {
  @ApiProperty({ description: 'Empty to stop sending email' })
  @MaxLength(255)
  @IsString()
  host!: string;

  @ApiProperty({ example: 587 })
  @Max(65535)
  @Min(1)
  @IsInt()
  port!: number;

  @ApiProperty()
  @IsBoolean()
  secure!: boolean;

  @ApiProperty({ description: 'Empty for none' })
  @MaxLength(255)
  @IsString()
  username!: string;

  // Named `password` so the request log redacts it
  @ApiProperty({
    description: 'Left out keeps the saved password; empty removes it',
    required: false,
  })
  @IsOptional()
  @MaxLength(1000)
  @IsString()
  password?: string;

  @ApiProperty({ example: 'StepLadder <noreply@labs.example.edu>' })
  @MaxLength(255)
  @IsString()
  fromAddress!: string;

  @ApiProperty({ description: "Empty for the server's time zone" })
  @MaxLength(64)
  @IsString()
  timeZone!: string;
}

export class SendTestEmailDto {
  @ApiProperty({ example: 'you@example.edu' })
  @MaxLength(255)
  @IsEmail()
  to!: string;
}

export class SendTestEmailResponseDto {
  @ApiProperty({ example: 'Sent to you@example.edu. Check that inbox.' })
  message!: string;
}

export class EmailTemplatePreviewDto {
  @ApiProperty({ example: 'verify-email' })
  template!: string;

  @ApiProperty({ example: 'Verify email' })
  name!: string;

  @ApiProperty({ enum: ['Account', 'Notifications', 'Admin'] })
  group!: 'Account' | 'Notifications' | 'Admin';

  @ApiProperty({ description: 'Who gets it' })
  sentTo!: string;

  @ApiProperty({ description: 'What makes the app send it' })
  sentWhen!: string;

  @ApiProperty({ description: 'Whether people can turn it off in Settings' })
  canTurnOff!: boolean;

  @ApiProperty({ description: 'Subject line, with sample data' })
  subject!: string;

  @ApiProperty({ description: 'The email as HTML, with sample data' })
  html!: string;

  @ApiProperty({ description: 'The plain-text version, with sample data' })
  text!: string;
}
