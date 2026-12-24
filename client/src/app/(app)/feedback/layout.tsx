'use client';

import { useRequireUserFeedback } from '@/lib/hooks/useRequireUserFeedback';

/** The form is only there on servers that collect feedback (USER_FEEDBACK_ENABLED). */
export default function FeedbackLayout({ children }: { children: React.ReactNode }) {
  const allowed = useRequireUserFeedback();
  return allowed ? children : null;
}
