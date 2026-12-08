import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Semester } from '../enums/semester.enum';

/** Changes to a course. Send null to clear the sequence number, semester or year. */
export class UpdateCourseDto {
  @ApiPropertyOptional({
    description: 'The title of the course',
    example: 'Web Services',
    maxLength: 50,
  })
  @MaxLength(50)
  @IsString()
  @IsOptional()
  title?: string;

  @ApiPropertyOptional({
    description: 'The sequence number of the course; null clears it',
    example: 465,
    type: Number,
    nullable: true,
  })
  @Min(0)
  @IsNumber()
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
  @IsNumber()
  @IsOptional()
  year?: number | null;
}
