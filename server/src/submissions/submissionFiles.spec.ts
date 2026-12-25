import { BadRequestException } from '@nestjs/common';
import { describe, it, expect } from 'vitest';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import {
  assertAnswerNotEmpty,
  assertFileFitsStep,
  originalSubmissionFileName,
  storedSubmissionFileName,
  submissionFileMimeType,
} from './submissionFiles';

const upload = (originalname: string, mimetype = 'application/octet-stream') =>
  ({ originalname, mimetype }) as Express.Multer.File;

describe('assertFileFitsStep', () => {
  it('takes only zips on code upload steps', () => {
    expect(() =>
      assertFileFitsStep(SubmissionTypeEnum.FileUpload, upload('work.zip')),
    ).not.toThrow();
    expect(() =>
      assertFileFitsStep(SubmissionTypeEnum.FileUpload, upload('photo.png')),
    ).toThrow(BadRequestException);
  });

  it('takes images, documents and zips on file steps', () => {
    for (const name of ['photo.PNG', 'report.pdf', 'notes.docx', 'work.zip']) {
      expect(() =>
        assertFileFitsStep(SubmissionTypeEnum.File, upload(name)),
      ).not.toThrow();
    }
  });

  it('refuses types a browser would run on file steps', () => {
    for (const name of ['page.html', 'icon.svg', 'run.exe']) {
      expect(() =>
        assertFileFitsStep(SubmissionTypeEnum.File, upload(name)),
      ).toThrow(BadRequestException);
    }
  });

  it('requires a file on file steps', () => {
    for (const type of [
      SubmissionTypeEnum.FileUpload,
      SubmissionTypeEnum.File,
    ]) {
      expect(() => assertFileFitsStep(type, undefined)).toThrow(
        BadRequestException,
      );
    }
  });

  it('refuses a file on text steps', () => {
    expect(() =>
      assertFileFitsStep(SubmissionTypeEnum.PlainText, upload('a.png')),
    ).toThrow(BadRequestException);
    expect(() =>
      assertFileFitsStep(SubmissionTypeEnum.PlainText, undefined),
    ).not.toThrow();
  });
});

describe('assertAnswerNotEmpty', () => {
  const submit = (type: string, attrs: object) => () =>
    assertAnswerNotEmpty(
      SubmissionTypeEnum.RichText,
      JSON.stringify({ type: 'doc', content: [{ type, attrs }] }),
    );

  it('takes an answer that is only a filled-in block', () => {
    expect(
      submit('codeTabs', { tabs: [{ label: 'a.py', code: 'pass' }] }),
    ).not.toThrow();
    expect(
      submit('imageCarousel', { images: [{ src: 'https://x.test/a.png' }] }),
    ).not.toThrow();
    expect(submit('video', { src: 'https://x.test/a.mp4' })).not.toThrow();
    expect(submit('image', { src: 'https://x.test/a.png' })).not.toThrow();
  });

  it('refuses blocks that were never filled in, or are malformed', () => {
    expect(
      submit('codeTabs', { tabs: [{ label: 'a.py', code: ' ' }] }),
    ).toThrow(BadRequestException);
    expect(submit('codeTabs', { tabs: [null, 3] })).toThrow(
      BadRequestException,
    );
    expect(submit('imageCarousel', { images: [] })).toThrow(
      BadRequestException,
    );
    expect(submit('video', { src: '' })).toThrow(BadRequestException);
  });
});

describe('stored submission file names', () => {
  it('keeps the original name for file steps and reads it back', () => {
    const stored = storedSubmissionFileName(
      SubmissionTypeEnum.File,
      3,
      7,
      '../My "Diagram".png',
      1234,
    );
    expect(stored).toBe('3_7_1234__My _Diagram_.png');
    expect(originalSubmissionFileName(stored)).toBe('My _Diagram_.png');
    expect(submissionFileMimeType(stored)).toBe('image/png');
  });

  it('names code uploads as before', () => {
    const stored = storedSubmissionFileName(
      SubmissionTypeEnum.FileUpload,
      3,
      7,
      'anything.zip',
      1234,
    );
    expect(stored).toBe('3_7_1234.zip');
    expect(originalSubmissionFileName(stored)).toBe('3_7_1234.zip');
  });
});

describe('a rich text answer nested deeper than the stack goes', () => {
  const nest = (inner: string) =>
    '{"type":"doc","content":['.repeat(30_000) + inner + ']}'.repeat(30_000);

  it('is still read', () => {
    expect(() =>
      assertAnswerNotEmpty(SubmissionTypeEnum.RichText, nest('')),
    ).toThrow(BadRequestException);
    expect(() =>
      assertAnswerNotEmpty(SubmissionTypeEnum.RichText, nest('{"text":"a"}')),
    ).not.toThrow();
  });
});
