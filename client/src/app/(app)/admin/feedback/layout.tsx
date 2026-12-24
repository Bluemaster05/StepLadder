'use client';

import { useRequireUserFeedback } from '@/lib/hooks/useRequireUserFeedback';

/** Only on servers that collect feedback. The /admin layout already checks for a platform admin. */
export default function AdminFeedbackLayout({ children }: { children: React.ReactNode }) {
  const allowed = useRequireUserFeedback();
  return allowed ? children : null;
}
