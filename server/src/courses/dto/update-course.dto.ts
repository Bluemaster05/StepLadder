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
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Semester } from '../enums/semester.enum';
import { IsOmittable, MaxLength } from '../../common/validation/decorators';

/** Changes to a course. Send null to clear the sequence number, semester or year. */
export class UpdateCourseDto {
  @ApiPropertyOptional({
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
  @IsOmittable()
  title?: string;

  @ApiPropertyOptional({
    description: 'The sequence number of the course; null clears it',
    example: 465,
    type: Number,
    nullable: true,
  })
  @Min(0)
  @Max(999_999)
  @IsInt()
  @IsOptional()
  sequence_number?: number | null;

  @ApiPropertyOptional({
    description: 'The semester in which the course is offered; null clears it',
    enum: Semester,
    nullable: true,
  })
  @IsEnum(Semester)
  @IsOptional()
  semester?: Semester | null;

  @ApiPropertyOptional({
    description: 'The year in which the course is offered; null clears it',
    example: 2023,
    type: Number,
    nullable: true,
  })
  @Min(0)
  @Max(9999)
  @IsInt()
  @IsOptional()
  year?: number | null;
}
