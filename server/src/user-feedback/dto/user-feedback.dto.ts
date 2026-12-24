import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { FeedbackType } from '../enums/feedbackType.enum';

export const MAX_FEEDBACK_LENGTH = 5000;

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class UserFeedbackStatusDto {
  @ApiProperty({
    description:
      'Whether this server collects feedback (USER_FEEDBACK_ENABLED)',
  })
  enabled!: boolean;
}

export class CreateUserFeedbackDto {
  @ApiProperty({ enum: FeedbackType, enumName: 'FeedbackType' })
  @IsEnum(FeedbackType)
  type!: FeedbackType;

  @ApiProperty({
    description: 'Plain text',
    minLength: 1,
    maxLength: MAX_FEEDBACK_LENGTH,
    example: 'The due date shows the wrong day on the course page.',
  })
  @Transform(trim)
  @MaxLength(MAX_FEEDBACK_LENGTH)
  @IsNotEmpty()
  @IsString()
  message!: string;
}

export class UserFeedbackQueryDto {
  @ApiPropertyOptional({
    description: 'Only feedback of this type',
    enum: FeedbackType,
    enumName: 'FeedbackType',
  })
  @IsEnum(FeedbackType)
  @IsOptional()
  type?: FeedbackType;

  @ApiPropertyOptional({ description: 'Page number, from 1 (default 1)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number;

  @ApiPropertyOptional({ description: 'Items per page (1-100, default 25)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  pageSize?: number;
}

export class UserFeedbackAuthorDto {
  @ApiProperty() id!: number;
  @ApiProperty() email!: string;
  @ApiProperty() firstName!: string;
  @ApiProperty() lastName!: string;
}

export class UserFeedbackDto {
  @ApiProperty() id!: number;

  @ApiProperty({ enum: FeedbackType, enumName: 'FeedbackType' })
  type!: FeedbackType;

  @ApiProperty({ description: 'Plain text' })
  message!: string;

  @ApiProperty({
    description: 'Who sent it. Null once their account is deleted.',
    type: UserFeedbackAuthorDto,
    nullable: true,
  })
  user!: UserFeedbackAuthorDto | null;

  @ApiProperty() createdAt!: Date;
}

/** How much feedback there is in total and of each type, for the filter tabs. */
export class UserFeedbackCountsDto {
  @ApiProperty() all!: number;
  @ApiProperty() BUG_REPORT!: number;
  @ApiProperty() FEATURE_REQUEST!: number;
  @ApiProperty() SUGGESTION!: number;
  @ApiProperty() OTHER!: number;
}

export class UserFeedbackListResponseDto {
  @ApiProperty({ type: [UserFeedbackDto] })
  items!: UserFeedbackDto[];

  @ApiProperty({ description: 'The page returned, from 1' })
  page!: number;

  @ApiProperty() pageSize!: number;

  @ApiProperty({
    description: 'Pages for this type (at least 1, even with no feedback)',
  })
  totalPages!: number;

  @ApiProperty({ type: UserFeedbackCountsDto })
  counts!: UserFeedbackCountsDto;
}
