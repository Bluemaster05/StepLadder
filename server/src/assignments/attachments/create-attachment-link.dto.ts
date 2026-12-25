import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsUrl } from 'class-validator';
import {
  IsOptionalNotNull,
  MaxLength,
} from '../../common/validation/validationDecorators';

export const MAX_LINK_URL_LENGTH = 2000;

export class CreateAttachmentLinkDto {
  @ApiProperty({
    description: 'The web address (http or https)',
    example: 'https://developer.mozilla.org/en-US/docs/Web/HTML',
    maxLength: MAX_LINK_URL_LENGTH,
  })
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(MAX_LINK_URL_LENGTH)
  url!: string;

  @ApiPropertyOptional({
    description: 'Shown instead of the address. Defaults to the address.',
    example: 'MDN HTML reference',
    maxLength: 255,
  })
  @IsString()
  @MaxLength(255)
  @IsOptionalNotNull()
  title?: string;
}
