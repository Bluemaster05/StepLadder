'use client';

import { GuardedContent } from '@/app/components/guarded-content';
import { useRequirePlatformViewer } from '@/lib/hooks/useRequirePlatformAccess';
import { useRequireUserFeedback } from '@/lib/hooks/useRequireUserFeedback';

/** For platform admins and viewers, and only on servers that collect feedback. */
export default function AdminFeedbackLayout({ children }: { children: React.ReactNode }) {
  const status = useRequirePlatformViewer();
  const isCollected = useRequireUserFeedback();
  return <GuardedContent status={status}>{isCollected ? children : null}</GuardedContent>;
}
