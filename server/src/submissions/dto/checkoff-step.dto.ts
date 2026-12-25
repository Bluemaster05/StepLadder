import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsString } from 'class-validator';
import { IsOptionalNotNull } from '../../common/validation/validationDecorators';

export class CheckoffStepDto {
  @ApiProperty({
    description: 'Whether to approve (true) or un-approve (false) the step',
    example: true,
  })
  @IsBoolean()
  approve!: boolean;

  @ApiPropertyOptional({
    description: 'Optional feedback to include with the approval',
    example: 'Good work, you can move on.',
  })
  @IsString()
  @IsOptionalNotNull()
  feedback_html?: string;
}
