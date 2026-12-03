'use client';

import { ReplaceLabSampleModal, type LabSampleDto } from '@/app/components/playground';
import { useReplaceLabSample } from '@/lib/hooks/useReplaceLabSample';

function ReplaceForm({
  labId,
  sample,
  onClose,
  onReplaced,
}: {
  labId: number;
  sample: LabSampleDto;
  onClose: () => void;
  onReplaced: () => void;
}) {
  const form = useReplaceLabSample(labId, sample, onReplaced);
  return (
    <ReplaceLabSampleModal
      sample={sample}
      onClose={() => {
        form.reset();
        onClose();
      }}
      form={form}
    />
  );
}

export function ReplaceLabSampleModalContainer({
  labId,
  sample,
  onClose,
  onReplaced,
}: {
  labId: number;
  /** The sample to replace; nothing shows when null. */
  sample: LabSampleDto | null;
  onClose: () => void;
  onReplaced: () => void;
}) {
  if (!sample) return null;
  // A fresh form for each sample, starting from its own text
  return <ReplaceForm key={sample.id} labId={labId} sample={sample} onClose={onClose} onReplaced={onReplaced} />;
}
