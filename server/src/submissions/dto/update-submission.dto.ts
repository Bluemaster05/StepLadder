import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsString, Min } from 'class-validator';
import { IsOmittable, IsWithinDbInt } from '../../common/validation/decorators';

export class UpdateSubmissionDto {
  @ApiProperty({
    description: 'The grade for the submission',
    example: 85,
  })
  @Min(0)
  @IsWithinDbInt()
  @IsInt()
  grade!: number;

  @ApiPropertyOptional({
    description: 'Feedback for the submission in HTML format',
    example: '<p>Good work!</p>',
  })
  @IsString()
  @IsOmittable()
  feedback_html?: string;
}
