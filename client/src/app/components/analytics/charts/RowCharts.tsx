// COPY-AUDIT: claude-opus (every string in this file)
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { NumberSummaryDto } from '@/lib/api/analytics.api';
import { plural } from '../types';
import { TONE_CLASS, type Tone } from './ChartCard';
import styles from './charts.module.css';

/** One labeled row per step or assignment. The label links to its own page when it has one. */
function Row({ label, href, end, children }: { label: string; href?: string; end?: string; children: ReactNode }) {
  return (
    <div className={styles.row}>
      {href ? (
        <Link href={href} className={`${styles.rowLabel} ${styles.rowLink}`} title={label}>
          {label}
        </Link>
      ) : (
        <span className={styles.rowLabel} title={label}>
          {label}
        </span>
      )}
      {children}
      {end !== undefined && <span className={styles.rowEnd}>{end}</span>}
    </div>
  );
}

function RowAxis({ ticks, hasEnd = false }: { ticks: string[]; hasEnd?: boolean }) {
  return (
    <div className={`${styles.row} ${styles.rowAxis}`} aria-hidden="true">
      <span className={styles.rowLabel} />
      <span className={styles.rowTicks}>
        {ticks.map((tick, i) => (
          <span key={i} style={{ left: `${(i / (ticks.length - 1)) * 100}%` }}>
            {tick}
          </span>
        ))}
      </span>
      {hasEnd && <span className={styles.rowEnd} />}
    </div>
  );
}

const QUARTERS = [0, 0.25, 0.5, 0.75, 1];

export interface BoxRow {
  id: number;
  label: string;
  href?: string;
  summary: NumberSummaryDto | null;
}

export interface BoxPlotProps {
  rows: BoxRow[];
  /** The top of the scale. Values past it stop at the edge. */
  max: number;
  format: (value: number) => string;
}

/** How values spread, side by side: whiskers to the lowest and highest, a box around the middle half. */
export function BoxPlot({ rows, max, format }: BoxPlotProps) {
  const at = (value: number) => `${Math.min(100, (value / max) * 100)}%`;
  return (
    <div className={styles.rows}>
      {rows.map(({ id, label, href, summary }) => (
        <Row key={id} label={label} href={href} end={summary ? format(summary.median) : '—'}>
          <span
            className={styles.boxTrack}
            data-tip={
              summary
                ? [
                    label,
                    `Median ${format(summary.median)}, average ${format(summary.mean)}`,
                    `Middle 50%: ${format(summary.q1)} to ${format(summary.q3)}`,
                    `Range: ${format(summary.min)} to ${format(summary.max)}`,
                    plural(summary.count, 'student'),
                  ].join('\n')
                : undefined
            }
          >
            {summary && (
              <>
                <i
                  className={styles.whisker}
                  style={{ left: at(summary.min), right: `calc(100% - ${at(summary.max)})` }}
                />
                <i className={styles.box} style={{ left: at(summary.q1), right: `calc(100% - ${at(summary.q3)})` }} />
                <i className={styles.boxMedian} style={{ left: at(summary.median) }} />
                <i className={styles.boxMean} style={{ left: at(summary.mean) }} />
              </>
            )}
          </span>
        </Row>
      ))}
      <RowAxis ticks={QUARTERS.map((q) => format(q * max))} hasEnd />
    </div>
  );
}

export interface StackRow {
  id: number;
  label: string;
  href?: string;
  parts: { label: string; value: number; tone: Tone }[];
  /** At the end of the row, e.g. "86%" */
  end?: string;
}

/** Each row is the whole class, split by where they are. */
export function StackedRows({ rows }: { rows: StackRow[] }) {
  return (
    <div className={styles.rows}>
      {rows.map(({ id, label, href, parts, end }) => {
        const total = parts.reduce((sum, p) => sum + p.value, 0);
        return (
          <Row key={id} label={label} href={href} end={end}>
            <span className={styles.stackTrack}>
              {parts.map(
                (part) =>
                  part.value > 0 && (
                    <i
                      key={part.label}
                      className={`${styles.stackPart} ${TONE_CLASS[part.tone]}`}
                      style={{ width: `${(part.value / total) * 100}%` }}
                      data-tip={`${label}\n${part.label}: ${plural(part.value, 'student')} (${Math.round((part.value / total) * 100)}%)`}
                    />
                  )
              )}
            </span>
          </Row>
        );
      })}
    </div>
  );
}

export interface PairRow {
  id: number;
  label: string;
  href?: string;
  first: number;
  second: number;
}

export interface PairedBarsProps {
  rows: PairRow[];
  firstLabel: string;
  secondLabel: string;
  format: (value: number) => string;
}

/** Two measures of the same unit for each row, one bar above the other. */
export function PairedBars({ rows, firstLabel, secondLabel, format }: PairedBarsProps) {
  const max = Math.max(1, ...rows.flatMap((r) => [r.first, r.second]));
  return (
    <div className={styles.rows}>
      {rows.map(({ id, label, href, first, second }) => (
        <Row key={id} label={label} href={href}>
          <span
            className={styles.pairTrack}
            data-tip={`${label}\n${firstLabel}: ${format(first)}\n${secondLabel}: ${format(second)}`}
          >
            <span className={styles.pairBar}>
              <i className={styles.toneStrong} style={{ width: `${(first / max) * 84}%` }} />
              {format(first)}
            </span>
            <span className={styles.pairBar}>
              <i className={styles.toneMuted} style={{ width: `${(second / max) * 84}%` }} />
              {format(second)}
            </span>
          </span>
        </Row>
      ))}
    </div>
  );
}
