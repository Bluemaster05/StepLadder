import { BadRequestException } from '@nestjs/common';
import path from 'path';
import {
  ATTACHMENT_TYPES,
  attachmentExtension,
} from '../assignments/attachments/attachment-file.pipe';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import { isRichTextDoc } from '../common/functions/sanitizeHtml';
import { isZipUpload } from '../common/uploads/zip-file.pipe';

/** Submission types whose answer is an uploaded file rather than text. */
export function isFileSubmissionType(type: SubmissionTypeEnum): boolean {
  return (
    type === SubmissionTypeEnum.FileUpload || type === SubmissionTypeEnum.File
  );
}

/**
 * File types a student may hand in on a File step: the same list teachers may attach
 * (images, PDFs, documents, text, zip). Types a browser would run are left out on purpose.
 */
export const SUBMISSION_FILE_TYPES = ATTACHMENT_TYPES;

/** Whether `attrs[list]` has an entry whose `field` is text that isn't blank. */
function hasFilledEntry(attrs: object, list: string, field: string): boolean {
  const entries: unknown = Reflect.get(attrs, list);
  return (
    Array.isArray(entries) &&
    entries.some(
      (entry: unknown) =>
        typeof entry === 'object' && entry !== null && hasText(entry, field),
    )
  );
}

function hasText(value: object, field: string): boolean {
  const text: unknown = Reflect.get(value, field);
  return typeof text === 'string' && text.trim() !== '';
}

/**
 * Whether a rich text answer has something to read: text, an image, a rule, or a filled-in
 * code tabs, image carousel or video block (those keep their content in attributes).
 */
function hasRichTextContent(doc: unknown): boolean {
  // Not recursive: a student can send a doc nested deeper than the stack goes
  const pending = [doc];
  while (pending.length > 0) {
    const node = pending.pop();
    if (typeof node !== 'object' || node === null) continue;
    if (hasOwnContent(node)) return true;
    if ('content' in node && Array.isArray(node.content)) {
      for (const child of node.content as unknown[]) pending.push(child);
    }
  }
  return false;
}

/** The same for one node, leaving out the ones inside it. */
function hasOwnContent(node: object): boolean {
  if ('text' in node && typeof node.text === 'string' && node.text.trim())
    return true;
  if (!('type' in node)) return false;
  if (node.type === 'image' || node.type === 'horizontalRule') return true;
  if (
    !('attrs' in node) ||
    typeof node.attrs !== 'object' ||
    node.attrs === null
  )
    return false;
  const { attrs } = node;
  if (node.type === 'codeTabs') return hasFilledEntry(attrs, 'tabs', 'code');
  if (node.type === 'imageCarousel')
    return hasFilledEntry(attrs, 'images', 'src');
  return node.type === 'video' && hasText(attrs, 'src');
}

/** Refuses a written answer with nothing in it, which would only use up an attempt. */
export function assertAnswerNotEmpty(
  type: SubmissionTypeEnum,
  content: string | undefined,
): void {
  if (
    type !== SubmissionTypeEnum.RichText &&
    type !== SubmissionTypeEnum.PlainText
  ) {
    return;
  }
  const answer = content?.trim() ?? '';
  const isEmpty =
    type === SubmissionTypeEnum.RichText && isRichTextDoc(answer)
      ? !hasRichTextContent(JSON.parse(answer))
      : answer === '';
  if (isEmpty) {
    throw new BadRequestException('Write an answer before submitting.');
  }
}

export const WRITTEN_ANSWER_ONLY =
  'This step takes a written answer, not a file.';

/** Checks the upload against what the step accepts. Throws a message the student can read. */
export function assertFileFitsStep(
  type: SubmissionTypeEnum,
  file: Express.Multer.File | undefined,
): void {
  if (!isFileSubmissionType(type)) {
    if (file) {
      throw new BadRequestException(WRITTEN_ANSWER_ONLY);
    }
    return;
  }
  // Without a file, the text content would be stored and later read as a stored file name
  if (!file) {
    throw new BadRequestException('Upload a file for this step.');
  }
  if (type === SubmissionTypeEnum.FileUpload && !isZipUpload(file)) {
    throw new BadRequestException(
      'Invalid file type. This step takes your code as a .zip file.',
    );
  }
  if (
    type === SubmissionTypeEnum.File &&
    !(attachmentExtension(file.originalname) in SUBMISSION_FILE_TYPES)
  ) {
    throw new BadRequestException(
      'This file type is not allowed. Submit an image, PDF, Office document, text file or zip file.',
    );
  }
}

// Stored as "<step>_<user>_<time>__<original name>", so the name can be shown later
const STORED_NAME = /^\d+_\d+_\d+__(.+)$/;

/** A name safe on disk and in a Content-Disposition header. */
function cleanName(name: string): string {
  const base = path
    .basename(name)
    .replace(/[^\w.\- ()]/g, '_')
    .trim();
  return base.slice(-100) || 'file';
}

export function storedSubmissionFileName(
  type: SubmissionTypeEnum,
  stepId: number,
  userId: number,
  originalName: string,
  now = Date.now(),
): string {
  const prefix = `${stepId}_${userId}_${now}`;
  return type === SubmissionTypeEnum.File
    ? `${prefix}__${cleanName(originalName)}`
    : `${prefix}.zip`;
}

/** The name the student uploaded, or the stored name for zips saved before names were kept. */
export function originalSubmissionFileName(storedName: string): string {
  const base = path.basename(storedName);
  return STORED_NAME.exec(base)?.[1] ?? base;
}

export function submissionFileMimeType(storedName: string): string {
  return (
    SUBMISSION_FILE_TYPES[attachmentExtension(storedName)] ??
    'application/octet-stream'
  );
}
