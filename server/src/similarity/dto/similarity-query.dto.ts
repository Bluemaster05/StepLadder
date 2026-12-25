import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
} from 'class-validator';
import { PageQueryDto } from '../../common/dto/page.dto';
import { SimilarityFlagSourceEnum } from '../enums/similarityFlagSource.enum';
import { SimilarityFlagStatusEnum } from '../enums/similarityFlagStatus.enum';

export const MAX_NOTE_LENGTH = 2000;
const MAX_FILE_PATH_LENGTH = 2000;

export class SimilarityGroupsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: 'Only this step of the assignment' })
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  @IsOptional()
  stepId?: number;

  @ApiPropertyOptional({
    enum: SimilarityFlagStatusEnum,
    enumName: 'SimilarityFlagStatusEnum',
    description: 'Default OPEN',
  })
  @IsEnum(SimilarityFlagStatusEnum)
  @IsOptional()
  status?: SimilarityFlagStatusEnum;

  @ApiPropertyOptional({
    enum: SimilarityFlagSourceEnum,
    enumName: 'SimilarityFlagSourceEnum',
    description: 'Only groups found by a scan, or only ones staff flagged',
  })
  @IsEnum(SimilarityFlagSourceEnum)
  @IsOptional()
  source?: SimilarityFlagSourceEnum;

  @ApiPropertyOptional({ description: "Part of a student's name or email" })
  @IsString()
  @MaxLength(200)
  @IsOptional()
  search?: string;
}

export class SimilarityCompareQueryDto {
  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  submissionAId!: number;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  submissionBId!: number;
}

export class SimilarityCompareFileQueryDto extends SimilarityCompareQueryDto {
  @ApiProperty({
    description:
      "A file of submission A as listed by the comparison ('' for a written answer)",
  })
  @IsString()
  @MaxLength(MAX_FILE_PATH_LENGTH)
  fileA!: string;

  @ApiProperty({ description: 'A file of submission B' })
  @IsString()
  @MaxLength(MAX_FILE_PATH_LENGTH)
  fileB!: string;
}

export class CreateSimilarityFlagDto {
  @ApiProperty({ description: "The student's solution to flag" })
  @IsInt()
  @IsPositive()
  solutionAId!: number;

  @ApiPropertyOptional({
    description:
      "Another student's solution it looks like. Leave out to flag the first by itself, which needs a note.",
  })
  @IsInt()
  @IsPositive()
  @IsOptional()
  solutionBId?: number;

  @ApiPropertyOptional({ maxLength: MAX_NOTE_LENGTH })
  @IsString()
  @MaxLength(MAX_NOTE_LENGTH)
  @IsOptional()
  note?: string;
}

export class UpdateSimilarityFlagStatusDto {
  @ApiProperty({
    enum: SimilarityFlagStatusEnum,
    enumName: 'SimilarityFlagStatusEnum',
  })
  @IsEnum(SimilarityFlagStatusEnum)
  status!: SimilarityFlagStatusEnum;
}

export class UpdateSimilarityGroupStatusDto extends UpdateSimilarityFlagStatusDto {
  @ApiProperty({
    enum: SimilarityFlagStatusEnum,
    enumName: 'SimilarityFlagStatusEnum',
    description: 'The status the group is listed under now',
  })
  @IsEnum(SimilarityFlagStatusEnum)
  from!: SimilarityFlagStatusEnum;

  @ApiPropertyOptional({
    description:
      "Only this student's matches, e.g. to clear one student and keep the rest of the group",
  })
  @IsInt()
  @IsPositive()
  @IsOptional()
  solutionId?: number;
}
