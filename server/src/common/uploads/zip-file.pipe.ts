import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

const ALLOWED_ZIP_MIMES = [
  'application/zip',
  'application/x-zip-compressed',
  'application/x-zip',
  'multipart/x-zip',
];

/** True when the upload's type or extension says it is a zip. */
export function isZipUpload(file: Express.Multer.File): boolean {
  const isZipMime =
    ALLOWED_ZIP_MIMES.includes(file.mimetype) ||
    !!file.mimetype?.startsWith('application/zip');
  const isZipExt = file.originalname?.toLowerCase().endsWith('.zip');
  return isZipMime || !!isZipExt;
}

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

    if (!isZipUpload(value)) {
      throw new BadRequestException(
        'Invalid file type. Only ZIP files are allowed.',
      );
    }

    return value;
  }
}
