import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { PageInfoDto, PageQueryDto } from '../../common/dto/page.dto';
import { FeedbackType } from '../enums/feedbackType.enum';
import { MaxLength } from '../../common/validation/validationDecorators';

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

export class UserFeedbackQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description: 'Only feedback of this type',
    enum: FeedbackType,
    enumName: 'FeedbackType',
  })
  @IsEnum(FeedbackType)
  @IsOptional()
  type?: FeedbackType;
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

export class UserFeedbackListResponseDto extends PageInfoDto {
  @ApiProperty({ type: [UserFeedbackDto] })
  items!: UserFeedbackDto[];

  @ApiProperty({ type: UserFeedbackCountsDto })
  counts!: UserFeedbackCountsDto;
}
