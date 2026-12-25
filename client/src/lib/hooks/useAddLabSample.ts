'use client';

import { useCallback, useState } from 'react';
import { addLabSample, type LabSampleKind } from '@/lib/api/labs.api';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import type { AddLabSampleForm } from '@/app/components/playground/AddLabSampleModal';

/** Form state for adding a sample to a lab. Calls onAdded, then clears, after a sample is added. */
export function useAddLabSample(labId: number, onAdded: () => void): AddLabSampleForm & { reset: () => void } {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<LabSampleKind>('ZIP');
  const [file, setFile] = useState<File | null>(null);
  const [textContent, setTextContent] = useState('');
  const [expectedScore, setExpectedScore] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = useCallback(() => {
    setName('');
    setKind('ZIP');
    setFile(null);
    setTextContent('');
    setExpectedScore('');
    setError(null);
  }, []);

  const expected = expectedScore.trim() === '' ? null : Number(expectedScore);
  const canSubmit =
    name.trim() !== '' &&
    (kind === 'TEXT' || file !== null) &&
    (expected === null || (Number.isFinite(expected) && expected >= 0));

  const onSubmit = useCallback(async () => {
    if (!canSubmit) return;
    setSaving(true);
    setError(null);
    try {
      const res = await addLabSample(labId, {
        name: name.trim(),
        kind,
        file,
        textContent,
        expectedScore: expected,
      });
      if (!res.success) {
        setError(res.error.message);
        return;
      }
      reset();
      onAdded();
    } catch {
      setError(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setSaving(false);
    }
  }, [canSubmit, labId, name, kind, file, textContent, expected, reset, onAdded]);

  return {
    name,
    kind,
    file,
    textContent,
    expectedScore,
    onNameChange: setName,
    onKindChange: setKind,
    onFileChange: setFile,
    onTextChange: setTextContent,
    onExpectedScoreChange: setExpectedScore,
    onSubmit: () => void onSubmit(),
    saving,
    error,
    canSubmit,
    reset,
  };
}
