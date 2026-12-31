'use client';

import { useCallback, useMemo, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import playgroundStyles from '@/app/components/playground/playground.module.css';
import {
  AgentActivityView,
  IsolatedOption,
  LabConfigView,
  LabRunnerView,
  LabSamplesPanel,
  LabShellPanel,
  LabView,
  SaveToStepModal,
  SettingsStatus,
  compareSettings,
  isLabRunActive,
  isLabViewTab,
  labRunHref,
  labTabHref,
  type LabDto,
  type LabViewTab,
} from '@/app/components/playground';
import { useLab } from '@/lib/hooks/useLab';
import { useLabShell } from '@/lib/hooks/useLabShell';
import { useLabRunner } from '@/lib/hooks/useLabRunner';
import { useRunDetail } from '@/lib/hooks/useRunDetail';
import { useAgentActivity } from '@/lib/hooks/useAgentActivity';
import { useSaveLabToStep } from '@/lib/hooks/useSaveLabToStep';
import type { AgentToolCallDto } from '@/lib/api/agent-access.api';
import { agentAccessHref } from '@/app/components/agent-access';
import { labSampleFileUrl } from '@/lib/api/labs.api';
import { AddLabSampleModalContainer } from './AddLabSampleModalContainer';
import { ReplaceLabSampleModalContainer } from './ReplaceLabSampleModalContainer';
import { RunDetailContainer } from './RunDetailContainer';
import { PageSnackbar, Snackbar } from '@/app/components/snackbar';

/** Agent tools whose success changes the lab: its settings, grader, samples or runs. */
const LAB_CHANGING_TOOLS = new Set([
  'update_lab',
  'push_grader',
  'upload grader',
  'add_text_sample',
  'update_sample',
  'delete_sample',
  'upload sample',
  'run_samples',
  'change_stage',
  'reset_shell',
]);
/** Agent tools that open, move or close a shell. */
const SHELL_TOOLS = new Set(['start_shell', 'change_stage', 'reset_shell', 'end_shell']);

export default function TeacherLabPage() {
  const params = useParams();
  const labId = Number(params?.labId);
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab');
  const tab: LabViewTab = isLabViewTab(tabParam) ? tabParam : 'config';
  const runParam = Number(searchParams.get('run'));
  const urlRunId = Number.isInteger(runParam) && runParam > 0 ? runParam : null;

  const go = useCallback(
    (nextTab: LabViewTab, runId: number | null) => router.replace(labTabHref(labId, nextTab, runId), { scroll: false }),
    [router, labId]
  );

  // The lab as last saved here, to tell an open shell it's on older settings
  const [savedLab, setSavedLab] = useState<LabDto | null>(null);
  const [dismissedSave, setDismissedSave] = useState<string | null>(null);
  // The sample whose file or text is being replaced
  const [replaceSampleId, setReplaceSampleId] = useState<number | null>(null);
  const lab = useLab(labId, setSavedLab);
  const samples = useMemo(() => lab.lab?.samples ?? [], [lab.lab]);
  const sampleIds = useMemo(() => samples.map((s) => s.id), [samples]);

  const { reload } = lab;
  const onShellRun = useCallback(() => void reload(), [reload]);
  const shell = useLabShell(labId, sampleIds, onShellRun, lab.isolated);
  const shellRun = useRunDetail(labId, shell.session?.lastRunId ?? null);

  const setUrlRunId = useCallback((runId: number | null) => go('runner', runId), [go]);
  const runner = useLabRunner(labId, samples, urlRunId, setUrlRunId, lab.onRun);
  // Saving to a step can point the lab at a new config
  const saveToStep = useSaveLabToStep(lab.lab, onShellRun);

  // When a coding agent changes the lab, show the change here too
  const [agentChangedSettings, setAgentChangedSettings] = useState(false);
  const { isDirty } = lab;
  const refreshShell = shell.refresh;
  const onAgentFinished = useCallback(
    (calls: AgentToolCallDto[]) => {
      const done = calls.filter((call) => call.ok);
      if (done.some((call) => LAB_CHANGING_TOOLS.has(call.tool))) void reload();
      if (done.some((call) => SHELL_TOOLS.has(call.tool))) void refreshShell();
      // Unsaved edits are never overwritten; say the agent changed the saved settings
      if (isDirty && done.some((call) => call.tool === 'update_lab')) setAgentChangedSettings(true);
    },
    [reload, refreshShell, isDirty]
  );
  const agent = useAgentActivity(labId, onAgentFinished);

  const current = lab.lab?.activeConfig ?? null;
  const currentGrader = lab.lab?.graderFileName ?? null;
  const shellComparison = shell.session
    ? compareSettings(shell.session.configSnapshot, shell.session.graderFileName, current, currentGrader)
    : null;
  const runComparison = runner.detail.run
    ? compareSettings(runner.detail.run.configSnapshot, runner.detail.run.graderFileName, current, currentGrader)
    : null;

  // After a save that changes what an open shell runs with
  const savedComparison =
    savedLab && shell.isOpen && shell.session
      ? compareSettings(
          shell.session.configSnapshot,
          shell.session.graderFileName,
          savedLab.activeConfig,
          savedLab.graderFileName
        )
      : null;
  const showSnackbar = !!savedComparison?.changed && dismissedSave !== savedLab?.updatedAt;

  const isolatedOption = (className?: string) => (
    <IsolatedOption
      isolated={lab.isolated}
      onChange={lab.onIsolatedChange}
      saving={lab.savingIsolated}
      className={className}
    />
  );

  const restartButton = (
    <button
      type="button"
      className={`${configStyles.button} ${configStyles.buttonPrimary}`}
      onClick={shell.onRestartOnLatest}
      disabled={shell.busy !== null}
    >
      {shell.busy === 'restart' ? 'Restarting...' : 'Restart on latest'}
    </button>
  );
  const runAgain = (label: string) =>
    runner.detail.run && (
      <button
        type="button"
        className={`${configStyles.button} ${configStyles.buttonPrimary}`}
        onClick={() => runner.detail.run && runner.onRun([runner.detail.run.sampleId], runner.detail.run.isolated)}
        disabled={lab.starting || lab.saving || isLabRunActive(runner.detail.run) || !lab.lab?.hasGrader}
        title="Run this sample again with the lab's current settings"
      >
        {lab.starting ? 'Starting...' : label}
      </button>
    );

  return (
    <LabView
      lab={agent.gone ? null : lab.lab}
      loading={lab.loading && !agent.gone}
      loadError={
        agent.gone
          ? lab.lab
            ? 'This lab was deleted. Unsaved changes cannot be saved.'
            : 'Lab not found.'
          : lab.loadError
      }
      onRetry={agent.gone ? undefined : lab.onRetryLoad}
      tab={tab}
      onTabChange={(next) => go(next, next === 'runner' ? urlRunId : null)}
      configDirty={lab.isDirty}
      shellOpen={shell.isOpen}
      runnerActive={samples.some((s) => isLabRunActive(s.latestRun))}
      agentActive={agent.running}
      agentsHref={agentAccessHref(labId)}
      config={
        lab.lab &&
        lab.draft && (
          <LabConfigView
            lab={lab.lab}
            limits={lab.limits}
            draft={lab.draft}
            onConfigChange={lab.onConfigChange}
            onBuildCommandChange={lab.onBuildCommandChange}
            onPointsChange={lab.onPointsChange}
            activeTab={lab.activeTab}
            onTabChange={lab.onTabChange}
            isDirty={lab.isDirty}
            saving={lab.saving}
            onSave={lab.onSave}
            onDiscard={lab.onDiscard}
            onUploadGrader={lab.onUploadGrader}
            uploadingGrader={lab.uploadingGrader}
            graderUrl={lab.graderUrl}
            onCheck={lab.onCheck}
            checking={lab.checking}
            starting={lab.starting}
            onConfirmCheck={lab.onConfirmCheck}
            confirmingCheck={lab.confirmingCheck}
            runHref={lab.runHref}
            isolated={lab.isolated}
            isolatedOption={isolatedOption(playgroundStyles.isolatedOption)}
            onSaveAsConfig={lab.onSaveAsConfig}
            onUpdateSourceConfig={lab.onUpdateSourceConfig}
            savingConfig={lab.savingConfig}
            onSaveToStep={() => void saveToStep.open()}
          />
        )
      }
      shell={
        lab.lab && (
          <LabShellPanel
            shellEnabled={shell.shellEnabled}
            hasGrader={lab.lab.hasGrader}
            samples={samples}
            selectedSampleId={shell.selectedSampleId}
            onSelectSample={shell.onSelectSample}
            startStage={shell.startStage}
            onSelectStartStage={shell.onSelectStartStage}
            isolatedOption={isolatedOption(playgroundStyles.shellIsolatedOption)}
            labSteps={{ setup: !!current?.setupCommand, build: !!current?.buildCommand }}
            session={shell.session}
            now={shell.now}
            busy={shell.busy}
            settingsStatus={
              shell.isOpen && (
                <SettingsStatus comparison={shellComparison} subject="This shell" action={restartButton} />
              )
            }
            imageLogs={shell.imageLogs}
            onLoadImageLogs={shell.onLoadImageLogs}
            lastRun={shellRun.run}
            runDetails={
              shellRun.run && (
                <RunDetailContainer
                  key={shellRun.run.id}
                  labId={labId}
                  run={shellRun.run}
                  liveOutput={shellRun.liveOutput}
                  totalPoints={lab.lab.totalPoints}
                  expectedScore={samples.find((s) => s.id === shellRun.run?.sampleId)?.expectedScore ?? null}
                  actions={
                    <a
                      href={labRunHref(labId, shellRun.run.id)}
                      className={configStyles.button}
                      onClick={(e) => {
                        e.preventDefault();
                        if (shellRun.run) go('runner', shellRun.run.id);
                      }}
                    >
                      Open in Runner
                    </a>
                  }
                />
              )
            }
            terminals={shell.terminals}
            container={shell.container}
            onSelectContainer={shell.onSelectContainer}
            activeTerminal={shell.activeTerminal}
            onSelectTerminal={shell.onSelectTerminal}
            onNewTerminal={shell.onNewTerminal}
            onCloseTerminal={shell.onCloseTerminal}
            onStart={shell.onStart}
            onChangeStage={shell.onChangeStage}
            onReset={shell.onReset}
            onEnd={shell.onEnd}
          />
        )
      }
      runner={
        lab.lab && (
          <LabRunnerView
            sandboxRunning={lab.lab?.sandboxRunning ?? true}
            samplesPanel={
              <LabSamplesPanel
                samples={samples}
                totalPoints={lab.lab.totalPoints}
                hasGrader={lab.lab.hasGrader}
                runHref={(runId) => labRunHref(labId, runId)}
                onRun={runner.onRun}
                isolatedOption={isolatedOption(playgroundStyles.isolatedOption)}
                starting={lab.starting || lab.saving}
                onAddSample={lab.onOpenAddSample}
                onDeleteSample={lab.onDeleteSample}
                sampleDownloadHref={(sampleId) => labSampleFileUrl(labId, sampleId)}
                onReplaceSample={setReplaceSampleId}
                busySampleId={lab.busySampleId}
                selectedSampleId={runner.sampleId}
                onSelectSample={runner.onSelectSample}
              />
            }
            sampleName={runner.sample?.name ?? null}
            runs={runner.runs}
            selectedRunId={runner.runId}
            onSelectRun={runner.onSelectRun}
            detailLoading={runner.detail.loading}
            detailError={runner.detail.error}
            onRetryDetail={runner.detail.onRetry}
            detail={
              runner.detail.run && (
                <RunDetailContainer
                  key={runner.detail.run.id}
                  labId={labId}
                  run={runner.detail.run}
                  liveOutput={runner.detail.liveOutput}
                  totalPoints={lab.lab.totalPoints}
                  expectedScore={runner.sample?.expectedScore ?? null}
                  settingsStatus={
                    <SettingsStatus
                      comparison={runComparison}
                      subject="This run"
                      action={runAgain('Run again on latest')}
                    />
                  }
                  actions={runAgain('Run again')}
                />
              )
            }
          />
        )
      }
      agent={
        <AgentActivityView
          calls={agent.calls}
          loading={agent.loading}
          error={agent.error}
          agentsHref={agentAccessHref(labId)}
          hasOlder={agent.hasOlder}
          loadingOlder={agent.loadingOlder}
          onLoadOlder={agent.onLoadOlder}
        />
      }
      snackbar={
        <PageSnackbar>
          {agentChangedSettings && lab.isDirty ? (
            <Snackbar
              message="Your coding agent changed this lab's settings. Your unsaved edits are kept."
              action={{
                label: "Load the agent's settings",
                onClick: () => {
                  lab.onDiscard();
                  setAgentChangedSettings(false);
                },
              }}
              onDismiss={() => setAgentChangedSettings(false)}
            />
          ) : (
            showSnackbar && (
              <Snackbar
                message="Settings saved. Restart the open shell to apply them."
                action={{
                  label: shell.busy === 'restart' ? 'Restarting...' : 'Restart shell',
                  onClick: shell.onRestartOnLatest,
                  disabled: shell.busy !== null,
                }}
                onDismiss={() => setDismissedSave(savedLab?.updatedAt ?? null)}
              />
            )
          )}
        </PageSnackbar>
      }
      addSampleModal={
        <>
          <SaveToStepModal
            isOpen={saveToStep.isOpen}
            onClose={saveToStep.close}
            form={saveToStep}
            assignmentHref={(courseId, assignmentId) => `/teacher/courses/${courseId}/assignments/${assignmentId}`}
          />
          <AddLabSampleModalContainer
            labId={labId}
            isOpen={lab.isAddSampleOpen}
            onClose={lab.onCloseAddSample}
            onAdded={() => {
              lab.onCloseAddSample();
              void lab.reload();
            }}
          />
          <ReplaceLabSampleModalContainer
            labId={labId}
            sample={samples.find((s) => s.id === replaceSampleId) ?? null}
            onClose={() => setReplaceSampleId(null)}
            onReplaced={() => {
              setReplaceSampleId(null);
              void lab.reload();
            }}
          />
        </>
      }
    />
  );
}
