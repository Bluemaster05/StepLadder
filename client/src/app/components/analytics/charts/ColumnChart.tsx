import { niceCeiling } from '../types';
import { TONE_CLASS, type Tone } from './ChartCard';
import styles from './charts.module.css';

export interface Column {
  /** Under the column. Leave empty to skip a label where they would crowd. */
  label: string;
  /** Used on phones, when the whole label doesn't fit */
  shortLabel?: string;
  tip: string;
  parts: { value: number; tone: Tone }[];
}

export interface ColumnMarker {
  /** Where along the chart, 0 to 1 */
  at: number;
  label: string;
}

export interface ColumnChartProps {
  columns: Column[];
  /** Parts side by side instead of on top of each other */
  isGrouped?: boolean;
  /** A line over the columns: its height at each of these, evenly spread, in column units */
  curve?: number[];
  markers?: ColumnMarker[];
  xTitle?: string;
}

// The SVG is stretched to fit, so it draws in these units and strokes keep their own width
const WIDTH = 1000;
const HEIGHT = 100;

function curvePath(points: number[], top: number): string {
  return points
    .map((value, i) => {
      const x = (i / (points.length - 1)) * WIDTH;
      const y = HEIGHT - (Math.min(value, top) / top) * HEIGHT;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(2)}`;
    })
    .join('');
}

/** Counts as columns: histograms, attempts, submissions per day. */
export function ColumnChart({ columns, isGrouped = false, curve, markers = [], xTitle }: ColumnChartProps) {
  const heights = columns.map((c) =>
    isGrouped ? Math.max(0, ...c.parts.map((p) => p.value)) : c.parts.reduce((sum, p) => sum + p.value, 0)
  );
  const highest = Math.max(1, ...heights, ...(curve ?? []));
  // Counts, so the halfway gridline should be a whole number too
  const top = Math.max(2, Math.ceil(niceCeiling(highest) / 2) * 2);

  return (
    <div>
      <div className={`${styles.plotRow} ${markers.length > 0 ? styles.plotRowMarked : ''}`}>
        <div className={styles.yAxis} aria-hidden="true">
          <span>{top}</span>
          <span>{top / 2}</span>
          <span>0</span>
        </div>
        <div className={styles.plot}>
          <div className={styles.gridlines} aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
          <div className={styles.columns}>
            {columns.map((column, i) => (
              <div key={i} className={styles.columnSlot} data-tip={column.tip}>
                <div className={isGrouped ? styles.columnGroup : styles.columnStack}>
                  {column.parts.map(
                    (part, j) =>
                      part.value > 0 && (
                        <span
                          key={j}
                          className={`${styles.columnPart} ${TONE_CLASS[part.tone]}`}
                          style={{ height: `${(part.value / top) * 100}%` }}
                        />
                      )
                  )}
                </div>
              </div>
            ))}
          </div>
          {curve && curve.length > 1 && (
            <svg
              className={styles.curve}
              viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path d={curvePath(curve, top)} />
            </svg>
          )}
          {markers.map((marker) => (
            <div
              key={marker.label}
              className={`${styles.marker} ${marker.at > 0.6 ? styles.markerLeft : ''}`}
              style={{ left: `${Math.min(1, Math.max(0, marker.at)) * 100}%` }}
            >
              <span>{marker.label}</span>
            </div>
          ))}
        </div>
      </div>
      <div className={styles.columnLabels} aria-hidden="true">
        {columns.map((column, i) => (
          <span key={i}>
            {column.shortLabel === undefined ? (
              column.label
            ) : (
              <>
                <span className={styles.wideOnly}>{column.label}</span>
                <span className={styles.phoneOnly}>{column.shortLabel}</span>
              </>
            )}
          </span>
        ))}
      </div>
      {xTitle && <p className={styles.axisTitle}>{xTitle}</p>}
    </div>
  );
}
