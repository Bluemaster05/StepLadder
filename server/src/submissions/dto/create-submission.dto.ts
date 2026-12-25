import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString } from 'class-validator';
import {
  IsOptionalNotNull,
  IsPositiveId,
  toStrictNumber,
} from '../../common/validation/validationDecorators';

export class CreateSubmissionDto {
  @ApiPropertyOptional({
    description: `The content of the submission. 
        For file uploads, this field can be left empty as the file 
        will be saved and its path will be stored in the content field. 
        For text submissions, this field must be passed the submitted text.`,
    example: 'This is the content of the submission.',
  })
  @IsString()
  @IsOptionalNotNull()
  content?: string;

  @ApiProperty({
    description: 'The ID of the step that the submission is for',
    example: 1,
  })
  @Transform(toStrictNumber)
  @IsPositiveId()
  step_id!: number;

  @ApiPropertyOptional({
    description:
      'The file for the submission, if applicable: a zip of code for code upload steps, or one image, PDF, document, text or zip file for file steps.',
    type: 'string',
    format: 'binary',
  })
  @IsOptional()
  file?: Express.Multer.File;
}
