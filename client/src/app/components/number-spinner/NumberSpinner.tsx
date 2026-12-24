'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import styles from './NumberSpinner.module.css';

export interface NumberSpinnerProps {
  id?: string;
  name?: string;
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  shiftMultiplier?: number;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  allowNull?: boolean;
  className?: string;
  style?: React.CSSProperties;
  autoFocus?: boolean;
  'aria-label'?: string;
}

export function NumberSpinner({
  id,
  name,
  value,
  onChange,
  min = 0,
  max,
  step = 1,
  shiftMultiplier = 10,
  placeholder,
  required = false,
  disabled = false,
  allowNull = false,
  className,
  style,
  autoFocus = false,
  'aria-label': ariaLabel,
}: NumberSpinnerProps) {
  // Keep local string representation so user can type freely without cursor jumping
  const [textValue, setTextValue] = useState<string>(
    value !== null && value !== undefined ? String(value) : ''
  );

  const holdTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const holdIntervalRef = useRef<NodeJS.Timeout | null>(null);

  const clearHoldTimers = useCallback(() => {
    if (holdTimeoutRef.current) {
      clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
    if (holdIntervalRef.current) {
      clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearHoldTimers();
  }, [clearHoldTimers]);

  const clampValue = useCallback(
    (val: number): number => {
      let clamped = val;
      if (min !== undefined && clamped < min) clamped = min;
      if (max !== undefined && clamped > max) clamped = max;
      return clamped;
    },
    [min, max]
  );

  // Show the new value when it changes. Done while rendering, so the old text never appears
  const [syncedValue, setSyncedValue] = useState(value);
  if (!Object.is(value, syncedValue)) {
    setSyncedValue(value);
    setTextValue(value !== null && value !== undefined ? String(clampValue(value)) : '');
  }

  // Correct a value outside the limits, including when the limits themselves change
  useEffect(() => {
    if (value === null || value === undefined) return;
    const clamped = clampValue(value);
    if (!Object.is(clamped, value)) onChange(clamped);
  }, [value, clampValue, onChange]);

  const applyDelta = useCallback(
    (delta: number) => {
      if (disabled) return;

      const currentNum =
        value !== null && value !== undefined
          ? value
          : textValue !== '' && !isNaN(Number(textValue))
          ? Number(textValue)
          : min !== undefined
          ? min
          : 0;

      const nextNum = clampValue(currentNum + delta);
      setTextValue(String(nextNum));
      onChange(nextNum);
    },
    [disabled, value, textValue, min, clampValue, onChange]
  );

  // Holding a button keeps calling this, so it has to see the value as it is by then
  const applyDeltaRef = useRef(applyDelta);
  useEffect(() => {
    applyDeltaRef.current = applyDelta;
  }, [applyDelta]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setTextValue(raw);

    if (raw.trim() === '') {
      if (allowNull) {
        onChange(null);
      }
      return;
    }

    const parsed = Number(raw);
    if (!isNaN(parsed)) {
      onChange(parsed);
    }
  };

  const handleBlur = () => {
    if (textValue.trim() === '') {
      if (allowNull) {
        onChange(null);
        setTextValue('');
      } else {
        const fallback = min !== undefined ? min : 0;
        onChange(fallback);
        setTextValue(String(fallback));
      }
      return;
    }

    const parsed = Number(textValue);
    if (isNaN(parsed)) {
      const fallback = min !== undefined ? min : 0;
      onChange(fallback);
      setTextValue(String(fallback));
    } else {
      const clamped = clampValue(parsed);
      onChange(clamped);
      setTextValue(String(clamped));
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      const delta = step * (e.shiftKey ? shiftMultiplier : 1);
      applyDelta(delta);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const delta = step * (e.shiftKey ? shiftMultiplier : 1);
      applyDelta(-delta);
    }
  };

  const startHold = (delta: number) => {
    if (disabled) return;
    applyDelta(delta);

    clearHoldTimers();
    holdTimeoutRef.current = setTimeout(() => {
      holdIntervalRef.current = setInterval(() => {
        applyDeltaRef.current(delta);
      }, 60);
    }, 350);
  };

  const isMinReached =
    min !== undefined &&
    value !== null &&
    value !== undefined &&
    value <= min;

  const isMaxReached =
    max !== undefined &&
    value !== null &&
    value !== undefined &&
    value >= max;

  return (
    <div
      className={`${styles.spinnerRoot} ${disabled ? styles.disabled : ''} ${className ?? ''}`}
      style={style}
      role="group"
      aria-label={ariaLabel}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Decrement"
        disabled={disabled || isMinReached}
        className={`${styles.stepperButton} ${styles.decrementButton}`}
        onMouseDown={(e) => {
          if (e.button === 0) {
            const delta = step * (e.shiftKey ? shiftMultiplier : 1);
            startHold(-delta);
          }
        }}
        onMouseUp={clearHoldTimers}
        onMouseLeave={clearHoldTimers}
      >
        <svg
          className={styles.stepperIcon}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      </button>

      <input
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        className={styles.spinnerInput}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        autoFocus={autoFocus}
        value={textValue}
        onChange={handleInputChange}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        role="spinbutton"
        aria-valuenow={value !== null && value !== undefined ? value : undefined}
        aria-valuemin={min}
        aria-valuemax={max}
      />

      <button
        type="button"
        tabIndex={-1}
        aria-label="Increment"
        disabled={disabled || isMaxReached}
        className={`${styles.stepperButton} ${styles.incrementButton}`}
        onMouseDown={(e) => {
          if (e.button === 0) {
            const delta = step * (e.shiftKey ? shiftMultiplier : 1);
            startHold(delta);
          }
        }}
        onMouseUp={clearHoldTimers}
        onMouseLeave={clearHoldTimers}
      >
        <svg
          className={styles.stepperIcon}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      </button>
    </div>
  );
}
