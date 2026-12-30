'use client';

import { CheckConfirmationsPanel } from '@/app/components/grader-configs';
import { useCheckConfirmations } from '@/lib/hooks/useCheckConfirmations';

/** Mounted only for platform admins and viewers: nobody else may load the list. */
export function CheckConfirmationsContainer() {
  return <CheckConfirmationsPanel {...useCheckConfirmations()} />;
}
