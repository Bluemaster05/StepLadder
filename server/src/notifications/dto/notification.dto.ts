import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, Max, Min } from 'class-validator';
import {
  IsOptionalNotNull,
  IsPositiveId,
  toStrictBoolean,
  toStrictNumber,
} from '../../common/validation/validationDecorators';
import { NotificationType } from '../notificationTypes';

export class NotificationListQueryDto {
  @ApiPropertyOptional({
    description: 'nextBefore from the previous page, to get older ones',
  })
  @Transform(toStrictNumber)
  @IsPositiveId()
  @IsOptionalNotNull()
  before?: number;

  @ApiPropertyOptional({
    description: 'Leave out the ones already read',
    type: Boolean,
  })
  @Transform(toStrictBoolean)
  @IsBoolean()
  @IsOptionalNotNull()
  unreadOnly?: boolean;

  @ApiPropertyOptional({ description: 'Page size (1-50, default 20)' })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(1)
  @Max(50)
  @IsOptionalNotNull()
  limit?: number;
}

export class NotificationDto {
  @ApiProperty() id!: number;

  @ApiProperty({ enum: NotificationType, enumName: 'NotificationType' })
  type!: NotificationType;

  @ApiProperty({ example: 'New assignment: Lab 3' })
  title!: string;

  @ApiProperty({ type: String, nullable: true })
  body!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The course it is about',
  })
  courseTitle!: string | null;

  @ApiProperty({
    type: Date,
    nullable: true,
    description: 'A due date to show with it',
  })
  dueAt!: Date | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The page it opens, as a path in the client',
  })
  link!: string | null;

  @ApiProperty() isRead!: boolean;
  @ApiProperty() createdAt!: Date;
}

export class NotificationListDto {
  @ApiProperty({ type: [NotificationDto], description: 'Newest first' })
  items!: NotificationDto[];

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Pass as `before` for the next page. Null on the last one',
  })
  nextBefore!: number | null;
}

export class UnreadNotificationCountDto {
  @ApiProperty() count!: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'The id of the newest notification, read or not. It goes up when one arrives',
  })
  newestId!: number | null;
}
