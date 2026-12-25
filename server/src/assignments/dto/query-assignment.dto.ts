import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsOptionalNotNull,
  IsPositiveId,
  toStrictNumber,
} from '../../common/validation/validationDecorators';

export class AssignmentQueryDto {
  @ApiPropertyOptional({
    description: 'The ID of the course to filter assignments by',
    example: 1,
  })
  @Transform(toStrictNumber)
  @IsPositiveId()
  @IsOptionalNotNull()
  courseId?: number;
}
