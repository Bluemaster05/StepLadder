'use client';

import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Snackbar } from './Snackbar';
import type { SnackbarItem } from './types';
import styles from './snackbar.module.css';

const PAGE_SLOT_ID = 'page-snackbars';
/** More than this would cover the page, so older ones fold away until they're asked for. */
const MAX_SHOWN = 3;

export interface SnackbarStackProps {
  items: SnackbarItem[];
  onDismiss: (key: string) => void;
  onDismissAll: () => void;
}

/**
 * The older snackbars that fold away. Ones that go away by themselves stay up for their time,
 * and ones that offer a way out (sign in) stay in reach.
 */
function foldedKeys(items: SnackbarItem[]): Set<string> {
  const lasting = items.filter((item) => item.durationMs === null);
  const foldable = lasting.filter((item) => !item.action);
  return new Set(foldable.slice(0, Math.max(0, lasting.length - MAX_SHOWN)).map((item) => item.key));
}

/** Every snackbar on screen, newest at the bottom, over the page and any dialog. */
export function SnackbarStack({ items, onDismiss, onDismissAll }: SnackbarStackProps) {
  const [expanded, setExpanded] = useState(false);
  const folded = foldedKeys(items);
  // The next pile starts folded again
  if (expanded && folded.size === 0) setExpanded(false);
  const shown = expanded ? items : items.filter((item) => !folded.has(item.key));

  return (
    <div className={styles.stack}>
      <div id={PAGE_SLOT_ID} className={styles.pageSlot} />
      {folded.size > 0 && (
        <div className={styles.foldBar}>
          <button
            type="button"
            className={styles.action}
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? 'Show fewer' : `Show ${folded.size} more`}
          </button>
          <button type="button" className={styles.action} onClick={onDismissAll}>
            Dismiss all
          </button>
        </div>
      )}
      {shown.map((item) => (
        <StackedSnackbar key={`${item.key} ${item.version}`} item={item} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

function StackedSnackbar({ item, onDismiss }: { item: SnackbarItem; onDismiss: (key: string) => void }) {
  const { key, action, message, details, tone, durationMs } = item;
  const dismiss = () => onDismiss(key);
  return (
    <Snackbar
      message={message}
      details={details}
      tone={tone}
      durationMs={durationMs}
      onDismiss={dismiss}
      action={
        action && {
          ...action,
          // Acting on it is done with it
          onClick: () => {
            dismiss();
            action.onClick?.();
          },
        }
      }
    />
  );
}

/**
 * Puts a snackbar the page renders itself (one that follows the page's state) in the stack
 * with the others, so they don't cover each other.
 */
export function PageSnackbar({ children }: { children: ReactNode }) {
  if (typeof document === 'undefined') return null;
  const slot = document.getElementById(PAGE_SLOT_ID);
  return slot ? createPortal(children, slot) : children;
}
