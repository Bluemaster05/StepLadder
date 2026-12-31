import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import {
  IsOptionalNotNull,
  MAX_PAGE,
  MaxLength,
  toStrictNumber,
} from '../../common/validation/validationDecorators';
import { Role } from '../enums/role.enum';
import { UserResponseDto } from './user-response.dto';

export class UsersQueryDto {
  @ApiPropertyOptional({
    description: 'Only users whose email or full name contains this',
  })
  @IsString()
  @MaxLength(255)
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({
    description:
      'Only users with this role (someone with two roles matches both)',
    enum: Role,
    enumName: 'Role',
  })
  @IsEnum(Role)
  @IsOptional()
  role?: Role;

  @ApiPropertyOptional({ description: 'Page number, from 1 (default 1)' })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE)
  @IsOptionalNotNull()
  page?: number;

  @ApiPropertyOptional({ description: 'Users per page (1-100, default 25)' })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptionalNotNull()
  pageSize?: number;
}

/** How many users match the search in total and per role, for the filter tabs. */
export class UserRoleCountsDto {
  @ApiProperty() all!: number;
  @ApiProperty() STUDENT!: number;
  @ApiProperty() TEACHER!: number;
  @ApiProperty() PLATFORM_VIEWER!: number;
  @ApiProperty() PLATFORM_ADMIN!: number;
}

export class UserListResponseDto {
  @ApiProperty({ type: [UserResponseDto] })
  items!: UserResponseDto[];

  @ApiProperty({ description: 'The page returned, from 1' })
  page!: number;

  @ApiProperty() pageSize!: number;

  @ApiProperty({
    description:
      'Pages for this search and role (at least 1, even with no users)',
  })
  totalPages!: number;

  @ApiProperty({ type: UserRoleCountsDto })
  counts!: UserRoleCountsDto;
}
