import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsObject,
  ValidateNested,
} from 'class-validator';
import { NotificationType } from '../notificationTypes';

export class NotificationPreferenceDto {
  @ApiProperty({ enum: NotificationType, enumName: 'NotificationType' })
  type!: NotificationType;

  @ApiProperty({ example: 'Due date reminders' })
  label!: string;

  @ApiProperty({
    example:
      "An email the day before an assignment is due, if you haven't finished it.",
  })
  description!: string;

  @ApiProperty({ description: 'Whether the user gets this email' })
  enabled!: boolean;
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

  @ApiProperty()
  @IsBoolean()
  enabled!: boolean;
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
