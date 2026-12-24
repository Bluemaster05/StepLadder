import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class UpdateSubmissionDto {
  @ApiProperty({
    description: 'The grade for the submission',
    example: 85,
  })
  @Min(0)
  @Max(2_147_483_647)
  @IsInt()
  grade!: number;

  @ApiPropertyOptional({
    description: 'Feedback for the submission in HTML format',
    example: '<p>Good work!</p>',
  })
  @IsString()
  @IsOptional()
  feedback_html?: string;
}
