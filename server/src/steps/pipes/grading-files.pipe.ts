import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

const ALLOWED_ZIP_MIMES = [
  'application/zip',
  'application/x-zip-compressed',
  'application/x-zip',
  'multipart/x-zip',
];

@Injectable()
export class GradingFilesPipe implements PipeTransform {
  transform(value?: Express.Multer.File) {
    const MAXSIZE = 500 * 1024 * 1024; // 500MB - greater for prof

    if (!value) {
      return undefined;
    }

    if (value.size > MAXSIZE) {
      throw new BadRequestException(
        'File size exceeds the maximum allowed size of 500MB',
      );
    }

    const isZipMime =
      ALLOWED_ZIP_MIMES.includes(value.mimetype) ||
      value.mimetype.startsWith('application/zip');
    const isZipExt = value.originalname?.toLowerCase().endsWith('.zip');

    if (!isZipMime && !isZipExt) {
      throw new BadRequestException(
        'Invalid file type. Only ZIP files are allowed.',
      );
    }

    return value;
  }
}
