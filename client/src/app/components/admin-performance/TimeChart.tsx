'use client';

import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { formatDateTime } from '@/app/components/grading-runs/types';
import styles from './admin-performance.module.css';

export type ChartTone = 'strong' | 'medium' | 'light';

export interface ChartSeries {
  key: string;
  label: string;
  tone: ChartTone;
  /** One per time; null where nothing was measured, which leaves a gap. */
  values: (number | null)[];
}

export interface TimeChartProps {
  title: string;
  description?: string;
  times: string[];
  series: ChartSeries[];
  format: (value: number) => string;
  /** The top of the scale; worked out from the values when left out. */
  max?: number;
  /** The scale never tops out below this, so tiny wobbles don't look like spikes. */
  minMax?: number;
  size?: 'large' | 'small';
  emptyText: string;
}

const TONE_CLASS: Record<ChartTone, string> = {
  strong: styles.toneStrong,
  medium: styles.toneMedium,
  light: styles.toneLight,
};

// The SVG is stretched to fit, so it draws in these units and strokes keep their own width
const WIDTH = 1000;
const HEIGHT = 100;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The next 1, 2 or 5 times a power of ten, so gridlines land on round numbers. */
function niceCeiling(value: number): number {
  const power = 10 ** Math.floor(Math.log10(value));
  return ([1, 2, 5, 10].find((step) => step * power >= value) ?? 10) * power;
}

function linePath(values: (number | null)[], max: number): string {
  const x = (index: number) => (values.length < 2 ? WIDTH / 2 : (index / (values.length - 1)) * WIDTH);
  let path = '';
  let drawing = false;
  values.forEach((value, index) => {
    if (value === null) {
      drawing = false;
      return;
    }
    const y = HEIGHT - (Math.min(value, max) / max) * HEIGHT;
    // "h 0" gives a lone point a round dot
    path += drawing ? `L${x(index)} ${y}` : `M${x(index)} ${y}h0`;
    drawing = true;
  });
  return path;
}

function tickLabel(time: string, spanMs: number): string {
  const date = new Date(time);
  return spanMs > DAY_MS
    ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** A line chart over time with a readout under the pointer (or the arrow keys) and a table of its numbers. */
export function TimeChart({
  title,
  description,
  times,
  series,
  format,
  max,
  minMax = 1,
  size = 'large',
  emptyText,
}: TimeChartProps) {
  const titleId = useId();
  const [active, setActive] = useState<number | null>(null);

  const values = series.flatMap((s) => s.values).filter((value) => value !== null);
  const measured = times
    .map((time, index) => ({ time, index }))
    .filter(({ index }) => series.some((s) => s.values[index] !== null));
  const top = max ?? niceCeiling(Math.max(minMax, ...values));
  const spanMs = times.length < 2 ? 0 : Date.parse(times[times.length - 1]) - Date.parse(times[0]);
  const activeIndex = active !== null && active < times.length ? active : null;
  const activePercent = activeIndex === null || times.length < 2 ? 50 : (activeIndex / (times.length - 1)) * 100;

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const share = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
    setActive(Math.round(share * (times.length - 1)));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (step === 0) return;
    e.preventDefault();
    setActive((index) => Math.min(times.length - 1, Math.max(0, (index ?? times.length) + step)));
  };

  return (
    <figure className={styles.chart} aria-labelledby={titleId}>
      <figcaption className={styles.chartHead}>
        <span>
          <span id={titleId} className={styles.chartTitle}>
            {title}
          </span>
          {description && <span className={styles.chartDescription}>{description}</span>}
        </span>
        {series.length > 1 && (
          <span className={styles.legend}>
            {series.map((s) => (
              <span key={s.key} className={styles.legendItem}>
                <span className={`${styles.lineKey} ${TONE_CLASS[s.tone]}`} aria-hidden="true" />
                {s.label}
              </span>
            ))}
          </span>
        )}
      </figcaption>

      {measured.length === 0 ? (
        <p className={styles.chartEmpty}>{emptyText}</p>
      ) : (
        <>
          <div className={styles.plotRow}>
            <div className={styles.yAxis} aria-hidden="true">
              <span>{format(top)}</span>
              <span>{format(top / 2)}</span>
              <span>{format(0)}</span>
            </div>
            <div
              className={`${styles.plot} ${size === 'small' ? styles.plotSmall : ''}`}
              role="group"
              aria-label={`${title}. Use the left and right arrow keys to read values.`}
              tabIndex={0}
              onPointerMove={onPointerMove}
              onPointerDown={onPointerMove}
              onPointerLeave={() => setActive(null)}
              onBlur={() => setActive(null)}
              onKeyDown={onKeyDown}
            >
              <svg
                className={styles.lines}
                viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {[0, 0.5, 1].map((share) => (
                  <line
                    key={share}
                    className={styles.gridline}
                    x1="0"
                    x2={WIDTH}
                    y1={HEIGHT * share}
                    y2={HEIGHT * share}
                  />
                ))}
                {series.map((s) => (
                  <path key={s.key} className={`${styles.line} ${TONE_CLASS[s.tone]}`} d={linePath(s.values, top)} />
                ))}
              </svg>
              {activeIndex !== null && (
                <>
                  <div className={styles.crosshair} style={{ left: `${activePercent}%` }} aria-hidden="true" />
                  <div
                    className={`${styles.tooltip} ${activePercent > 50 ? styles.tooltipLeft : ''}`}
                    style={{ left: `${activePercent}%` }}
                    role="status"
                  >
                    <span className={styles.tooltipTime}>{formatDateTime(times[activeIndex])}</span>
                    {series.map((s) => {
                      const value = s.values[activeIndex];
                      return (
                        <span key={s.key} className={styles.tooltipRow}>
                          <span className={`${styles.lineKey} ${TONE_CLASS[s.tone]}`} aria-hidden="true" />
                          <strong>{value === null ? 'No data' : format(value)}</strong> {s.label}
                        </span>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
          <div className={styles.xAxis} aria-hidden="true">
            <span>{tickLabel(times[0], spanMs)}</span>
            <span>{tickLabel(times[Math.floor((times.length - 1) / 2)], spanMs)}</span>
            <span>{tickLabel(times[times.length - 1], spanMs)}</span>
          </div>
          <details className={styles.numbers}>
            <summary>Show numbers</summary>
            <div className={styles.numbersScroll}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">From</th>
                    {series.map((s) => (
                      <th key={s.key} scope="col">
                        {s.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {measured.map(({ time, index }) => (
                    <tr key={time}>
                      <td>{formatDateTime(time)}</td>
                      {series.map((s) => {
                        const value = s.values[index];
                        return <td key={s.key}>{value === null ? '–' : format(value)}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </figure>
  );
}
