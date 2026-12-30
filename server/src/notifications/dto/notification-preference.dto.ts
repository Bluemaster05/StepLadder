import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsObject,
  ValidateNested,
} from 'class-validator';
import { IsOptionalNotNull } from '../../common/validation/validationDecorators';
import { NotificationType } from '../notificationTypes';

export class NotificationPreferenceDto {
  @ApiProperty({ enum: NotificationType, enumName: 'NotificationType' })
  type!: NotificationType;

  @ApiProperty({ example: 'Due date reminders' })
  label!: string;

  @ApiProperty({
    example: 'Reminder sent 24 hours before an unfinished assignment is due.',
  })
  description!: string;

  @ApiProperty({ description: 'Whether the user gets it in the app' })
  inAppEnabled!: boolean;

  @ApiProperty({
    type: Boolean,
    nullable: true,
    description:
      'Whether the user gets it by email. Null when it is never emailed',
  })
  emailEnabled!: boolean | null;
}

export class NotificationSettingsDto {
  @ApiProperty({
    description:
      'The notifications that apply to the user (their roles and courses), in display order',
    type: [NotificationPreferenceDto],
  })
  preferences!: NotificationPreferenceDto[];

  @ApiProperty({
    description:
      'Whether the email is verified. Notification emails are only sent once it is.',
  })
  emailVerified!: boolean;
}

export class NotificationPreferenceUpdateDto {
  @ApiProperty({ enum: NotificationType, enumName: 'NotificationType' })
  @IsEnum(NotificationType)
  type!: NotificationType;

  @ApiPropertyOptional({ description: 'Left out keeps the setting' })
  @IsBoolean()
  @IsOptionalNotNull()
  inAppEnabled?: boolean;

  @ApiPropertyOptional({ description: 'Left out keeps the setting' })
  @IsBoolean()
  @IsOptionalNotNull()
  emailEnabled?: boolean;
}

export class UpdateNotificationPreferencesDto {
  @ApiProperty({
    description:
      'The notifications to change; ones left out keep their setting',
    type: [NotificationPreferenceUpdateDto],
  })
  @IsArray()
  @ArrayMaxSize(20)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => NotificationPreferenceUpdateDto)
  preferences!: NotificationPreferenceUpdateDto[];
}
