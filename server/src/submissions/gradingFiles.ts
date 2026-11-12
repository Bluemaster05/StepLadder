import * as path from 'path';
import type { StudentAnswer } from '@stepladder/grading-core';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import {
  getGradingFilesDir,
  getSubmissionsDir,
} from '../common/functions/storagePaths';

// basename: stored file names are server-generated, never paths

/** Where a stored grader zip is on disk. */
export function storedGradingFilePath(fileName: string): string {
  return path.join(getGradingFilesDir(), path.basename(fileName));
}

/** What the grader is given for a submission, from how it was stored. */
export function studentAnswerFor(
  type: SubmissionTypeEnum,
  content: string,
): StudentAnswer {
  switch (type) {
    case SubmissionTypeEnum.FileUpload:
      return {
        kind: 'zip',
        zipPath: path.join(getSubmissionsDir(), path.basename(content)),
      };
    case SubmissionTypeEnum.PlainText:
    case SubmissionTypeEnum.RichText:
      return { kind: 'text', text: content };
    case SubmissionTypeEnum.None:
      return { kind: 'none' };
  }
}
