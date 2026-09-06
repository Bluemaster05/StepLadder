import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SubmissionTypeResponseDto } from '../../submission-type/dto/submission-type-response.dto';
import { GradingTypeResponseDto } from '../../grading-type/dto/grading-type-response.dto';

import { StepCompletionCriterionEnum } from '../enums/stepCompletionCriterion.enum';

export class StepResponseDto {
  @ApiProperty({
    description: 'The unique identifier of the step',
    example: 1,
  })
  id!: number;
  @ApiPropertyOptional({
    description: 'The HTML content of the step',
    example: '<p>This is a sample step.</p>',
  })
  step_html?: string;
  @ApiProperty({
    description: 'The points awarded for completing the step',
    example: 10,
  })
  points!: number;
  @ApiProperty({
    description: 'The maximum number of attempts allowed for the step',
    example: 3,
  })
  max_attempts!: number;
  @ApiProperty({
    description: 'The order of the step in the assignment',
    example: 1,
  })
  order!: number;
  @ApiPropertyOptional({
    description: 'The name of the grading file',
    example: 'grading.zip',
  })
  gradingFileName?: string;
  @ApiProperty({
    description: 'The submission type for the step',
    type: SubmissionTypeResponseDto,
  })
  submissionType!: SubmissionTypeResponseDto;
  @ApiProperty({
    description: 'The grading type for the step',
    type: GradingTypeResponseDto,
  })
  gradingType!: GradingTypeResponseDto;
  @ApiProperty({
    description: 'The id of theassignment to which the step belongs',
    example: 1,
  })
  assignment!: number;
  @ApiPropertyOptional({
    description: 'How step completion is determined',
    example: StepCompletionCriterionEnum.MANUAL_CHECKOFF,
    enum: StepCompletionCriterionEnum,
  })
  completionCriterion?: StepCompletionCriterionEnum;
  @ApiPropertyOptional({
    description: 'Number of attempts required before unlocking next step',
    example: 3,
  })
  unlockedAttempts?: number;
}
