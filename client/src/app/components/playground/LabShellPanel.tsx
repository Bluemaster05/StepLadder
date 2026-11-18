'use client';

import Link from 'next/link';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import { ShellTerminalView } from './ShellTerminalView';
import {
  MAX_SHELL_TERMINALS,
  sessionEndMessage,
  sessionMinutesLeft,
  type LabSampleDto,
  type SandboxSessionDto,
  type ShellTerminalTab,
} from './types';
import styles from './playground.module.css';

export interface LabShellPanelProps {
  /** Admins can turn shells off for everyone. */
  shellEnabled: boolean;
  hasGrader: boolean;
  samples: Pick<LabSampleDto, 'id' | 'name'>[];
  selectedSampleId: number | null;
  onSelectSample: (sampleId: number) => void;

  /** The latest session; an ended one still says why. */
  session: SandboxSessionDto | null;
  /** For the time left. */
  now: number;
  busy: 'start' | 'run' | 'reset' | 'end' | null;
  error: string | null;
  /** The grader run started from this shell, if any. */
  lastRunHref: string | null;

  terminals: ShellTerminalTab[];
  activeTerminal: number | null;
  onSelectTerminal: (key: number) => void;
  onNewTerminal: () => void;
  onCloseTerminal: (key: number) => void;

  onStart: () => void;
  onRunGrader: () => void;
  onReset: () => void;
  onEnd: () => void;
}

/**
 * A live shell in a grading container with one sample's workspace laid out, the way the grader
 * finds it. The teacher can look around, change files, run the grader in place and start over.
 */
export function LabShellPanel(props: LabShellPanelProps) {
  const { session } = props;
  const open = session !== null && session.status !== 'ENDED';
  const ready = session?.status === 'READY';

  const startForm = (
    <div className={styles.graderRow}>
      <label className={styles.shellSampleField}>
        <span className={configStyles.label}>Sample</span>
        <select
          className={configStyles.select}
          value={props.selectedSampleId ?? ''}
          onChange={(e) => props.onSelectSample(Number(e.target.value))}
          disabled={props.samples.length === 0}
        >
          {props.samples.map((sample) => (
            <option key={sample.id} value={sample.id}>
              {sample.name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className={`${configStyles.button} ${configStyles.buttonPrimary}`}
        onClick={props.onStart}
        disabled={props.busy !== null || props.selectedSampleId === null || !props.hasGrader}
      >
        {props.busy === 'start' ? 'Opening...' : 'Open shell'}
      </button>
    </div>
  );

  return (
    <section className={configStyles.panel} aria-labelledby="shell-title">
      <div className={styles.panelHeader}>
        <h2 id="shell-title" className={configStyles.sectionTitle}>
          Shell
        </h2>
        {ready && (
          <div className={styles.graderRow}>
            <button
              type="button"
              className={`${configStyles.button} ${configStyles.buttonPrimary}`}
              onClick={props.onRunGrader}
              disabled={props.busy !== null}
            >
              {props.busy === 'run' ? 'Starting...' : 'Run grader'}
            </button>
            <button type="button" className={configStyles.button} onClick={props.onReset} disabled={props.busy !== null}>
              {props.busy === 'reset' ? 'Resetting...' : 'Reset workspace'}
            </button>
            <button type="button" className={configStyles.button} onClick={props.onEnd} disabled={props.busy !== null}>
              {props.busy === 'end' ? 'Ending...' : 'End shell'}
            </button>
          </div>
        )}
      </div>

      {props.error && (
        <div className={`${configStyles.callout} ${configStyles.calloutWarning}`} role="alert">
          {props.error}
        </div>
      )}

      {!props.shellEnabled && !open ? (
        <p className={configStyles.hint}>An admin has turned playground shells off.</p>
      ) : !open ? (
        <>
          <p className={configStyles.hint}>
            Opens a terminal in a grading container with this lab&apos;s settings and the sample laid out
            in /workspace, just before the grader would run. Look around, change files, then run the grader
            in place.
            {!props.hasGrader && ' Upload a grader zip first.'}
            {props.hasGrader && props.samples.length === 0 && ' Add a sample first.'}
          </p>
          {session?.status === 'ENDED' && (
            <p className={configStyles.hint} role="status">
              {sessionEndMessage(session)}
            </p>
          )}
          {startForm}
        </>
      ) : session.status === 'STARTING' ? (
        <p className={configStyles.hint} role="status">
          Starting the container for {session.sampleName}. The first time, its image may need building.
        </p>
      ) : (
        <>
          <p className={`${configStyles.hint} ${styles.shellStatus}`} role="status">
            <span>
              On <strong>{session.sampleName}</strong>. Ends after {session.idleMinutes} minutes idle, or in{' '}
              {sessionMinutesLeft(session, props.now)} minutes.
            </span>
            {props.lastRunHref && (
              <Link href={props.lastRunHref} className={styles.resultLink}>
                See the grader run
              </Link>
            )}
          </p>

          <div className={styles.shellTabs} role="tablist" aria-label="Terminals">
            {props.terminals.map((terminal) => (
              <span
                key={terminal.key}
                className={`${styles.shellTab} ${terminal.key === props.activeTerminal ? styles.shellTabActive : ''}`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={terminal.key === props.activeTerminal}
                  className={styles.shellTabLabel}
                  onClick={() => props.onSelectTerminal(terminal.key)}
                >
                  {terminal.label}
                  {terminal.state === 'closed' && ' (closed)'}
                </button>
                <button
                  type="button"
                  className={styles.shellTabClose}
                  onClick={() => props.onCloseTerminal(terminal.key)}
                  aria-label={`Close ${terminal.label}`}
                >
                  ×
                </button>
              </span>
            ))}
            <button
              type="button"
              className={`${configStyles.button} ${styles.smallButton}`}
              onClick={props.onNewTerminal}
              disabled={props.terminals.length >= MAX_SHELL_TERMINALS}
            >
              New terminal
            </button>
          </div>

          {props.terminals.length === 0 ? (
            <p className={configStyles.hint}>No terminals open.</p>
          ) : (
            props.terminals.map((terminal) => (
              <div key={terminal.key} hidden={terminal.key !== props.activeTerminal}>
                {terminal.state === 'closed' && (
                  <p className={configStyles.hint} role="status">
                    {terminal.message ?? 'This terminal ended.'} Open a new terminal to keep going.
                  </p>
                )}
                <ShellTerminalView
                  connection={terminal.connection}
                  visible={terminal.key === props.activeTerminal}
                  label={terminal.label}
                />
              </div>
            ))
          )}
          <p className={configStyles.hint}>
            The grader user can&apos;t install packages here (the container is read-only); put that in the
            setup command. Reset lays the sample and grader out again from scratch.
          </p>
        </>
      )}
    </section>
  );
}
