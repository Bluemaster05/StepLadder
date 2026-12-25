import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, MinLength } from 'class-validator';
import { MaxLength } from '../../common/validation/validationDecorators';

export class StudentCandidatesQueryDto {
  @ApiProperty({
    description: 'Text in the email or full name; at least 2 characters',
    minLength: 2,
    maxLength: 100,
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  search!: string;
}

export class StudentCandidateDto {
  @ApiProperty() id!: number;
  @ApiProperty() email!: string;
  @ApiProperty() firstName!: string;
  @ApiProperty() lastName!: string;
}

export class StudentCandidatesDto {
  @ApiProperty({
    type: [StudentCandidateDto],
    description: 'The first 20 matches in name order',
  })
  items!: StudentCandidateDto[];

  @ApiProperty({ description: 'More students match than are listed' })
  hasMore!: boolean;
}

export class ArchivedCourseCountDto {
  @ApiProperty() count!: number;
}
