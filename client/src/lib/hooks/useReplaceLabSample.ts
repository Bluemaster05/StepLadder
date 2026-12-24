'use client';

import { useCallback, useState } from 'react';
import { replaceLabSampleFile, updateLabSample, type LabSampleDto } from '@/lib/api/labs.api';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import type { ReplaceLabSampleForm } from '@/app/components/playground/ReplaceLabSampleModal';

/**
 * Form state for replacing a sample's contents: a new upload for a zip or file sample, new text
 * for a text sample. The name, expected score and runs stay. Calls onReplaced after a save.
 */
export function useReplaceLabSample(
  labId: number,
  sample: LabSampleDto | null,
  onReplaced: () => void
): ReplaceLabSampleForm & { reset: () => void } {
  // Starts from the sample's current text; the container remounts this per sample (key)
  const [file, setFile] = useState<File | null>(null);
  const [textContent, setTextContent] = useState(sample?.textContent ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = useCallback(() => {
    setFile(null);
    setError(null);
  }, []);

  const isText = sample?.kind === 'TEXT';
  const canSubmit = sample !== null && (isText ? textContent !== (sample.textContent ?? '') : file !== null);

  const onSubmit = useCallback(async () => {
    if (!sample || !canSubmit) return;
    setSaving(true);
    setError(null);
    try {
      const res =
        sample.kind === 'TEXT'
          ? await updateLabSample(labId, sample.id, { textContent })
          : file
            ? await replaceLabSampleFile(labId, sample.id, file)
            : null;
      if (!res) return;
      if (!res.success) {
        setError(res.error.message);
        return;
      }
      reset();
      onReplaced();
    } catch {
      setError(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setSaving(false);
    }
  }, [sample, canSubmit, labId, textContent, file, reset, onReplaced]);

  return {
    file,
    textContent,
    onFileChange: setFile,
    onTextChange: setTextContent,
    onSubmit: () => void onSubmit(),
    saving,
    error,
    canSubmit,
    reset,
  };
}
