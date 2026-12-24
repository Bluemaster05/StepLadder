'use client';

import type { ReactNode } from 'react';
import { Tooltip } from './Tooltip';
import styles from './tooltip.module.css';

export interface TipTextProps {
  tip: ReactNode;
  className?: string;
  /** Off inside a link or button, which can't hold another tab stop; the tip is then hover only */
  focusable?: boolean;
  children: ReactNode;
}

/** A word or tag that explains itself, marked with a dotted underline. */
export function TipText({ tip, className = '', focusable = true, children }: TipTextProps) {
  return (
    <Tooltip content={tip} openOnTap={focusable}>
      <span className={`${styles.tipText} ${className}`} tabIndex={focusable ? 0 : undefined}>
        {children}
      </span>
    </Tooltip>
  );
}
