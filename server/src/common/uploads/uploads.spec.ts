import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { promises as fs } from 'fs';
import { MulterError } from 'multer';
import os from 'os';
import path from 'path';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { moveUploadedFile } from './moveUploadedFile';
import { toUploadException } from './zip-upload.interceptor';
import { stub } from '../../test-utils/stub';

describe('moveUploadedFile', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'move-upload-'));
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await fs.rm(dir, { recursive: true, force: true });
  });

  const tempUpload = async () => {
    const tempPath = path.join(dir, 'temp.upload');
    await fs.writeFile(tempPath, 'zip bytes');
    return stub<Express.Multer.File>({ path: tempPath });
  };

  it('renames the temp file into place', async () => {
    const file = await tempUpload();
    const destination = path.join(dir, 'kept.zip');

    await moveUploadedFile(file, destination);

    await expect(fs.readFile(destination, 'utf8')).resolves.toBe('zip bytes');
    await expect(fs.access(file.path)).rejects.toThrow();
  });

  it('copies and removes the temp file when the destination is on another disk', async () => {
    const file = await tempUpload();
    const destination = path.join(dir, 'kept.zip');
    vi.spyOn(fs, 'rename').mockRejectedValueOnce(
      Object.assign(new Error('cross-device link'), { code: 'EXDEV' }),
    );

    await moveUploadedFile(file, destination);

    await expect(fs.readFile(destination, 'utf8')).resolves.toBe('zip bytes');
    await expect(fs.access(file.path)).rejects.toThrow();
  });

  it('passes on other errors', async () => {
    const file = await tempUpload();
    await expect(
      moveUploadedFile(file, path.join(dir, 'missing-dir', 'kept.zip')),
    ).rejects.toMatchObject({ code: 'ENOENT' });
  });
});

describe('toUploadException', () => {
  it('reports a file over the limit as 413 with the limit', () => {
    const err = toUploadException(
      new MulterError('LIMIT_FILE_SIZE', 'file'),
      500,
    );
    expect(err).toBeInstanceOf(PayloadTooLargeException);
    expect(err).toMatchObject({ message: 'Uploads can be at most 500 MB' });
  });

  it('names an unexpected file field', () => {
    const err = toUploadException(
      new MulterError('LIMIT_UNEXPECTED_FILE', 'attachment'),
      500,
    );
    expect(err).toBeInstanceOf(BadRequestException);
    expect(err).toMatchObject({
      message: 'Unexpected file field "attachment"; upload one file as "file"',
    });
  });

  it('turns other multer errors into 400s', () => {
    const err = toUploadException(new MulterError('LIMIT_FILE_COUNT'), 500);
    expect(err).toBeInstanceOf(BadRequestException);
  });

  it.each([
    'Multipart: Boundary not found',
    'Malformed part header',
    'Unexpected end of form',
  ])('turns a malformed upload into a 400: %s', (message) => {
    expect(toUploadException(new Error(message), 500)).toBeInstanceOf(
      BadRequestException,
    );
  });

  it('passes on errors that are not from multer', () => {
    const original = new Error('disk full');
    expect(toUploadException(original, 500)).toBe(original);
  });

  it('wraps a thrown non-Error so the request still fails with an Error', () => {
    const err = toUploadException('socket hang up', 500);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe('socket hang up');
  });
});
