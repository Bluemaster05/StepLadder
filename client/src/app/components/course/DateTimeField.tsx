'use client';

import { useRef } from 'react';
import styles from './CreateAssignmentModal.module.css';

export interface DateTimeFieldProps {
  id: string;
  label: string;
  /** In the datetime-local format; empty when no date is set */
  value: string;
  onChange: (value: string) => void;
  /** What the picker starts from when no date is set */
  defaultValue: () => string;
  /** Adjusts a value picked in the browser's date picker, e.g. to default its time */
  adjust?: (picked: string, previous: string) => string;
  emptyText: string;
  clearLabel: string;
}

function formatDisplay(value: string): string {
  return new Date(value).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** A date and time picked from a button, shown as text with a way to clear it. */
export function DateTimeField({
  id,
  label,
  value,
  onChange,
  defaultValue,
  adjust = (picked) => picked,
  emptyText,
  clearLabel,
}: DateTimeFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const openPicker = () => {
    const input = inputRef.current;
    if (!input) return;
    const start = value ? adjust(value, '') : defaultValue();
    if (start !== value) {
      // The picker opens before React updates the input
      input.value = start;
      onChange(start);
    }
    try {
      input.showPicker();
    } catch {
      input.focus();
    }
  };

  return (
    <div className={styles.dateSection}>
      <label className={styles.sectionLabel} htmlFor={id}>
        {label}
      </label>
      <div className={styles.dueDateControls}>
        <button type="button" className={styles.datePickerButton} onClick={openPicker}>
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
            <line x1="16" y1="2" x2="16" y2="6" />
            <line x1="8" y1="2" x2="8" y2="6" />
            <line x1="3" y1="10" x2="21" y2="10" />
          </svg>
          {value ? 'Change Date' : 'Pick Date'}
        </button>

        <input
          ref={inputRef}
          id={id}
          type="datetime-local"
          className={styles.hiddenDateInput}
          value={value}
          onChange={(e) => onChange(e.target.value && adjust(e.target.value, value))}
        />

        {value ? (
          <div
            className={styles.dateDisplay}
            onClick={openPicker}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') openPicker();
            }}
            title="Click to modify date"
          >
            <span>{formatDisplay(value)}</span>
            <button
              type="button"
              className={styles.clearDateButton}
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              onKeyDown={(e) => e.stopPropagation()}
              title="Clear date"
              aria-label={clearLabel}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        ) : (
          <span className={styles.noDateText}>{emptyText}</span>
        )}
      </div>
    </div>
  );
}
