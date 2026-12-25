import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsString, Max, Min } from 'class-validator';
import {
  IsOptionalNotNull,
  MAX_PG_INT,
} from '../../common/validation/validationDecorators';

export class UpdateSubmissionDto {
  @ApiProperty({
    description: 'The grade for the submission',
    example: 85,
  })
  @Min(0)
  @Max(MAX_PG_INT)
  @IsInt()
  grade!: number;

  @ApiPropertyOptional({
    description: 'Feedback for the submission in HTML format',
    example: '<p>Good work!</p>',
  })
  @IsString()
  @IsOptionalNotNull()
  feedback_html?: string;
}
