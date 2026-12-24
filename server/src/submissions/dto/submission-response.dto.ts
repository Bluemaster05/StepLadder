import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SolutionResponseDto } from './solution-response.dto';
import { GradingStatusEnum } from '../enums/gradingStatus.enum';
import { User } from '../../users/entities/user.entity';
import { wrap, type EntityDTO } from '@mikro-orm/postgresql';
import type { Submission } from '../entities/submission.entity';

export class GradedByUserSummaryDto {
  @ApiProperty({
    description: 'The unique identifier of the grader',
    example: 1,
  })
  id!: number;

  @ApiProperty({
    description: 'The email of the grader',
    example: 'grader@example.com',
  })
  email!: string;

  @ApiProperty({
    description: 'The first name of the grader',
    example: 'Ada',
  })
  firstName!: string;

  @ApiProperty({
    description: 'The last name of the grader',
    example: 'Lovelace',
  })
  lastName!: string;
}

export function gradedBySummary({
  id,
  email,
  firstName,
  lastName,
}: User): GradedByUserSummaryDto {
  return { id, email, firstName, lastName };
}

/** A submission as sent to the student and staff: its grader's name, not their whole account. */
export function withGraderSummary(submission: Submission): Omit<
  EntityDTO<Submission>,
  'gradedBy'
> & {
  gradedBy: GradedByUserSummaryDto | null;
} {
  return {
    ...wrap(submission).toObject(),
    gradedBy: submission.gradedBy ? gradedBySummary(submission.gradedBy) : null,
  };
}

export class SubmissionResponseDto {
  @ApiProperty({
    description: 'The unique identifier of the submission',
    example: 1,
  })
  id!: number;

  @ApiProperty({
    description: `The content of the submission. 
        For file submissions, this will be the file path., 
        for text submissions, this will be the submitted text.`,
    example: '1_2_17777939.zip',
  })
  content!: string;
  @ApiPropertyOptional({
    description: 'The grade for the submission',
    example: 85,
  })
  grade?: number;
  @ApiPropertyOptional({
    description: 'HTML feedback for the submission',
    example: '<p>Your submission was well done.</p>',
  })
  feedbackHtml?: string;

  @ApiPropertyOptional({
    description: 'The user who manually graded the submission, if any',
    type: () => GradedByUserSummaryDto,
    nullable: true,
  })
  gradedBy?: GradedByUserSummaryDto | null;
  @ApiProperty({
    description: 'Where the submission is in the grading process',
    enum: GradingStatusEnum,
    enumName: 'GradingStatusEnum',
    example: GradingStatusEnum.GRADED,
  })
  status!: GradingStatusEnum;
  @ApiPropertyOptional({
    description: 'Why grading failed. Only set when status is ERROR.',
    example: 'Grader exited with code 1',
    nullable: true,
    type: String,
  })
  gradingError?: string | null;
  @ApiPropertyOptional({
    description: 'When the current autograde job was queued',
    nullable: true,
    type: Date,
  })
  gradingQueuedAt?: Date | null;
  @ApiPropertyOptional({
    description: 'When a worker started running the grader',
    nullable: true,
    type: Date,
  })
  gradingStartedAt?: Date | null;
  @ApiPropertyOptional({
    description: 'When the submission reached GRADED or ERROR',
    nullable: true,
    type: Date,
  })
  gradingFinishedAt?: Date | null;
  @ApiProperty({
    description: 'The date and time when the submission was created',
    example: '2023-10-01T12:00:00Z',
  })
  createdAt!: Date;
  @ApiProperty({
    description: 'The date and time when the submission was last updated',
    example: '2023-10-01T12:00:00Z',
  })
  updatedAt!: Date;
  @ApiProperty({
    description: 'The solution associated with the submission',
    type: SolutionResponseDto,
  })
  solution!: SolutionResponseDto;
}
