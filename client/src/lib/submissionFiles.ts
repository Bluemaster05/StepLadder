import { apiUrl } from '@/lib/api/client-settings/client';
import { ATTACHMENT_ACCEPT } from '@/lib/api/assignment-attachments.api';

/**
 * Submission types whose answer is an uploaded file:
 * - `FileUpload`: a code upload, one .zip the autograder unpacks.
 * - `File`: one file of any allowed type (image, PDF, document, zip...), kept as uploaded.
 */
export function isFileSubmissionType(type: string | null | undefined): boolean {
  return type === 'FileUpload' || type === 'File';
}

/** What a step's file picker accepts. Kept in step with the server's lists. */
export const CODE_UPLOAD_ACCEPT = '.zip,application/zip,application/x-zip-compressed';
export const FILE_SUBMISSION_ACCEPT = ATTACHMENT_ACCEPT;

// File steps store uploads as "<step>_<user>_<time>__<original name>"
const STORED_FILE_NAME = /^\d+_\d+_\d+__(.+)$/;

/**
 * The file name of an uploaded submission, from its stored content, or null when the
 * content is a written answer.
 */
export function submittedFileName(content: string | null | undefined): string | null {
  if (!content) return null;
  const named = STORED_FILE_NAME.exec(content);
  if (named) return named[1];
  // The second form is what the dev seed writes
  if (/^(?:\d+_\d+_\d+|seed-\d+-[\w-]+)\.zip$/.test(content)) return content;
  return null;
}

/** Opens a submitted file (images and PDFs in place) or, with `download`, saves it. */
export function submissionFileUrl(submissionId: number, download = false): string {
  return apiUrl(`/api/submissions/${submissionId}/file${download ? '?download=true' : ''}`);
}
