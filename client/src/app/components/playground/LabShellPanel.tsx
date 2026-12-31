'use client';

import { useState, type ReactNode } from 'react';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import runStyles from '@/app/components/grading-runs/grading-runs.module.css';
import { RunStatusPill } from '@/app/components/grading-runs/RunStatusPill';
import { DisabledReason, TIPS } from '@/app/components/tooltip';
import { ShellTerminalView } from './ShellTerminalView';
import {
  MAX_SHELL_TERMINALS,
  SHELL_CONTAINERS,
  SHELL_STEPS,
  hasStudentContainer,
  sessionEndMessage,
  sessionMinutesLeft,
  shellStepAvailable,
  type LabRunSummaryDto,
  type LabSampleDto,
  type SandboxSessionDto,
  type SandboxStage,
  type ShellTerminalTab,
} from './types';
import type { SandboxImageLogDto, SandboxImageLogsDto, ShellContainer } from '@/lib/api/sandbox-sessions.api';
import styles from './playground.module.css';

export interface LabShellPanelProps {
  /** Admins can turn shells off for everyone. */
  shellEnabled: boolean;
  hasGrader: boolean;
  samples: Pick<LabSampleDto, 'id' | 'name'>[];
  selectedSampleId: number | null;
  onSelectSample: (sampleId: number) => void;
  /** The step a new shell starts at. */
  startStage: SandboxStage;
  onSelectStartStage: (stage: SandboxStage) => void;
  /** Whether a new shell uses two containers or one (IsolatedOption). */
  isolatedOption: ReactNode;
  /** Which steps the lab's current settings have, for starting a new shell. */
  labSteps: { setup: boolean; build: boolean };

  /** The latest session; an ended one still says why. */
  session: SandboxSessionDto | null;
  /** For the time left. */
  now: number;
  busy: 'start' | 'stage' | 'reset' | 'end' | 'restart' | null;
  /** Whether the shell is on the lab's current settings (SettingsStatus). */
  settingsStatus: ReactNode;

  /** The setup and build images' logs, once asked for. */
  imageLogs: SandboxImageLogsDto | null;
  onLoadImageLogs: () => void;

  /** The latest grader run in this shell, and its details (RunDetailView). */
  lastRun: LabRunSummaryDto | null;
  runDetails: ReactNode;

  /** Every open terminal, in both containers. */
  terminals: ShellTerminalTab[];
  /** The container whose terminals are shown. */
  container: ShellContainer;
  onSelectContainer: (container: ShellContainer) => void;
  /** The one shown, in that container. */
  activeTerminal: number | null;
  onSelectTerminal: (key: number) => void;
  onNewTerminal: () => void;
  onCloseTerminal: (key: number) => void;

  onStart: () => void;
  onChangeStage: (stage: SandboxStage) => void;
  onReset: () => void;
  onEnd: () => void;
}

function stepLabel(stage: SandboxStage): string {
  return SHELL_STEPS.find((s) => s.stage === stage)?.label ?? stage;
}

function ImageLog({ title, log }: { title: string; log: SandboxImageLogDto }) {
  return (
    <details className={styles.imageLog} open>
      <summary className={configStyles.label}>
        {title}
        {log.status === 'FAILED' && <span className={styles.resultError}> (failed)</span>}
      </summary>
      {log.error && <p className={`${configStyles.hint} ${styles.resultError}`}>{log.error}</p>}
      <pre className={runStyles.logPre}>{log.log || 'Nothing was logged.'}</pre>
      {log.logTruncated && <p className={configStyles.hint}>Only the start of the log was kept.</p>}
    </details>
  );
}

/**
 * A live shell in the grading containers with one sample, stepped through the grading pipeline:
 * after setup, after build, the workspace laid out, and after the grader runs.
 */
export function LabShellPanel(props: LabShellPanelProps) {
  const { session } = props;
  // UI-only: whether the last run's details are open, and whether the step log is open
  const [showRun, setShowRun] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const open = session !== null && session.status !== 'ENDED';
  const ready = session?.status === 'READY';
  const changing = session?.status === 'CHANGING';
  const locked = props.busy !== null || !ready;
  const shown = props.terminals.filter((terminal) => terminal.container === props.container);
  const atTerminalLimit = shown.length >= MAX_SHELL_TERMINALS;

  if (!props.shellEnabled && !open) {
    return (
      <section className={configStyles.panel} aria-labelledby="shell-title">
        <h2 id="shell-title" className={configStyles.sectionTitle}>
          Shell
        </h2>
        <p className={configStyles.hint}>Playground shells are disabled by an administrator.</p>
      </section>
    );
  }

  if (!open) {
    const startSteps = SHELL_STEPS.filter(
      (s) => (s.stage !== 'SETUP' || props.labSteps.setup) && (s.stage !== 'BUILD' || props.labSteps.build)
    );
    return (
      <section className={configStyles.panel} aria-labelledby="shell-title">
        <h2 id="shell-title" className={configStyles.sectionTitle}>
          Shell
        </h2>
        <p className={configStyles.hint}>
          Opens an interactive terminal inside a grading container using this lab&apos;s settings and a sample
          submission.
          {!props.hasGrader && ' Upload a grader zip on the Config tab first.'}
          {props.hasGrader && props.samples.length === 0 && ' Add a sample on the Runner tab first.'}
        </p>
        {session?.status === 'ENDED' && (
          <p className={configStyles.hint} role="status">
            {sessionEndMessage(session)}
          </p>
        )}
        <div className={styles.shellStartForm}>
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
          <label className={styles.shellSampleField}>
            <span className={configStyles.label}>Start at</span>
            <select
              className={configStyles.select}
              value={props.startStage}
              onChange={(e) => {
                const step = startSteps.find((s) => s.stage === e.target.value);
                if (step) props.onSelectStartStage(step.stage);
              }}
            >
              {startSteps.map((step) => (
                <option key={step.stage} value={step.stage}>
                  {step.label}
                </option>
              ))}
            </select>
          </label>
          {props.isolatedOption}
          <button
            type="button"
            className={`${configStyles.button} ${configStyles.buttonPrimary}`}
            onClick={props.onStart}
            disabled={props.busy !== null || props.selectedSampleId === null || !props.hasGrader}
          >
            {props.busy === 'start' ? 'Opening...' : 'Open shell'}
          </button>
        </div>
      </section>
    );
  }

  const current = SHELL_STEPS.find((s) => s.stage === session.stage);
  const stepLog =
    session.stage === 'SETUP' ? props.imageLogs?.setup : session.stage === 'BUILD' ? props.imageLogs?.build : null;
  const hasStepLog = session.stage === 'SETUP' || session.stage === 'BUILD';
  const runActive = props.lastRun?.status === 'RUNNING' || props.lastRun?.status === 'QUEUED';

  return (
    <section className={configStyles.panel} aria-labelledby="shell-title">
      <div className={styles.panelHeader}>
        <div>
          <h2 id="shell-title" className={configStyles.sectionTitle}>
            Shell on {session.sampleName}
            {session.isolated && <span className={configStyles.tag}>Isolated</span>}
            {session.agentName && (
              <span className={configStyles.tag} title="Opened by a coding agent with this access token">
                agent: {session.agentName}
              </span>
            )}
          </h2>
          {ready && (
            <p className={`${configStyles.hint} ${styles.noMargin}`}>
              Ends after {session.idleMinutes} minutes idle, or in {sessionMinutesLeft(session, props.now)} minutes.
            </p>
          )}
        </div>
        <button type="button" className={configStyles.button} onClick={props.onEnd} disabled={props.busy !== null}>
          {props.busy === 'end' ? 'Ending...' : 'End shell'}
        </button>
      </div>

      {props.settingsStatus}

      {session.error && ready && (
        <div className={`${configStyles.callout} ${configStyles.calloutWarning}`} role="alert">
          {session.error}
        </div>
      )}

      <ol className={styles.stepper} aria-label="Steps">
        {SHELL_STEPS.map((step, index) => {
          const available = shellStepAvailable(session, step.stage);
          const isCurrent = step.stage === session.stage;
          return (
            <li key={step.stage} className={styles.stepItem}>
              <button
                type="button"
                className={`${styles.step} ${isCurrent ? styles.stepCurrent : ''}`}
                onClick={() => props.onChangeStage(step.stage)}
                disabled={!available || locked || (isCurrent && step.stage !== 'RUN')}
                aria-current={isCurrent ? 'step' : undefined}
                title={available ? step.hint : 'These settings have no command for this step'}
              >
                <span className={styles.stepNumber}>{index + 1}</span>
                <span className={styles.stepText}>
                  {step.label}
                  {!available && <span className={styles.stepNote}>Not used</span>}
                  {isCurrent && changing && <span className={styles.stepNote}>Switching...</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className={styles.stepBar}>
        <p className={`${configStyles.hint} ${styles.noMargin}`} role="status">
          {session.status === 'STARTING'
            ? `Starting the container at "${stepLabel(session.stage)}". The first time, its images may need building.`
            : changing
              ? `Moving to "${stepLabel(session.stage)}"...`
              : current?.hint}
        </p>
        <div className={styles.graderRow}>
          {hasStepLog && ready && (
            <button
              type="button"
              className={`${configStyles.button} ${styles.smallButton}`}
              onClick={() => {
                if (!showLog) props.onLoadImageLogs();
                setShowLog((s) => !s);
              }}
              aria-expanded={showLog}
            >
              {showLog ? 'Hide log' : session.stage === 'SETUP' ? 'Setup log' : 'Build log'}
            </button>
          )}
          <button
            type="button"
            className={`${configStyles.button} ${styles.smallButton}`}
            onClick={props.onReset}
            disabled={locked || runActive}
            title="Start this step over"
          >
            {props.busy === 'reset' ? 'Resetting...' : 'Reset step'}
          </button>
          <button
            type="button"
            className={`${configStyles.button} ${configStyles.buttonPrimary} ${styles.smallButton}`}
            onClick={() => props.onChangeStage('RUN')}
            disabled={locked || runActive}
          >
            {runActive ? 'Grader running...' : session.stage === 'RUN' ? 'Run grader again' : 'Run grader'}
          </button>
        </div>
      </div>

      {showLog && hasStepLog && (
        <div className={styles.stepLog}>
          {stepLog ? (
            <ImageLog title={session.stage === 'SETUP' ? 'Setup command log' : 'Build command log'} log={stepLog} />
          ) : (
            <p className={configStyles.hint}>{props.imageLogs ? 'No log for this step.' : 'Loading the log...'}</p>
          )}
        </div>
      )}

      {props.lastRun && (
        <div className={styles.lastRunBar}>
          <RunStatusPill status={props.lastRun.status} />
          <span className={configStyles.hint}>Grader run #{props.lastRun.id} in this shell</span>
          <button
            type="button"
            className={`${configStyles.button} ${styles.smallButton}`}
            onClick={() => setShowRun((s) => !s)}
            aria-expanded={showRun}
          >
            {showRun ? 'Hide run details' : 'Run details'}
          </button>
        </div>
      )}
      {showRun && props.runDetails && <div className={styles.shellRunDetails}>{props.runDetails}</div>}

      {session.isolated && (
        <div className={styles.shellContainers} role="group" aria-labelledby="shell-container-label">
          <span id="shell-container-label" className={configStyles.label}>
            Container
          </span>
          <div className={styles.shellContainerOptions}>
            {SHELL_CONTAINERS.map(({ container, label }) => {
              const available = container === 'GRADER' || hasStudentContainer(session);
              return (
                <DisabledReason key={container} reason={available ? null : 'Available at "Workspace laid out"'}>
                  <button
                    type="button"
                    className={`${styles.shellContainer} ${container === props.container ? styles.shellContainerActive : ''}`}
                    aria-pressed={container === props.container}
                    onClick={() => props.onSelectContainer(container)}
                    disabled={!available || !ready}
                  >
                    {label}
                  </button>
                </DisabledReason>
              );
            })}
          </div>
        </div>
      )}

      <div className={styles.shellTabs} role="tablist" aria-label="Terminals">
        {shown.map((terminal) => (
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
        <DisabledReason reason={ready && atTerminalLimit ? TIPS.terminalLimit(MAX_SHELL_TERMINALS) : null}>
          <button
            type="button"
            className={`${configStyles.button} ${styles.smallButton}`}
            onClick={props.onNewTerminal}
            disabled={!ready || atTerminalLimit}
          >
            New terminal
          </button>
        </DisabledReason>
      </div>

      {shown.length === 0 && (
        <p className={configStyles.hint}>{ready ? 'No terminals open.' : 'A terminal opens when the container is ready.'}</p>
      )}
      {
        // The other container's stay too, so switching back finds their output
        props.terminals.map((terminal) => (
          <div key={terminal.key} hidden={terminal.key !== props.activeTerminal}>
            {terminal.state === 'closed' && (
              <p className={configStyles.hint} role="status">
                {terminal.message ?? 'This terminal ended.'}{' '}
                {changing ? 'A new one opens when the step is ready.' : 'Open a new terminal to continue.'}
              </p>
            )}
            <ShellTerminalView
              connection={terminal.connection}
              visible={terminal.key === props.activeTerminal}
              label={terminal.label}
            />
          </div>
        ))
      }
      {session.isolated && (
        <p className={configStyles.hint}>
          {props.container === 'STUDENT' ? (
            <>
              Processes started here stop whenever a <code>submission</code> command finishes.
            </>
          ) : (
            <>
              Use the <code>submission</code> command to run student code.
            </>
          )}
        </p>
      )}
      <p className={configStyles.hint}>
        Only /workspace and /tmp are writable. Install packages via the setup command.
      </p>
    </section>
  );
}
