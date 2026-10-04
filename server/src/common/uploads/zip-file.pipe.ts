import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

const ALLOWED_ZIP_MIMES = [
  'application/zip',
  'application/x-zip-compressed',
  'application/x-zip',
  'multipart/x-zip',
];

/**
 * Accepts only zip uploads. Size is enforced earlier, while the upload streams in
 * (see ZipUploadInterceptor), and per step by the service that keeps the file.
 */
@Injectable()
export class ZipFilePipe implements PipeTransform {
  transform(value?: Express.Multer.File) {
    if (!value) {
      return undefined;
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
