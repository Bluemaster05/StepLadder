import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate, type ValidationError } from 'class-validator';
import { createReadStream, createWriteStream } from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { extract, pack, type Pack } from 'tar-stream';
import { createGunzip, createGzip } from 'zlib';
import { findNulByteErrors } from '../common/validation/validationExceptionFactory';
import {
  MANIFEST_NAME,
  manifestConfigRefs,
  manifestFiles,
  MAX_MANIFEST_BYTES,
  TRANSFER_FORMAT,
  TRANSFER_VERSION,
  TransferManifest,
} from './transferFormat';

/** A stored file going into an export. */
export interface ArchiveSource {
  /** Its name in the export, as the manifest has it. */
  name: string;
  path: string;
  size: number;
}

/** A file unpacked from an export. */
export interface UnpackedFile {
  path: string;
  size: number;
}

export interface UnpackLimits {
  /** Largest single file, in bytes. */
  maxFileBytes: number;
  /** All files together, unpacked, in bytes. */
  maxTotalBytes: number;
}

const NOT_AN_EXPORT =
  'This file is not a valid StepLadder export. Choose a .stepladder file downloaded from the Import and export page.';
const DAMAGED =
  'This export file is corrupted or incomplete. Export a new file and try importing again.';

/** Problems listed when a manifest doesn't pass its checks. */
const MAX_LISTED_PROBLEMS = 10;

const asError = (err: unknown) =>
  err instanceof Error ? err : new Error(String(err));

async function writeEntries(
  tar: Pack,
  manifest: Buffer,
  files: ArchiveSource[],
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    tar.entry({ name: MANIFEST_NAME }, manifest, (err) =>
      err ? reject(err) : resolve(),
    );
  });
  for (const file of files) {
    // A tar states the size first, so this fails if the file has changed since
    await pipeline(
      createReadStream(file.path),
      tar.entry({ name: file.name, size: file.size }),
    );
  }
  tar.finalize();
}

/** The export file as a stream. Stored files are read one at a time, never into memory. */
export function writeArchive(
  manifest: Buffer,
  files: ArchiveSource[],
): Readable {
  const tar = pack();
  // Most of the files are zips already, so more effort would hardly make it smaller
  const gzip = createGzip({ level: 1 });
  // A failure on either side errors the returned stream, which cuts the download off
  pipeline(tar, gzip).catch((err: unknown) => gzip.destroy(asError(err)));
  writeEntries(tar, manifest, files).catch((err: unknown) =>
    tar.destroy(asError(err)),
  );
  return gzip;
}

/** Each problem with where it is, e.g. "courses[0].assignments[2]: title must be…". */
function problemsOf(errors: ValidationError[], parent = ''): string[] {
  return errors.flatMap((error) => {
    const property = /^\d+$/.test(error.property)
      ? `[${error.property}]`
      : `${parent ? '.' : ''}${error.property}`;
    return [
      ...Object.values(error.constraints ?? {}).map((message) =>
        parent ? `${parent}: ${message}` : message,
      ),
      ...problemsOf(error.children ?? [], `${parent}${property}`),
    ];
  });
}

/** Checks an export's manifest field by field. Unknown fields are refused, not dropped. */
export async function parseManifest(json: string): Promise<TransferManifest> {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new BadRequestException(DAMAGED);
  }
  if (
    typeof raw !== 'object' ||
    raw === null ||
    !('format' in raw) ||
    raw.format !== TRANSFER_FORMAT ||
    !('version' in raw) ||
    typeof raw.version !== 'number'
  ) {
    throw new BadRequestException(NOT_AN_EXPORT);
  }
  if (raw.version > TRANSFER_VERSION) {
    throw new BadRequestException(
      'This export was created by a newer version of StepLadder. Update this server before importing this file.',
    );
  }
  const nulErrors = findNulByteErrors(raw);
  if (nulErrors.length > 0) {
    throw new BadRequestException(nulErrors.slice(0, MAX_LISTED_PROBLEMS));
  }
  const manifest = plainToInstance(TransferManifest, raw);
  const problems = problemsOf(
    await validate(manifest, { whitelist: true, forbidNonWhitelisted: true }),
  );
  if (problems.length > 0) {
    throw new BadRequestException(problems.slice(0, MAX_LISTED_PROBLEMS));
  }
  const files = manifestFiles(manifest);
  if (
    manifestConfigRefs(manifest).some(
      (ref) => ref >= manifest.configs.length,
    ) ||
    // Each file is moved to the one place it belongs, so it can't be used twice
    new Set(files).size !== files.length
  ) {
    throw new BadRequestException(DAMAGED);
  }
  return manifest;
}

async function readText(
  stream: AsyncIterable<unknown>,
  size: number,
): Promise<string> {
  if (size > MAX_MANIFEST_BYTES) {
    throw new PayloadTooLargeException(
      'This export is too large to import. Export fewer items at a time and try again.',
    );
  }
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** A failure of this server's disk (e.g. it's full), which isn't the export's fault. */
function isDiskError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'syscall' in err;
}

/**
 * Unpacks an export into `folder`. The manifest is checked before any file is written, and
 * only files it mentions are accepted, under names made up here, so nothing in the export
 * chooses where it lands.
 */
export async function readArchive(
  archivePath: string,
  folder: string,
  limits: UnpackLimits,
): Promise<{ manifest: TransferManifest; files: Map<string, UnpackedFile> }> {
  const tar = extract();
  const feeding = pipeline(createReadStream(archivePath), createGunzip(), tar);
  // The loop below fails with it too; this only stops it counting as unhandled
  feeding.catch(() => {});

  let manifest: TransferManifest | null = null;
  let expected = new Set<string>();
  const files = new Map<string, UnpackedFile>();
  let total = 0;
  try {
    for await (const entry of tar) {
      const { name, size, type } = entry.header;
      if (!manifest) {
        if (name !== MANIFEST_NAME || type !== 'file') {
          throw new BadRequestException(NOT_AN_EXPORT);
        }
        manifest = await parseManifest(await readText(entry, size));
        expected = new Set(manifestFiles(manifest));
        continue;
      }
      if (type !== 'file' || !expected.has(name) || files.has(name)) {
        throw new BadRequestException(DAMAGED);
      }
      if (size > limits.maxFileBytes) {
        throw new PayloadTooLargeException(
          `A file in this export exceeds this server's ${Math.floor(limits.maxFileBytes / 1024 / 1024)} MB file size limit. Reduce the file size or ask your platform administrator to raise the limit.`,
        );
      }
      total += size;
      if (total > limits.maxTotalBytes) {
        throw new PayloadTooLargeException(
          "This export exceeds this server's total import size limit. Export fewer items at a time and try again.",
        );
      }
      const target = path.join(folder, String(files.size));
      await pipeline(entry, createWriteStream(target, { flags: 'wx' }));
      files.set(name, { path: target, size });
    }
    await feeding;
  } catch (err) {
    tar.destroy();
    if (
      err instanceof BadRequestException ||
      err instanceof PayloadTooLargeException ||
      isDiskError(err)
    ) {
      throw err;
    }
    // Anything else is the gzip or tar itself being unreadable
    throw new BadRequestException(manifest ? DAMAGED : NOT_AN_EXPORT);
  }
  if (!manifest) throw new BadRequestException(NOT_AN_EXPORT);
  if (files.size !== expected.size) throw new BadRequestException(DAMAGED);
  return { manifest, files };
}
