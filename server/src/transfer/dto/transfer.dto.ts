import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsInt, IsPositive, Max } from 'class-validator';
import { MAX_PG_INT } from '../../common/validation/validationDecorators';
import { Semester } from '../../courses/enums/semester.enum';

const MAX_SELECTED = 1000;

/** "3,8" → [3, 8]. Anything that isn't a number becomes NaN, which @IsInt refuses. */
function toIds({ value }: { value: unknown }): number[] {
  const parts = Array.isArray(value) ? value : [value];
  const ids = parts
    .flatMap((part) => String(part ?? '').split(','))
    .filter((part) => part.trim() !== '')
    .map(Number);
  return [...new Set(ids)];
}

function IdList(what: string): PropertyDecorator {
  return (target, property) => {
    ApiPropertyOptional({
      type: String,
      description: `Ids of your ${what} to export, separated by commas`,
      example: '3,8',
    })(target, property);
    Transform(toIds)(target, property);
    IsArray()(target, property);
    ArrayMaxSize(MAX_SELECTED)(target, property);
    IsInt({ each: true })(target, property);
    IsPositive({ each: true })(target, property);
    Max(MAX_PG_INT, { each: true })(target, property);
  };
}

/** What to export. Grader configs used by a chosen course or lab are always included. */
export class TransferSelectionDto {
  @IdList('courses')
  courseIds: number[] = [];

  @IdList('playground labs')
  labIds: number[] = [];

  @IdList('grader configs')
  configIds: number[] = [];
}

export class TransferCourseOptionDto {
  @ApiProperty() id!: number;
  @ApiProperty() title!: string;
  @ApiProperty({ enum: Semester, nullable: true }) semester!: Semester | null;
  @ApiProperty({ type: Number, nullable: true }) year!: number | null;
  @ApiProperty() archived!: boolean;
  @ApiProperty() assignmentCount!: number;
}

export class TransferLabOptionDto {
  @ApiProperty() id!: number;
  @ApiProperty() name!: string;
  @ApiProperty() sampleCount!: number;
}

export class TransferConfigOptionDto {
  @ApiProperty() id!: number;
  @ApiProperty() name!: string;
}

export class TransferOptionsDto {
  @ApiProperty({
    type: [TransferCourseOptionDto],
    description: 'Courses you teach, newest first, archived ones last',
  })
  courses!: TransferCourseOptionDto[];

  @ApiProperty({ type: [TransferLabOptionDto] })
  labs!: TransferLabOptionDto[];

  @ApiProperty({
    type: [TransferConfigOptionDto],
    description: 'Your own grader configs (the app default is not exported)',
  })
  configs!: TransferConfigOptionDto[];

  @ApiProperty({
    description: 'Largest export file this server imports, in MB',
  })
  maxImportMb!: number;
}

export class TransferExportSummaryDto {
  @ApiProperty({ example: 'Web Services 2026-12-24.stepladder' })
  fileName!: string;

  @ApiProperty({
    description:
      'Size before compression. The download is usually a bit smaller.',
  })
  bytes!: number;

  @ApiProperty({
    type: [String],
    description: "Anything that can't be exported, e.g. a file missing on disk",
  })
  warnings!: string[];
}

export class ImportedCourseDto {
  @ApiProperty() id!: number;
  @ApiProperty() title!: string;
  @ApiProperty() assignmentCount!: number;
  @ApiProperty() stepCount!: number;
}

export class ImportedLabDto {
  @ApiProperty() id!: number;
  @ApiProperty() name!: string;
}

export class ImportedConfigDto {
  @ApiProperty() id!: number;
  @ApiProperty() name!: string;
  @ApiProperty({
    description: 'You already had an identical config, so that one is used',
  })
  reused!: boolean;
}

export class TransferImportResultDto {
  @ApiProperty({ type: [ImportedCourseDto] }) courses!: ImportedCourseDto[];
  @ApiProperty({ type: [ImportedLabDto] }) labs!: ImportedLabDto[];
  @ApiProperty({ type: [ImportedConfigDto] }) configs!: ImportedConfigDto[];
  @ApiProperty({
    type: [String],
    description:
      'What was changed to fit this server, for the teacher to check',
  })
  warnings!: string[];
}
