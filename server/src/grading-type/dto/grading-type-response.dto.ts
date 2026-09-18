import { ApiProperty } from '@nestjs/swagger';
import { GradingTypeEnum } from '../enums/gradingType.enum';

export class GradingTypeResponseDto {
  @ApiProperty({
    description: 'The unique identifier of the grading type',
    example: 1,
  })
  id!: number;
  @ApiProperty({
    description: 'The name of the grading type',
    enum: GradingTypeEnum,
  })
  type!: GradingTypeEnum;
}
