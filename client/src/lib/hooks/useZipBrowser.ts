'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getGraderFile,
  getGraderFiles,
  getSubmissionZip,
  getSubmissionZipFile,
  updateGraderFile,
  type GraderFilesDto,
  type ZipFileDto,
  type ZipTreeDto,
} from '@/lib/api/zip-files.api';
import type { StepResponseDto } from '@/lib/api/steps.api';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { actionErrors } from '@/lib/notifications';
import type { ZipBrowserState } from '@/app/components/zip-browser';
import { useUnsavedChangesWarning } from './useUnsavedChangesWarning';

const saveError = actionErrors('save-grader-file');

/** The zip to look inside: a student's upload, or a step's grader. */
export type ZipSource =
  | { kind: 'submission'; submissionId: number }
  | { kind: 'grader'; stepId: number; canEdit: boolean };

interface UseZipBrowserOptions {
  source: ZipSource;
  onClose: () => void;
  /** A file in the grader was changed; gets the step as saved. */
  onSaved?: (step: StepResponseDto) => void;
}

/** Text areas only have \n, so a file's own line endings come back when it's saved. */
const toDraft = (content: string) => content.replace(/\r\n/g, '\n');
const fromDraft = (draft: string, original: string) =>
  original.includes('\r\n') ? draft.replace(/\n/g, '\r\n') : draft;

/**
 * Loads the files inside a zip and the one picked, and saves changes to a grader's files.
 * Mount it fresh for each zip.
 */
export function useZipBrowser({ source, onClose, onSaved }: UseZipBrowserOptions): ZipBrowserState {
  const { kind } = source;
  const id = source.kind === 'submission' ? source.submissionId : source.stepId;
  const canEdit = source.kind === 'grader' && source.canEdit;

  const [tree, setTree] = useState<ZipTreeDto | GraderFilesDto | null>(null);
  const [treeError, setTreeError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [file, setFile] = useState<ZipFileDto | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // An answer that arrives after another file was picked is dropped
  const fileRequest = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await (kind === 'submission' ? getSubmissionZip(id) : getGraderFiles(id));
        if (cancelled) return;
        if (res.success) setTree(res.data);
        else setTreeError(res.error.message);
      } catch {
        if (!cancelled) setTreeError(SERVER_UNREACHABLE_MESSAGE);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [kind, id, reloadKey]);

  const loadFile = useCallback(
    async (path: string) => {
      const request = ++fileRequest.current;
      setSelectedPath(path);
      setFile(null);
      setFileError(null);
      setDraft(null);
      try {
        const res = await (kind === 'submission' ? getSubmissionZipFile(id, path) : getGraderFile(id, path));
        if (request !== fileRequest.current) return;
        if (res.success) setFile(res.data);
        else setFileError(res.error.message);
      } catch {
        if (request === fileRequest.current) setFileError(SERVER_UNREACHABLE_MESSAGE);
      }
    },
    [kind, id]
  );

  const isDirty = draft !== null && draft !== toDraft(file?.content ?? '');
  useUnsavedChangesWarning(isDirty);

  const mayDiscard = () => !isDirty || window.confirm('Discard unsaved changes to this file?');

  const save = async () => {
    if (draft === null || !file || !tree || !('version' in tree)) return;
    const content = fromDraft(draft, file.content ?? '');
    saveError.clear();
    setIsSaving(true);
    try {
      const res = await updateGraderFile(id, { path: file.path, version: tree.version, content });
      if (!res.success) {
        saveError.show(res.error.message);
        return;
      }
      const size = new Blob([content]).size;
      setFile({ ...file, content, size });
      setTree({
        ...tree,
        version: res.data.gradingFileName ?? tree.version,
        entries: tree.entries.map((entry) => (entry.path === file.path ? { ...entry, size } : entry)),
      });
      setDraft(null);
      onSaved?.(res.data);
    } catch {
      saveError.show(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setIsSaving(false);
    }
  };

  return {
    entries: tree?.entries ?? null,
    incomplete: tree?.incomplete ?? false,
    treeError,
    onRetryTree: () => {
      setTreeError(null);
      setReloadKey((key) => key + 1);
    },
    selectedPath,
    onSelect: (path) => {
      if (path !== selectedPath && !isSaving && mayDiscard()) void loadFile(path);
    },
    file,
    fileError,
    onRetryFile: () => {
      if (selectedPath) void loadFile(selectedPath);
    },
    canEdit: canEdit && file !== null && file.editable,
    draft,
    onEdit: () => setDraft(toDraft(file?.content ?? '')),
    onDraftChange: setDraft,
    onCancelEdit: () => {
      if (mayDiscard()) setDraft(null);
    },
    isDirty,
    isSaving,
    onSave: () => void save(),
    onClose: () => {
      if (!isSaving && mayDiscard()) onClose();
    },
  };
}
