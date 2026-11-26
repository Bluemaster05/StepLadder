'use client';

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

const CHANGE_LABELS: Record<CheckpointChangeDto['change'], string> = {
  added: 'added',
  removed: 'removed',
  changed: 'changed',
};

function depthOf(path: string): number {
  return path.split('/').length - 1;
}

function baseName(path: string): string {
  return path.split('/').pop() ?? path;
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
          ? 'The workspace is saved before and after the grader runs. It shows up here as the run goes.'
          : 'No workspace was saved for this run (it stopped before the workspace was laid out).'}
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
          The workspace was too big to save whole; files past the cut-off are missing.
        </p>
      )}
      {props.incomplete && !current?.truncated && (
        <p className={configStyles.hint}>Not every file could be listed.</p>
      )}

      <div className={styles.browser}>
        <div className={styles.fileList} aria-label="Files">
          {props.listLoading ? (
            <p className={configStyles.hint}>Loading...</p>
          ) : props.listError ? (
            <p className={`${configStyles.hint} ${styles.resultError}`}>{props.listError}</p>
          ) : view === 'changes' ? (
            (props.changes ?? []).length === 0 ? (
              <p className={configStyles.hint}>The grader didn&apos;t change any files.</p>
            ) : (
              <ul className={styles.fileItems}>
                {(props.changes ?? []).map((c) => (
                  <li key={c.path}>
                    <button
                      type="button"
                      className={`${styles.fileItem} ${props.selectedPath === c.path ? styles.fileItemActive : ''}`}
                      onClick={() => props.onSelect(c.path)}
                      disabled={c.type === 'dir'}
                    >
                      <span className={`${styles.changeBadge} ${styles[`change_${c.change}`]}`}>
                        {CHANGE_LABELS[c.change]}
                      </span>
                      <span className={styles.fileName}>{c.path}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : (
            <ul className={styles.fileItems}>
              {(props.entries ?? []).map((e) => (
                <li key={e.path}>
                  {e.type === 'file' ? (
                    <button
                      type="button"
                      className={`${styles.fileItem} ${props.selectedPath === e.path ? styles.fileItemActive : ''}`}
                      style={{ paddingLeft: 8 + depthOf(e.path) * 14 }}
                      onClick={() => props.onSelect(e.path)}
                      title={e.path}
                    >
                      <span className={styles.fileName}>{baseName(e.path)}</span>
                      <span className={styles.fileSize}>{formatBytes(e.size)}</span>
                    </button>
                  ) : (
                    <span
                      className={`${styles.fileItem} ${styles.dirItem}`}
                      style={{ paddingLeft: 8 + depthOf(e.path) * 14 }}
                      title={e.linkTarget ? `${e.path} → ${e.linkTarget}` : e.path}
                    >
                      <span className={styles.fileName}>
                        {baseName(e.path)}
                        {e.type === 'dir' ? '/' : e.linkTarget ? ` → ${e.linkTarget}` : ''}
                      </span>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={styles.viewer}>
          {!props.selectedPath ? (
            <p className={configStyles.hint}>
              {view === 'changes' ? 'Pick a file to see what the grader changed.' : 'Pick a file to see it.'}
            </p>
          ) : props.fileLoading ? (
            <p className={configStyles.hint}>Loading {props.selectedPath}...</p>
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
                  <pre className={`${runStyles.logPre} ${styles.viewerPre}`}>{props.file.content}</pre>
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
