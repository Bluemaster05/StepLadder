import {
  BadRequestException,
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  PayloadTooLargeException,
} from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { randomUUID } from 'crypto';
import type { Request, Response } from 'express';
import { promises as fs } from 'fs';
import multer, { MulterError } from 'multer';
import { Observable, finalize } from 'rxjs';
import { getPlatformSettings } from '../../grader-configs/graderConfigStore';
import { getUploadTempDir } from '../functions/storagePaths';
import { humanizeFieldName } from '../validation/validationExceptionFactory';

export const BYTES_PER_MB = 1024 * 1024;
export const MAX_FIELD_SIZE_MB = 1;

/**
 * What busboy, which multer reads uploads with, says about a malformed or cut-off body. They
 * are plain Errors, so only the message tells them from the server's own failures.
 */
const MALFORMED_UPLOAD_ERRORS = [
  'Multipart: Boundary not found',
  // The client went away, so nobody reads the reply, but it isn't the server's failure
  'Request aborted',
  'Malformed part header',
  'Unexpected end of form',
  'Unexpected end of file',
  'Unsupported content type',
];

/** The `file` field's error, in the words the client is shown. */
export function toUploadException(err: unknown, maxUploadMb: number): Error {
  if (err instanceof MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return new PayloadTooLargeException(
        `Uploads can be at most ${maxUploadMb} MB`,
      );
    }
    if (err.code === 'LIMIT_FIELD_VALUE') {
      const label = err.field ? humanizeFieldName(err.field) : 'Field';
      return new PayloadTooLargeException(
        `${label} is too long (maximum is ${MAX_FIELD_SIZE_MB} MB).`,
      );
    }
    return new BadRequestException(
      err.code === 'LIMIT_UNEXPECTED_FILE'
        ? `Unexpected file field "${err.field}"; upload one file as "file"`
        : err.message,
    );
  }
  if (
    err instanceof Error &&
    MALFORMED_UPLOAD_ERRORS.some((message) => err.message.startsWith(message))
  ) {
    return new BadRequestException(
      'The upload was incomplete or invalid. Try uploading again.',
    );
  }
  return err instanceof Error ? err : new Error(String(err));
}

/**
 * Reads an optional zip upload in the `file` field. The file is streamed to a temp file on
 * disk, never held in memory, and the upload is cut off at the platform's maximum size.
 * Whatever is left in the temp folder once the request finishes is deleted, so handlers
 * that keep the file move it into storage (see moveUploadedFile).
 */
@Injectable()
export class ZipUploadInterceptor implements NestInterceptor {
  constructor(private readonly em: EntityManager) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    const { maxUploadMb } = await getPlatformSettings(this.em);
    const tempDir = getUploadTempDir();
    await fs.mkdir(tempDir, { recursive: true });

    const upload = multer({
      // Browsers send file names as UTF-8; multer reads them as Latin-1 unless told
      defParamCharset: 'utf8',
      storage: multer.diskStorage({
        destination: tempDir,
        filename: (_req, _file, cb) => cb(null, `${randomUUID()}.upload`),
      }),
      limits: {
        fileSize: maxUploadMb * BYTES_PER_MB,
        fieldSize: MAX_FIELD_SIZE_MB * BYTES_PER_MB,
        files: 1,
      },
    }).single('file');

    // On an error multer removes any partly written file itself
    await new Promise<void>((resolve, reject) => {
      upload(req, res, (err: unknown) =>
        err ? reject(toUploadException(err, maxUploadMb)) : resolve(),
      );
    });

    const tempPath = req.file?.path;
    return next.handle().pipe(
      finalize(() => {
        if (tempPath) {
          void fs.rm(tempPath, { force: true });
        }
      }),
    );
  }
}
