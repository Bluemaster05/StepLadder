'use client';

import { useState, type ReactNode } from 'react';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import type { SettingsComparison } from './types';
import styles from './playground.module.css';

export interface SettingsStatusProps {
  /** Null when either side's settings aren't known. */
  comparison: SettingsComparison | null;
  /** What used the settings, as the column heading says it: "This run", "This shell". */
  subject: string;
  /** Shown when the settings are older, e.g. "Run again on latest". */
  action?: ReactNode;
}

/**
 * Whether a run or shell is on the lab's current settings, with all of its settings next to
 * the current ones (changed rows marked) a click away.
 */
export function SettingsStatus({ comparison, subject, action }: SettingsStatusProps) {
  // UI-only: whether the side-by-side table is open
  const [open, setOpen] = useState(false);
  if (!comparison) return null;
  const changedCount = comparison.rows.filter((r) => r.changed).length;

  return (
    <div className={`${styles.settingsStatus} ${comparison.changed ? styles.settingsStatusStale : ''}`}>
      <div className={styles.settingsStatusRow}>
        <span className={styles.settingsStatusText}>
          {comparison.changed ? (
            <>
              <strong>On older settings.</strong> {changedCount} {changedCount === 1 ? 'setting differs' : 'settings differ'}{' '}
              from the lab&apos;s current ones.
            </>
          ) : (
            "On the lab's current settings."
          )}
        </span>
        <button
          type="button"
          className={`${configStyles.button} ${styles.smallButton}`}
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
        >
          {open ? 'Hide settings' : comparison.changed ? 'Compare' : 'View settings'}
        </button>
        {comparison.changed && action}
      </div>
      {open && (
        <div className={styles.compareScroll}>
          <table className={styles.compareTable}>
            <thead>
              <tr>
                <th scope="col">Setting</th>
                <th scope="col">{subject}</th>
                <th scope="col">Current</th>
              </tr>
            </thead>
            <tbody>
              {comparison.rows.map((row) => (
                <tr key={row.label} className={row.changed ? styles.compareChanged : undefined}>
                  <th scope="row">
                    {row.label}
                    {row.changed && <span className={styles.visuallyHidden}> (changed)</span>}
                  </th>
                  <td className={styles.compareValue}>{row.used || '—'}</td>
                  <td className={styles.compareValue}>{row.current || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
