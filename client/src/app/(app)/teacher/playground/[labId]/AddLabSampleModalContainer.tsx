'use client';

import { AddLabSampleModal } from '@/app/components/playground';
import { useAddLabSample } from '@/lib/hooks/useAddLabSample';

export function AddLabSampleModalContainer({
  labId,
  isOpen,
  onClose,
  onAdded,
}: {
  labId: number;
  isOpen: boolean;
  onClose: () => void;
  onAdded: () => void;
}) {
  const form = useAddLabSample(labId, onAdded);
  return (
    <AddLabSampleModal
      isOpen={isOpen}
      onClose={() => {
        form.reset();
        onClose();
      }}
      form={form}
    />
  );
}
