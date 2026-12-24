'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  checkpointDownloadUrl,
  getCheckpointDiff,
  getCheckpointFile,
  getCheckpointFileDiff,
  getCheckpointTree,
  type CheckpointChangeDto,
  type CheckpointEntryDto,
  type CheckpointFileDiffDto,
  type CheckpointFileDto,
  type CheckpointName,
  type LabCheckpointDto,
} from '@/lib/api/labs.api';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import type { CheckpointBrowserProps } from '@/app/components/playground/CheckpointBrowser';
import type { CheckpointView } from '@/app/components/playground/types';

/**
 * Container logic for a run's workspace browser: loads the file list (or the changes) for
 * the view picked, and the file picked. Starts on what changed when both checkpoints exist.
 */
export function useCheckpointBrowser(
  labId: number,
  runId: number,
  checkpoints: LabCheckpointDto[],
  runActive: boolean
): CheckpointBrowserProps {
  const names = checkpoints.map((c) => c.name).join(',');
  const defaultView: CheckpointView =
    names.includes('before') && names.includes('after') ? 'changes' : names.includes('after') ? 'after' : 'before';
  const [chosenView, setChosenView] = useState<CheckpointView | null>(null);
  const view = chosenView ?? defaultView;

  const [entries, setEntries] = useState<CheckpointEntryDto[] | null>(null);
  const [changes, setChanges] = useState<CheckpointChangeDto[] | null>(null);
  const [incomplete, setIncomplete] = useState(false);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [file, setFile] = useState<CheckpointFileDto | null>(null);
  const [fileDiff, setFileDiff] = useState<CheckpointFileDiffDto | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  // Answers that arrive after the view or file changed again are dropped
  const listRequest = useRef(0);
  const fileRequest = useRef(0);

  useEffect(() => {
    if (!names) return;
    const request = ++listRequest.current;
    const load = async () => {
      setListLoading(true);
      setListError(null);
      try {
        if (view === 'changes') {
          const res = await getCheckpointDiff(labId, runId);
          if (request !== listRequest.current) return;
          if (res.success) {
            setChanges(res.data.changes);
            setIncomplete(res.data.incomplete);
          } else setListError(res.error.message);
        } else {
          const res = await getCheckpointTree(labId, runId, view);
          if (request !== listRequest.current) return;
          if (res.success) {
            setEntries(res.data.entries);
            setIncomplete(res.data.incomplete);
          } else setListError(res.error.message);
        }
      } catch {
        if (request === listRequest.current) setListError(SERVER_UNREACHABLE_MESSAGE);
      } finally {
        if (request === listRequest.current) setListLoading(false);
      }
    };
    void load();
  }, [labId, runId, view, names]);

  const loadFile = useCallback(
    async (path: string, forView: CheckpointView) => {
      const request = ++fileRequest.current;
      setFileLoading(true);
      setFileError(null);
      setFile(null);
      setFileDiff(null);
      try {
        if (forView === 'changes') {
          const res = await getCheckpointFileDiff(labId, runId, path);
          if (request !== fileRequest.current) return;
          if (res.success) setFileDiff(res.data);
          else setFileError(res.error.message);
        } else {
          const res = await getCheckpointFile(labId, runId, forView, path);
          if (request !== fileRequest.current) return;
          if (res.success) setFile(res.data);
          // A file the grader removed or added isn't in the other checkpoint
          else setFileError(res.error.code === '404' ? 'Not in this checkpoint.' : res.error.message);
        }
      } catch {
        if (request === fileRequest.current) setFileError(SERVER_UNREACHABLE_MESSAGE);
      } finally {
        if (request === fileRequest.current) setFileLoading(false);
      }
    },
    [labId, runId]
  );

  const onSelect = useCallback(
    (path: string) => {
      setSelectedPath(path);
      void loadFile(path, view);
    },
    [loadFile, view]
  );

  const onViewChange = useCallback(
    (next: CheckpointView) => {
      setChosenView(next);
      // Keep the same file open across views, so before/after/diff can be flipped through
      if (selectedPath) void loadFile(selectedPath, next);
    },
    [selectedPath, loadFile]
  );

  return {
    checkpoints,
    runActive,
    view,
    onViewChange,
    entries,
    changes,
    incomplete,
    listLoading,
    listError,
    selectedPath,
    onSelect,
    file,
    fileDiff,
    fileLoading,
    fileError,
    downloadUrl: (name: CheckpointName) => checkpointDownloadUrl(labId, runId, name),
  };
}
