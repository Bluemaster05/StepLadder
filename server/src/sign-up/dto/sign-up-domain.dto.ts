import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';
import { MaxLength } from '../../common/validation/validationDecorators';

export class AddSignUpDomainDto {
  @ApiProperty({
    description: 'The part of an email after the "@"',
    example: 'example.edu',
  })
  @MaxLength(255)
  @IsString()
  domain!: string;
}

export class SignUpDomainDto {
  @ApiProperty() id!: number;
  @ApiProperty({ example: 'example.edu' }) domain!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: Date;
}

export class SignUpSettingsDto {
  @ApiProperty({
    description:
      'Whether this server holds sign-ups to the list and requires a verified email (in production)',
  })
  enforced!: boolean;

  @ApiProperty({
    description:
      'Whether a mail server is set. Without one, nobody gets the link to verify their email',
  })
  mailConfigured!: boolean;

  @ApiProperty({
    type: [SignUpDomainDto],
    description: 'In alphabetical order',
  })
  domains!: SignUpDomainDto[];
}
