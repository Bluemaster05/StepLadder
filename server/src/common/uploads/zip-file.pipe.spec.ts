import { BadRequestException } from '@nestjs/common';
import { describe, it, expect } from 'vitest';
import { ZipFilePipe } from './zip-file.pipe';

const MB = 1024 * 1024;

function makeFile(overrides: Partial<Express.Multer.File> = {}) {
  const file: Partial<Express.Multer.File> = {
    fieldname: 'gradingFiles',
    originalname: 'grader.zip',
    mimetype: 'application/zip',
    size: 1024,
    ...overrides,
  };
  return file as Express.Multer.File;
}

describe('ZipFilePipe', () => {
  const pipe = new ZipFilePipe();

  it('returns undefined when no file is uploaded', () => {
    expect(pipe.transform(undefined)).toBeUndefined();
    expect(pipe.transform()).toBeUndefined();
  });

  it('returns the file when it is a valid zip', () => {
    const file = makeFile();
    expect(pipe.transform(file)).toBe(file);
  });

  it('leaves size checks to the upload interceptor and the services', () => {
    const file = makeFile({ size: 10_000 * MB });
    expect(pipe.transform(file)).toBe(file);
  });

  it.each([
    'application/zip',
    'application/x-zip-compressed',
    'application/x-zip',
    'multipart/x-zip',
  ])('accepts allowed mime type %s even without a .zip name', (mimetype) => {
    const file = makeFile({ mimetype, originalname: 'grader' });
    expect(pipe.transform(file)).toBe(file);
  });

  it('accepts a mime type that starts with application/zip', () => {
    const file = makeFile({
      mimetype: 'application/zip; charset=binary',
      originalname: 'grader',
    });
    expect(pipe.transform(file)).toBe(file);
  });

  it.each(['grader.zip', 'GRADER.ZIP', 'my.files.Zip'])(
    'accepts a .zip extension (%s) with a generic mime type',
    (originalname) => {
      const file = makeFile({
        mimetype: 'application/octet-stream',
        originalname,
      });
      expect(pipe.transform(file)).toBe(file);
    },
  );

  it.each([
    ['text/plain', 'notes.txt'],
    ['application/octet-stream', 'grader.tar.gz'],
    ['application/x-7z-compressed', 'grader.zip.7z'],
  ])('rejects mime %s with name %s', (mimetype, originalname) => {
    const file = makeFile({ mimetype, originalname });
    expect(() => pipe.transform(file)).toThrow(
      new BadRequestException('Invalid file type. Only ZIP files are allowed.'),
    );
  });

  it('rejects a non-zip mime type when originalname is missing', () => {
    const file = makeFile({ mimetype: 'text/plain', originalname: undefined });
    expect(() => pipe.transform(file)).toThrow(BadRequestException);
  });
});
