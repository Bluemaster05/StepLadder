'use client';

import { SendFeedbackView } from '@/app/components/user-feedback';
import { useSendFeedbackForm } from '@/lib/hooks/useSendFeedbackForm';

/** Anyone signed in: send feedback about StepLadder. */
export default function SendFeedbackPage() {
  const form = useSendFeedbackForm();
  return <SendFeedbackView form={form} />;
}
