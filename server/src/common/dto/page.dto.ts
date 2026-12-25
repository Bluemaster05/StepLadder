import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import {
  IsOptionalNotNull,
  MAX_PAGE,
  toStrictNumber,
} from '../validation/validationDecorators';

const DEFAULT_PAGE_SIZE = 25;

export class PageQueryDto {
  @ApiPropertyOptional({ description: 'Page number, from 1 (default 1)' })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE)
  @IsOptionalNotNull()
  page?: number;

  @ApiPropertyOptional({ description: 'Rows per page (1-100, default 25)' })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptionalNotNull()
  pageSize?: number;
}

export class PageInfoDto {
  @ApiProperty({ description: 'The page returned, from 1' })
  page!: number;

  @ApiProperty() pageSize!: number;
  @ApiProperty() total!: number;

  @ApiProperty({ description: 'At least 1, even with no rows' })
  totalPages!: number;
}

/** Where a page starts, and what to say about it in the response. */
export function pageOf(
  query: PageQueryDto,
  total: number,
): { info: PageInfoDto; offset: number } {
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;
  return {
    info: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
    offset: (page - 1) * pageSize,
  };
}
