import type { TimelineDto } from '@/lib/api/analytics.api';
import { formatUserName } from '@/lib/userName';
import { formatDay, formatMoment, heatStyle, plural } from '../types';
import { Blurred, useFerpaOrder } from '../Ferpa';
import { TONE_CLASS, type Tone } from './ChartCard';
import styles from './charts.module.css';

export interface ScatterPoint {
  id: number;
  x: number;
  y: number;
  tip?: string;
  /** Drawn inside a bigger dot */
  label?: string;
}

export interface ScatterProps {
  points: ScatterPoint[];
  xDomain: [number, number];
  yDomain: [number, number];
  formatX: (value: number) => string;
  formatY: (value: number) => string;
  xTitle: string;
  yTitle: string;
  /** Draws the straight line that fits the points best */
  hasTrend?: boolean;
}

/** The least-squares line through the points, cut off where it leaves the plot. */
export function trendLine(
  points: Pick<ScatterPoint, 'x' | 'y'>[],
  [x0, x1]: [number, number]
): { from: [number, number]; to: [number, number] } | null {
  if (points.length < 3) return null;
  const meanX = points.reduce((s, p) => s + p.x, 0) / points.length;
  const meanY = points.reduce((s, p) => s + p.y, 0) / points.length;
  const spread = points.reduce((s, p) => s + (p.x - meanX) ** 2, 0);
  if (spread === 0) return null;
  const slope = points.reduce((s, p) => s + (p.x - meanX) * (p.y - meanY), 0) / spread;
  const y = (x: number) => meanY + slope * (x - meanX);
  return { from: [x0, y(x0)], to: [x1, y(x1)] };
}

export function Scatter({
  points,
  xDomain,
  yDomain,
  formatX,
  formatY,
  xTitle,
  yTitle,
  hasTrend = false,
}: ScatterProps) {
  const [x0, x1] = xDomain;
  const [y0, y1] = yDomain;
  const px = (x: number) => ((Math.min(x1, Math.max(x0, x)) - x0) / (x1 - x0)) * 100;
  const py = (y: number) => 100 - ((Math.min(y1, Math.max(y0, y)) - y0) / (y1 - y0)) * 100;
  const xs = points.map((p) => p.x);
  const trend = hasTrend ? trendLine(points, [Math.min(...xs), Math.max(...xs)]) : null;

  return (
    <div>
      <p className={styles.axisTitleY}>{yTitle}</p>
      <div className={styles.plotRow}>
        <div className={styles.yAxis} aria-hidden="true">
          <span>{formatY(y1)}</span>
          <span>{formatY((y0 + y1) / 2)}</span>
          <span>{formatY(y0)}</span>
        </div>
        <div className={styles.plot}>
          <div className={styles.gridlines} aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
          {trend && (
            <svg className={styles.trend} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <line x1={px(trend.from[0])} y1={py(trend.from[1])} x2={px(trend.to[0])} y2={py(trend.to[1])} />
            </svg>
          )}
          {points.map((point) => (
            <span
              key={point.id}
              className={`${styles.dot} ${point.label ? styles.dotLabeled : ''}`}
              style={{ left: `${px(point.x)}%`, top: `${py(point.y)}%` }}
              data-tip={point.tip}
            >
              {point.label}
            </span>
          ))}
        </div>
      </div>
      <div className={styles.xAxis} aria-hidden="true">
        <span>{formatX(x0)}</span>
        <span>{formatX((x0 + x1) / 2)}</span>
        <span>{formatX(x1)}</span>
      </div>
      <p className={styles.axisTitle}>{xTitle}</p>
    </div>
  );
}

export interface LineSeries {
  label: string;
  tone: Tone;
  /** 0 to 100, one per column; null leaves a gap */
  values: (number | null)[];
}

/** Percentages over a few steps in a row, such as attempt 1, 2, 3. */
export function PercentLines({ labels, series, tips, xTitle }: {
  labels: string[];
  series: LineSeries[];
  tips: string[];
  xTitle: string;
}) {
  const x = (i: number) => ((i + 0.5) / labels.length) * 100;
  return (
    <div>
      <div className={styles.plotRow}>
        <div className={styles.yAxis} aria-hidden="true">
          <span>100%</span>
          <span>50%</span>
          <span>0%</span>
        </div>
        <div className={styles.plot}>
          <div className={styles.gridlines} aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
          <svg className={styles.lines} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {series.map((s) => (
              <polyline
                key={s.label}
                className={TONE_CLASS[s.tone]}
                points={s.values.flatMap((v, i) => (v === null ? [] : [`${x(i)},${100 - v}`])).join(' ')}
              />
            ))}
          </svg>
          {series.flatMap((s) =>
            s.values.map(
              (v, i) =>
                v !== null && (
                  <span
                    key={`${s.label} ${i}`}
                    className={`${styles.lineDot} ${TONE_CLASS[s.tone]}`}
                    style={{ left: `${x(i)}%`, top: `${100 - v}%` }}
                  />
                )
            )
          )}
          <div className={styles.columns}>
            {tips.map((tip, i) => (
              <div key={i} className={styles.columnSlot} data-tip={tip} />
            ))}
          </div>
        </div>
      </div>
      <div className={styles.columnLabels} aria-hidden="true">
        {labels.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
      <p className={styles.axisTitle}>{xTitle}</p>
    </div>
  );
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

export function formatHour(hour: number): string {
  return `${hour % 12 === 0 ? 12 : hour % 12} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** When in the week students hand work in: darker cells hold more. */
export function WeekHeatmap({ grid }: { grid: number[][] }) {
  const max = Math.max(1, ...grid.flat());
  return (
    <div className={styles.week}>
      {grid.map((row, day) => (
        <div key={day} className={styles.weekRow}>
          <span className={styles.weekDay}>{WEEKDAYS[day].slice(0, 3)}</span>
          {row.map((count, hour) => (
            <i
              key={hour}
              className={styles.weekCell}
              // The square root keeps quiet hours visible next to one very busy one
              style={count > 0 ? heatStyle(18 + 82 * Math.sqrt(count / max)) : undefined}
              data-tip={`${WEEKDAYS[day]}, ${formatHour(hour)}\n${plural(count, 'submission')}`}
            />
          ))}
        </div>
      ))}
      <div className={styles.weekRow} aria-hidden="true">
        <span className={styles.weekDay} />
        {HOURS.map((hour) => (
          <span key={hour} className={styles.weekHour}>
            {hour % 6 === 0 ? formatHour(hour) : ''}
          </span>
        ))}
      </div>
    </div>
  );
}

export interface TimelineChartProps {
  timeline: TimelineDto;
  dueDate: string | null;
  /** By step id */
  stepNames: Map<number, { number: number; label: string }>;
  isFerpaHidden: boolean;
}

/** Every attempt as a mark on its student's line, all on one scale. */
export function TimelineChart({ timeline, dueDate, stepNames, isFerpaHidden }: TimelineChartProps) {
  const rows = useFerpaOrder(timeline.items, isFerpaHidden);
  const start = Date.parse(timeline.from ?? '');
  const due = dueDate ? Date.parse(dueDate) : null;
  const end = Math.max(Date.parse(timeline.to ?? ''), start + 1, due !== null && due > start ? due : 0);
  // A little room, so the first and last marks aren't cut in half
  const pad = (end - start) * 0.02;
  const at = (time: number) => `${((time - start + pad) / (end - start + pad * 2)) * 100}%`;
  const dueAt = due !== null && due >= start ? at(due) : null;

  return (
    <div className={styles.timeline}>
      {rows.map((row) => (
        <div key={row.id} className={styles.row}>
          <span className={`${styles.rowLabel} ${isFerpaHidden ? styles.rowLabelBlurred : ''}`}>
            {isFerpaHidden ? <Blurred kind="name" /> : formatUserName(row, 'Student')}
          </span>
          <span className={styles.timeTrack}>
            {dueAt && <i className={styles.timeDue} style={{ left: dueAt }} />}
            {row.events.map((event, i) => {
              const step = stepNames.get(event.stepId);
              return (
                <i
                  key={i}
                  className={`${styles.timeMark} ${event.completedStep ? styles.timeMarkDone : ''}`}
                  style={{ left: at(Date.parse(event.at)) }}
                  data-tip={
                    isFerpaHidden
                      ? undefined
                      : [
                          step?.label ?? 'Step',
                          [
                            event.completedStep ? 'Completed' : 'Attempt',
                            event.percent !== null && `${event.percent}%`,
                          ]
                            .filter(Boolean)
                            .join(', '),
                          formatMoment(event.at),
                        ].join('\n')
                  }
                >
                  {step?.number}
                </i>
              );
            })}
          </span>
        </div>
      ))}
      <div className={`${styles.row} ${styles.rowAxis}`} aria-hidden="true">
        <span className={styles.rowLabel} />
        <span className={styles.rowTicks}>
          <span>{formatDay(new Date(start))}</span>
          <span>{formatDay(new Date((start + end) / 2))}</span>
          <span>{formatDay(new Date(end))}</span>
        </span>
      </div>
    </div>
  );
}
