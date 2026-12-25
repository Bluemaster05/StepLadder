'use client';

// COPY-AUDIT: claude-opus (every string in this file)

import { useId, useState, type FocusEvent, type PointerEvent, type ReactNode } from 'react';
import { InfoTip } from '@/app/components/tooltip';
import styles from './charts.module.css';

export type Tone = 'strong' | 'soft' | 'muted' | 'warn' | 'bad' | 'empty';

export const TONE_CLASS: Record<Tone, string> = {
  strong: styles.toneStrong,
  soft: styles.toneSoft,
  muted: styles.toneMuted,
  warn: styles.toneWarn,
  bad: styles.toneBad,
  empty: styles.toneEmpty,
};

export interface LegendEntry {
  label: string;
  tone: Tone;
  /** A line instead of a square, for curves */
  isLine?: boolean;
}

export interface ChartTable {
  head: string[];
  rows: (string | number)[][];
}

export interface ChartCardProps {
  title: string;
  /** Behind the "i" next to the title */
  info?: string;
  legend?: LegendEntry[];
  /** Buttons on the right of the title */
  controls?: ReactNode;
  /** Shown in place of the chart when there is nothing to draw */
  emptyText?: string | null;
  /** The same numbers as text, for screen readers and copying */
  table?: ChartTable;
  /** Takes the whole row of a grid of charts */
  isWide?: boolean;
  children: ReactNode;
}

interface Tip {
  lines: string[];
  x: number;
  y: number;
}

/** Half the widest tip, kept clear of the edges of the screen */
const TIP_MARGIN = 120;

/**
 * The frame around every chart: title, legend, the tooltip and a table of the numbers. Any
 * mark inside with a `data-tip` gets the tooltip; each line of it is its own row, the first
 * in bold.
 */
export function ChartCard({
  title,
  info,
  legend,
  controls,
  emptyText,
  table,
  isWide = false,
  children,
}: ChartCardProps) {
  const titleId = useId();
  const [tip, setTip] = useState<Tip | null>(null);

  const showTip = (e: PointerEvent | FocusEvent) => {
    const mark = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-tip]') : null;
    const text = mark?.dataset.tip;
    if (!mark || !text) {
      setTip(null);
      return;
    }
    const box = mark.getBoundingClientRect();
    const middle = box.left + box.width / 2;
    setTip({
      lines: text.split('\n'),
      x: Math.min(window.innerWidth - TIP_MARGIN, Math.max(TIP_MARGIN, middle)),
      y: box.top,
    });
  };
  const hideTip = () => setTip(null);

  return (
    <figure className={`${styles.card} ${isWide ? styles.cardWide : ''}`} aria-labelledby={titleId}>
      <figcaption className={styles.head}>
        <span className={styles.titleRow}>
          <span id={titleId} className={styles.title}>
            {title}
          </span>
          {info && <InfoTip label={title}>{info}</InfoTip>}
        </span>
        {controls}
      </figcaption>
      {emptyText ? (
        <p className={styles.empty}>{emptyText}</p>
      ) : (
        <>
          {legend && legend.length > 1 && (
            <div className={styles.legend}>
              {legend.map((entry) => (
                <span key={entry.label} className={styles.legendItem}>
                  <i
                    className={`${entry.isLine ? styles.lineKey : styles.key} ${TONE_CLASS[entry.tone]}`}
                    aria-hidden="true"
                  />
                  {entry.label}
                </span>
              ))}
            </div>
          )}
          <div
            className={styles.body}
            onPointerOver={showTip}
            onPointerDown={showTip}
            onPointerLeave={hideTip}
            onFocus={showTip}
            onBlur={hideTip}
          >
            {children}
          </div>
          {tip && (
            <div className={styles.tip} style={{ left: tip.x, top: tip.y }} role="status">
              {tip.lines.map((line, i) => (
                <span key={i} className={i === 0 ? styles.tipTitle : undefined}>
                  {line}
                </span>
              ))}
            </div>
          )}
          {table && table.rows.length > 0 && (
            <details className={styles.numbers}>
              {/* COPY-AUDIT: claude-opus */}
              <summary>Show numbers</summary>
              <div className={styles.numbersScroll} tabIndex={0} role="region" aria-label={title}>
                <table>
                  <thead>
                    <tr>
                      {table.head.map((cell) => (
                        <th key={cell} scope="col">
                          {cell}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.map((row, i) => (
                      <tr key={i}>
                        {row.map((cell, j) => (
                          <td key={j}>{cell}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </>
      )}
    </figure>
  );
}
