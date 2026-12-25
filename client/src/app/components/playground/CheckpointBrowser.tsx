'use client';

import { FileListSkeleton, FileSkeleton } from './FileSkeletons';
import { CodeView } from '@/app/components/code';
import runStyles from '@/app/components/grading-runs/grading-runs.module.css';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import { formatBytes } from '@/app/components/grading-runs/types';
import type {
  CheckpointChangeDto,
  CheckpointEntryDto,
  CheckpointFileDiffDto,
  CheckpointFileDto,
  CheckpointView,
  LabCheckpointDto,
} from './types';
import { ChangedFiles } from './ChangedFiles';
import { FileTree } from './FileTree';
import styles from './playground.module.css';

export interface CheckpointBrowserProps {
  checkpoints: LabCheckpointDto[];
  /** The run is still going, so checkpoints may still appear. */
  runActive: boolean;
  view: CheckpointView;
  onViewChange: (view: CheckpointView) => void;
  /** The files of the checkpoint shown, or the changes, depending on the view. */
  entries: CheckpointEntryDto[] | null;
  changes: CheckpointChangeDto[] | null;
  incomplete: boolean;
  listLoading: boolean;
  listError: string | null;
  selectedPath: string | null;
  onSelect: (path: string) => void;
  file: CheckpointFileDto | null;
  fileDiff: CheckpointFileDiffDto | null;
  fileLoading: boolean;
  fileError: string | null;
  downloadUrl: (name: LabCheckpointDto['name']) => string;
}

/** Colors a unified diff by line. */
function DiffText({ patch }: { patch: string }) {
  // The first lines are the "Index"/"===" header createTwoFilesPatch adds; skip to the files
  const lines = patch.split('\n');
  const start = Math.max(0, lines.findIndex((l) => l.startsWith('---')));
  return (
    <pre className={`${runStyles.logPre} ${styles.viewerPre}`}>
      {lines.slice(start).map((line, i) => {
        const cls = line.startsWith('@@')
          ? styles.diffHunk
          : line.startsWith('+') && !line.startsWith('+++')
            ? styles.diffAdd
            : line.startsWith('-') && !line.startsWith('---')
              ? styles.diffDel
              : undefined;
        return (
          <span key={i} className={cls}>
            {line}
            {'\n'}
          </span>
        );
      })}
    </pre>
  );
}

/**
 * The run's workspace as it was before and after the grader ran, and what changed between
 * the two. Picking a file shows it (or its diff, in the changes view).
 */
export function CheckpointBrowser(props: CheckpointBrowserProps) {
  const { checkpoints, view } = props;
  const has = (name: LabCheckpointDto['name']) => checkpoints.some((c) => c.name === name);
  const canCompare = has('before') && has('after');

  if (checkpoints.length === 0) {
    return (
      <p className={configStyles.hint}>
        {props.runActive
          ? 'Workspace snapshots appear here as the run progresses.'
          : 'No workspace snapshot was captured for this run.'}
      </p>
    );
  }

  const views: { id: CheckpointView; label: string; enabled: boolean }[] = [
    { id: 'before', label: 'Before', enabled: has('before') },
    { id: 'after', label: 'After', enabled: has('after') },
    { id: 'changes', label: 'What changed', enabled: canCompare },
  ];
  const current = view === 'changes' ? null : checkpoints.find((c) => c.name === view) ?? null;

  return (
    <div>
      <div className={styles.browserToolbar}>
        <div className={runStyles.logTabs} role="tablist" aria-label="Workspace checkpoint">
          {views.map((v) => (
            <button
              key={v.id}
              type="button"
              role="tab"
              aria-selected={view === v.id}
              className={`${runStyles.logTab} ${view === v.id ? runStyles.logTabActive : ''}`}
              onClick={() => props.onViewChange(v.id)}
              disabled={!v.enabled}
            >
              {v.label}
            </button>
          ))}
        </div>
        {current && (
          <a href={props.downloadUrl(current.name)} className={styles.resultLink}>
            Download .tar.gz ({formatBytes(current.bytes)})
          </a>
        )}
      </div>
      {current?.truncated && (
        <p className={configStyles.hint}>
          Workspace exceeded snapshot limit; some files were omitted.
        </p>
      )}
      {props.incomplete && !current?.truncated && (
        <p className={configStyles.hint}>Not every file could be listed.</p>
      )}

      <div className={styles.browser}>
        <div className={styles.fileList} aria-label="Files">
          {props.listLoading ? (
            <FileListSkeleton />
          ) : props.listError ? (
            <p className={`${configStyles.hint} ${styles.resultError}`}>{props.listError}</p>
          ) : view === 'changes' ? (
            <ChangedFiles changes={props.changes ?? []} selectedPath={props.selectedPath} onSelect={props.onSelect} />
          ) : (
            <FileTree
              key={view}
              entries={props.entries ?? []}
              selectedPath={props.selectedPath}
              onSelect={props.onSelect}
            />
          )}
        </div>

        <div className={styles.viewer}>
          {!props.selectedPath ? (
            <p className={configStyles.hint}>
              {view === 'changes' ? 'Pick a file to see what the grader changed.' : 'Pick a file to see it.'}
            </p>
          ) : props.fileLoading ? (
            <FileSkeleton label={`Loading ${props.selectedPath}...`} />
          ) : props.fileError ? (
            <p className={`${configStyles.hint} ${styles.resultError}`}>{props.fileError}</p>
          ) : view === 'changes' && props.fileDiff ? (
            <>
              <p className={styles.viewerPath}>{props.fileDiff.path}</p>
              {props.fileDiff.patch ? (
                <DiffText patch={props.fileDiff.patch} />
              ) : (
                <p className={configStyles.hint}>{props.fileDiff.reason}</p>
              )}
            </>
          ) : props.file ? (
            <>
              <p className={styles.viewerPath}>
                {props.file.path} · {formatBytes(props.file.size)}
              </p>
              {props.file.binary ? (
                <p className={configStyles.hint}>Binary file; download the checkpoint to open it.</p>
              ) : (
                <>
                  <div className={styles.viewerCode}>
                    <CodeView code={props.file.content ?? ''} path={props.file.path} />
                  </div>
                  {props.file.truncated && (
                    <p className={configStyles.hint}>Only the first 1 MB is shown.</p>
                  )}
                </>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
