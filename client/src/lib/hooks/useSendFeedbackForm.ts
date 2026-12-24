'use client';

import { useCallback, useState } from 'react';
import { sendUserFeedback } from '@/lib/api/user-feedback.api';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import type { FeedbackType, SendFeedbackFormState } from '@/app/components/user-feedback/types';

/** The Send feedback form: what kind it is, the message, and sending it. */
export function useSendFeedbackForm(): SendFeedbackFormState {
  const [type, setType] = useState<FeedbackType | null>(null);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const trimmed = message.trim();
  const canSubmit = type !== null && trimmed !== '' && !submitting;

  const onSubmit = useCallback(async () => {
    if (type === null || trimmed === '' || submitting) return;
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const res = await sendUserFeedback({ type, message: trimmed });
      if (res.success) {
        setSent(true);
        setType(null);
        setMessage('');
      } else {
        setErrorMessage(res.error.message);
      }
    } catch {
      setErrorMessage(SERVER_UNREACHABLE_MESSAGE);
    }
    setSubmitting(false);
  }, [type, trimmed, submitting]);

  const onSendAnother = useCallback(() => setSent(false), []);

  return {
    type,
    setType,
    message,
    setMessage,
    canSubmit,
    submitting,
    errorMessage,
    sent,
    onSubmit,
    onSendAnother,
  };
}
