import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { ZipFileQueryDto, ZipTreeDto } from '../../common/zip/dto/zip.dto';
import { MaxLength } from '../../common/validation/validationDecorators';

export class GraderFilesDto extends ZipTreeDto {
  @ApiProperty({
    description:
      'Which upload of the grader this is. Send it back when changing a file.',
  })
  version!: string;
}

export class UpdateGraderFileDto extends ZipFileQueryDto {
  @ApiProperty({
    description:
      'The version the change was made to. Refused if the grader has changed since.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  version!: string;

  @ApiProperty({
    type: 'string',
    format: 'binary',
    description: "The file's new contents, at most 1 MB",
  })
  @IsOptional()
  file?: Express.Multer.File;
}
