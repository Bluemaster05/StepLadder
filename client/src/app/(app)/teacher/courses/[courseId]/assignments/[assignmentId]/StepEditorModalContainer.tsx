'use client';

import { useState } from 'react';
import type { StepResponseDto } from '@/lib/api/steps.api';
import { ATTACHMENT_ACCEPT } from '@/lib/api/assignment-attachments.api';
import { useStepEditorForm } from '@/lib/hooks/useStepEditorForm';
import type { useAssignmentAttachments } from '@/lib/hooks/useAssignmentAttachments';
import { StepEditorModal, type AttachmentsState } from '@/app/components/assignment';
import { ZipBrowserModalContainer } from '@/app/(app)/ZipBrowserModalContainer';

interface StepEditorModalContainerProps {
  isOpen: boolean;
  onClose: () => void;
  /** A saved step to edit, or null for a new one. */
  step: StepResponseDto | null;
  assignmentId: number;
  nextOrder: number;
  onStepSaved: (step: StepResponseDto) => void;
  /** The assignment page's attachments, which the step's files and links are part of. */
  attachments: ReturnType<typeof useAssignmentAttachments>;
  /** Opens the delete confirmation for the saved step. */
  onRequestDelete: (step: { id: number; title: string }) => void;
  /** The delete confirmation is open on top of the editor. */
  isCovered: boolean;
}

const NO_ATTACHMENTS: AttachmentsState = {
  items: [],
  loading: false,
  error: null,
  uploadingNames: [],
  removingId: null,
  isAddingLink: false,
};

/**
 * Container for the step editor. Owning the form hook here keeps its state local to the
 * modal, so typing in it doesn't re-render the whole assignment page. The editor mounts
 * when it opens, so each open starts from the step as saved.
 */
export function StepEditorModalContainer(props: StepEditorModalContainerProps) {
  if (!props.isOpen) return null;
  return <StepEditorSession key={props.step?.id ?? 'new'} {...props} />;
}

function StepEditorSession({
  onClose,
  step,
  assignmentId,
  nextOrder,
  onStepSaved,
  attachments,
  onRequestDelete,
  isCovered,
}: StepEditorModalContainerProps) {
  const form = useStepEditorForm({
    step,
    assignmentId,
    nextOrder,
    onSaved: onStepSaved,
    onClose,
  });

  const [isBrowsingTestSuite, setIsBrowsingTestSuite] = useState(false);

  // Files and links belong to a saved step, so a new one is saved as a draft first
  const savedStepId = async () => form.stepId ?? (await form.saveDraft());

  return (
    <>
      <StepEditorModal
        isOpen
        form={form}
        isCovered={isCovered || isBrowsingTestSuite}
        onBrowseTestSuite={form.stepId === null ? undefined : () => setIsBrowsingTestSuite(true)}
        onDelete={() => {
          if (form.stepId !== null) {
            onRequestDelete({ id: form.stepId, title: form.title.trim() || `Step ${form.order}` });
          }
        }}
        attachments={form.stepId === null ? NO_ATTACHMENTS : attachments.forPlace(form.stepId)}
        manageAttachments={{
          accept: ATTACHMENT_ACCEPT,
          onUpload: async (files) => {
            const id = await savedStepId();
            if (id !== null) await attachments.upload(files, id);
          },
          onAddLink: async (link) => {
            const id = await savedStepId();
            return id !== null && (await attachments.addLink(link, id));
          },
          onRemove: (attachment) => {
            if (window.confirm(`Remove ${attachment.fileName} from this step?`)) {
              void attachments.remove(attachment);
            }
          },
        }}
      />
      {/* After the editor, so it shows on top of it */}
      {isBrowsingTestSuite && form.stepId !== null && (
        <ZipBrowserModalContainer
          title="Test suite"
          source={{ kind: 'grader', stepId: form.stepId, canEdit: true }}
          onClose={() => setIsBrowsingTestSuite(false)}
          onSaved={form.onTestSuiteChanged}
        />
      )}
    </>
  );
}
