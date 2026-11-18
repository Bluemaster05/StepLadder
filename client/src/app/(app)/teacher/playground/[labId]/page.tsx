'use client';

import { useCallback } from 'react';
import { useParams } from 'next/navigation';
import { LabView } from '@/app/components/playground';
import { useLab } from '@/lib/hooks/useLab';
import { AddLabSampleModalContainer } from './AddLabSampleModalContainer';
import { LabShellContainer } from './LabShellContainer';

export default function TeacherLabPage() {
  const params = useParams();
  const labId = Number(params?.labId);
  const lab = useLab(labId);
  const { reload } = lab;
  const onShellRun = useCallback(() => {
    void reload();
  }, [reload]);

  return (
    <LabView
      lab={lab.lab}
      loading={lab.loading}
      loadError={lab.loadError}
      limits={lab.limits}
      draft={lab.draft}
      onConfigChange={lab.onConfigChange}
      onBuildCommandChange={lab.onBuildCommandChange}
      onPointsChange={lab.onPointsChange}
      activeTab={lab.activeTab}
      onTabChange={lab.onTabChange}
      isDirty={lab.isDirty}
      saving={lab.saving}
      saveErrors={lab.saveErrors}
      onSave={lab.onSave}
      onDiscard={lab.onDiscard}
      onUploadGrader={lab.onUploadGrader}
      uploadingGrader={lab.uploadingGrader}
      graderError={lab.graderError}
      graderUrl={lab.graderUrl}
      runHref={lab.runHref}
      onRun={lab.onRun}
      starting={lab.starting}
      runError={lab.runError}
      onAddSample={lab.onOpenAddSample}
      onDeleteSample={lab.onDeleteSample}
      busySampleId={lab.busySampleId}
      onSaveAsConfig={lab.onSaveAsConfig}
      onUpdateSourceConfig={lab.onUpdateSourceConfig}
      savingConfig={lab.savingConfig}
      configMessage={lab.configMessage}
      savedConfigHref={lab.savedConfigHref}
      shellPanel={
        lab.lab && (
          <LabShellContainer
            labId={labId}
            samples={lab.lab.samples}
            hasGrader={lab.lab.hasGrader}
            runHref={lab.runHref}
            onRunStarted={onShellRun}
          />
        )
      }
      addSampleModal={
        <AddLabSampleModalContainer
          labId={labId}
          isOpen={lab.isAddSampleOpen}
          onClose={lab.onCloseAddSample}
          onAdded={() => {
            lab.onCloseAddSample();
            void lab.reload();
          }}
        />
      }
    />
  );
}
