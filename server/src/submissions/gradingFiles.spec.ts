import * as path from 'path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import { storedGradingFilePath, studentAnswerFor } from './gradingFiles';

describe('gradingFiles', () => {
  const originalStorageDir = process.env.STORAGE_DIR;
  const storageRoot = path.resolve('/storage-root');

  beforeEach(() => {
    process.env.STORAGE_DIR = storageRoot;
  });

  afterEach(() => {
    if (originalStorageDir === undefined) {
      delete process.env.STORAGE_DIR;
    } else {
      process.env.STORAGE_DIR = originalStorageDir;
    }
  });

  it('finds a grader zip in the grading files folder', () => {
    expect(storedGradingFilePath('grader.zip')).toBe(
      path.join(storageRoot, 'gradingfiles', 'grader.zip'),
    );
  });

  it('gives a file upload as its stored zip', () => {
    expect(studentAnswerFor(SubmissionTypeEnum.FileUpload, 'work.zip')).toEqual(
      {
        kind: 'zip',
        zipPath: path.join(storageRoot, 'submissions', 'work.zip'),
      },
    );
  });

  it('only uses the base name of stored file names', () => {
    expect(storedGradingFilePath('nested/dir/grader.zip')).toBe(
      path.join(storageRoot, 'gradingfiles', 'grader.zip'),
    );
    expect(
      studentAnswerFor(
        SubmissionTypeEnum.FileUpload,
        '../../somewhere/work.zip',
      ),
    ).toEqual({
      kind: 'zip',
      zipPath: path.join(storageRoot, 'submissions', 'work.zip'),
    });
  });

  it.each([SubmissionTypeEnum.PlainText, SubmissionTypeEnum.RichText])(
    'gives a %s submission as its text',
    (type) => {
      expect(studentAnswerFor(type, '<p>my answer</p>')).toEqual({
        kind: 'text',
        text: '<p>my answer</p>',
      });
    },
  );

  it('gives nothing for a None submission', () => {
    expect(studentAnswerFor(SubmissionTypeEnum.None, '')).toEqual({
      kind: 'none',
    });
  });
});
