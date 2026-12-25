import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';
import { MAX_ZIP_PATH_LENGTH } from '../zipArchive';
import { MaxLength } from '../../validation/validationDecorators';

export class ZipFileQueryDto {
  @ApiProperty({
    description: 'A file in the zip, as listed',
    maxLength: MAX_ZIP_PATH_LENGTH,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_ZIP_PATH_LENGTH)
  path!: string;
}

export class ZipEntryDto {
  @ApiProperty({ description: 'Relative to the root of the zip' })
  path!: string;
  @ApiProperty({ enum: ['file', 'dir'] })
  type!: 'file' | 'dir';
  @ApiProperty({ description: 'Unpacked size in bytes' })
  size!: number;
}

export class ZipTreeDto {
  @ApiProperty({ type: () => [ZipEntryDto] })
  entries!: ZipEntryDto[];
  @ApiProperty({ description: 'The zip has more entries than listed' })
  incomplete!: boolean;
}

export class ZipFileDto {
  @ApiProperty() path!: string;
  @ApiProperty() size!: number;
  @ApiProperty({ description: 'Only the first 1 MB is returned' })
  truncated!: boolean;
  @ApiProperty() binary!: boolean;
  @ApiProperty({
    description: 'The content is the whole file and is plain UTF-8 text',
  })
  editable!: boolean;
  @ApiProperty({ type: String, nullable: true }) content!: string | null;
}
