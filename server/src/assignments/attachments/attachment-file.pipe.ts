import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import path from 'path';

/**
 * File types a teacher may attach to an assignment, by extension, with the type they are
 * served as. Types a browser would run (HTML, SVG, scripts) are left out on purpose.
 */
export const ATTACHMENT_TYPES: Readonly<Record<string, string>> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx':
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx':
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.odt': 'application/vnd.oasis.opendocument.text',
  '.ods': 'application/vnd.oasis.opendocument.spreadsheet',
  '.odp': 'application/vnd.oasis.opendocument.presentation',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.csv': 'text/csv',
  '.zip': 'application/zip',
};

/** Types a browser can show in place: images and PDFs. The rest download. */
export function isInlineType(mimeType: string): boolean {
  return mimeType.startsWith('image/') || mimeType === 'application/pdf';
}

export function attachmentExtension(fileName: string): string {
  return path.extname(fileName).toLowerCase();
}

/** Requires an uploaded file whose extension is on the attachment allow-list. */
@Injectable()
export class AttachmentFilePipe implements PipeTransform {
  transform(value?: Express.Multer.File): Express.Multer.File {
    if (!value) {
      throw new BadRequestException('Upload one file in the "file" field.');
    }
    if (!(attachmentExtension(value.originalname) in ATTACHMENT_TYPES)) {
      throw new BadRequestException(
        'This file type is not allowed. Attach images, PDFs, Office documents, text files or zip files.',
      );
    }
    return value;
  }
}
