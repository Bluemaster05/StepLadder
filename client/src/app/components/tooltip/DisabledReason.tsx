'use client';

import type { ReactNode } from 'react';
import { Tooltip } from './Tooltip';
import styles from './tooltip.module.css';

export interface DisabledReasonProps {
  /** Why the control inside is disabled; null while it can be used */
  reason: string | null;
  /** Fills the row, for form fields */
  block?: boolean;
  children: ReactNode;
}

/** Says why a control is disabled. Disabled controls get no hover or focus, so this wrapper takes both for them. */
export function DisabledReason({ reason, block = false, children }: DisabledReasonProps) {
  const isBlocked = reason !== null;
  return (
    <Tooltip content={reason} openOnTap={isBlocked}>
      <span
        className={`${styles.reason} ${block ? styles.reasonBlock : ''} ${isBlocked ? styles.reasonActive : ''}`}
        tabIndex={isBlocked ? 0 : undefined}
      >
        {children}
      </span>
    </Tooltip>
  );
}
