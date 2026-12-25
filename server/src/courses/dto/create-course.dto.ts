import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { Semester } from '../enums/semester.enum';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MaxLength } from '../../common/validation/validationDecorators';

export class CreateCourseDto {
  @ApiProperty({
    description: 'The title of the course',
    example: 'Web Services',
    maxLength: 50,
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsNotEmpty()
  @MaxLength(50)
  @IsString()
  title!: string;

  @ApiPropertyOptional({
    description: 'The sequence number of the course',
    example: 465,
  })
  @Min(0)
  @Max(999_999)
  @IsInt()
  @IsOptional()
  sequence_number?: number;

  @ApiPropertyOptional({
    description: 'The semester in which the course is offered',
    enum: Semester,
  })
  @IsEnum(Semester)
  @IsOptional()
  semester?: Semester;

  @ApiPropertyOptional({
    description: 'The year in which the course is offered',
    example: 2023,
  })
  @Min(0)
  @Max(9999)
  @IsInt()
  @IsOptional()
  year?: number;
}
