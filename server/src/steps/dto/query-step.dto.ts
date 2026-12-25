import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsOptionalNotNull,
  IsPositiveId,
  toStrictNumber,
} from '../../common/validation/validationDecorators';

export class QueryStepDto {
  @ApiPropertyOptional({
    description: 'The ID of the assignment to filter steps by',
    example: 1,
  })
  @Transform(toStrictNumber)
  @IsPositiveId()
  @IsOptionalNotNull()
  assignmentId?: number;
}
