import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

const DEFAULT_PAGE_SIZE = 25;
/** Far past any real page; keeps the offset within what Postgres takes. */
export const MAX_PAGE = 1_000_000;

export class PageQueryDto {
  @ApiPropertyOptional({ description: 'Page number, from 1 (default 1)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE)
  @IsOptional()
  page?: number;

  @ApiPropertyOptional({ description: 'Rows per page (1-100, default 25)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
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
