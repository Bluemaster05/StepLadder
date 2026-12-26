'use client';

import { useSettleBeforePaint } from '@/lib/hooks/useSettleBeforePaint';

/** Its own component, so that only it renders again, not the whole layout. */
export function SettleBeforePaint({ pathname }: { pathname: string }) {
  useSettleBeforePaint(pathname);
  return null;
}
