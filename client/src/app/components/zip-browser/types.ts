import type { ZipFileDto, ZipTreeDto } from '@/lib/api/zip-files.api';

/** Opens the files inside a submitted zip. */
export type BrowseSubmissionFiles = (submissionId: number, fileName: string) => void;

/** Whether an uploaded file's name says there are files inside to browse. */
export function isZipName(fileName: string): boolean {
  return fileName.toLowerCase().endsWith('.zip');
}

export interface ZipBrowserState {
  /** Null while they load. */
  entries: ZipTreeDto['entries'] | null;
  incomplete: boolean;
  treeError: string | null;
  onRetryTree: () => void;
  selectedPath: string | null;
  onSelect: (path: string) => void;
  /** The file picked, or null while it loads. */
  file: ZipFileDto | null;
  fileError: string | null;
  onRetryFile: () => void;
  /** Whether the file shown can be changed here. */
  canEdit: boolean;
  /** The text being edited, or null when only viewing. */
  draft: string | null;
  onEdit: () => void;
  onDraftChange: (text: string) => void;
  onCancelEdit: () => void;
  isDirty: boolean;
  isSaving: boolean;
  onSave: () => void;
  onClose: () => void;
}
