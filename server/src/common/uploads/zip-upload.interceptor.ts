import {
  BadRequestException,
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { AsyncResource } from 'async_hooks';
import { randomUUID } from 'crypto';
import type { Request, Response } from 'express';
import { promises as fs } from 'fs';
import multer, { MulterError } from 'multer';
import * as path from 'path';
import { Observable, finalize } from 'rxjs';
import { getPlatformSettings } from '../../grader-configs/graderConfigStore';
import { getUploadTempDir } from '../functions/storagePaths';
import { clientAddress } from '../rateLimit/clientAddress';
import {
  rateLimitsEnabled,
  TooManyRequestsException,
} from '../rateLimit/rateLimiter';
import type { JwtPayload } from '../types/JwtPayload.interface';
import { humanizeFieldName } from '../validation/validationExceptionFactory';

export const BYTES_PER_MB = 1024 * 1024;
export const MAX_FIELD_SIZE_MB = 1;

/**
 * No form here has lists or nested fields, so names with brackets are refused: a field named
 * "a[4000000000]" makes an array that long, which can take minutes to walk.
 */
const NAME_LIMITS = {
  fieldNameSize: 100,
  fieldNestingDepth: 0,
  fieldArrayIndexLimit: 0,
};

/** What a form's fields and boundaries may add to its file, when checking its length. */
const FORM_BYTES = 8 * BYTES_PER_MB;

/** Forms one person may have on the way at once. */
export const MAX_UPLOADS_AT_ONCE = 10;
/** Uploads stop when they'd leave less disk than this: the database may be on the same one. */
const MIN_FREE_BYTES = 1024 * BYTES_PER_MB;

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
  // Across every route: each has its own instance of this interceptor
  private static readonly underway = new Map<string, number>();
  private static incomingBytes = 0;

  constructor(protected readonly em: EntityManager) {}

  /** Fields a form may have, each up to MAX_FIELD_SIZE_MB. They are all held in memory. */
  protected readonly maxFields: number = 50;

  /**
   * The largest file this form may have, in MB. Runs once the fields sent before the file are
   * in `req.body` and before any of the file is kept, and refuses it by throwing.
   */
  protected beforeFile(req: Request): Promise<number> {
    void req;
    return Promise.resolve(Infinity);
  }

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    const tempDir = getUploadTempDir();
    const tempName = `${randomUUID()}.upload`;
    const done = this.takeTurn(req);
    try {
      await this.receive(req, res, tempDir, tempName);
    } finally {
      done();
    }

    return next.handle().pipe(
      // Gone already when the form had no file, or the handler moved it
      finalize(() => void fs.rm(path.join(tempDir, tempName), { force: true })),
    );
  }

  /** Counts an upload as underway until the function it returns is called. */
  private takeTurn(req: Request): () => void {
    // Upload links have no user
    const user = req.user as JwtPayload | undefined;
    const key = user ? String(user.id) : clientAddress(req.ip);
    const { underway } = ZipUploadInterceptor;
    const count = underway.get(key) ?? 0;
    if (count >= MAX_UPLOADS_AT_ONCE && rateLimitsEnabled()) {
      throw new TooManyRequestsException(
        'Too many uploads in progress. Wait for one to finish and try again.',
      );
    }
    underway.set(key, count + 1);
    return () => {
      const left = (underway.get(key) ?? 1) - 1;
      if (left > 0) underway.set(key, left);
      else underway.delete(key);
    };
  }

  /** Reads the form: fields into req.body, and the file into the temp folder. */
  private async receive(
    req: Request,
    res: Response,
    tempDir: string,
    tempName: string,
  ): Promise<void> {
    const { maxUploadMb } = await getPlatformSettings(this.em);
    await fs.mkdir(tempDir, { recursive: true });

    let reserved = 0;
    // The form's parts arrive outside this request's context, which the database needs
    const beforeFile = AsyncResource.bind(async () => {
      const maxMb = Math.min(await this.beforeFile(req), maxUploadMb);
      // Includes the rest of the form. Missing when it's sent in chunks
      const length = Number(req.headers['content-length']) || Infinity;
      if (length !== Infinity && length > maxMb * BYTES_PER_MB + FORM_BYTES) {
        throw new PayloadTooLargeException(
          `Uploads can be at most ${maxMb} MB`,
        );
      }
      const size = Math.min(length, maxMb * BYTES_PER_MB);
      const { bavail, bsize } = await fs.statfs(tempDir);
      const free = bavail * bsize - ZipUploadInterceptor.incomingBytes;
      if (free - size < MIN_FREE_BYTES) {
        throw new ServiceUnavailableException(
          'The server is almost out of storage. Contact a platform admin.',
        );
      }
      // Not written yet, so the next upload has to leave room for it
      ZipUploadInterceptor.incomingBytes += size;
      reserved = size;
    });

    const upload = multer({
      // Browsers send file names as UTF-8; multer reads them as Latin-1 unless told
      defParamCharset: 'utf8',
      storage: multer.diskStorage({
        destination: tempDir,
        filename: (_req, _file, cb) => cb(null, tempName),
      }),
      fileFilter: (_req, _file, cb) => {
        beforeFile().then(
          () => cb(null, true),
          (err: unknown) =>
            cb(err instanceof Error ? err : new Error(String(err))),
        );
      },
      limits: {
        ...NAME_LIMITS,
        fields: this.maxFields,
        parts: this.maxFields + 1,
        fileSize: maxUploadMb * BYTES_PER_MB,
        fieldSize: MAX_FIELD_SIZE_MB * BYTES_PER_MB,
        files: 1,
      },
    }).single('file');

    try {
      // On an error multer removes any partly written file itself
      await new Promise<void>((resolve, reject) => {
        upload(req, res, (err: unknown) =>
          err ? reject(toUploadException(err, maxUploadMb)) : resolve(),
        );
      });
    } finally {
      ZipUploadInterceptor.incomingBytes -= reserved;
    }
  }
}
