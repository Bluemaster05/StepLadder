'use client';

// COPY-AUDIT: claude-opus (every string in this file)

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import type {
  ActivityDto,
  DistributionDto,
  InsightDto,
  NumberSummaryDto,
  StepStatsDto,
  StudentFlag,
} from '@/lib/api/analytics.api';
import { ShowMore } from '@/app/components/pager';
import { InfoTip, Tooltip } from '@/app/components/tooltip';
import { ScrollableTabList } from '@/app/components/scrollable-tabs';
import { ChartCard, type LegendEntry } from './charts/ChartCard';
import { ColumnChart, type Column, type ColumnMarker } from './charts/ColumnChart';
import { WeekHeatmap } from './charts/PlaneCharts';
import { FLAG_LABEL, FLAG_REASON, insightText, shapeText, TEXT } from './copy';
import { bellCurve, formatDay, formatNumber, formatPercent, MIN_FOR_SHAPE, plural } from './types';
import panelStyles from '@/app/components/dashboard/DashboardPanels.module.css';
import styles from './analytics.module.css';

export interface StatTile {
  label: string;
  value: string;
  sub?: string;
  info?: string;
  /** Makes the tile a button, e.g. to open the tab with the details */
  onClick?: () => void;
}

export function StatTiles({ tiles }: { tiles: StatTile[] }) {
  return (
    <section className={`${panelStyles.stats} ${styles.stats}`} aria-label="Summary">
      {tiles.map(({ label, value, sub, info, onClick }) => (
        <div key={label} className={`${panelStyles.statCard} ${onClick ? panelStyles.statCardLinked : ''}`}>
          <div className={panelStyles.statTop}>
            <span className={panelStyles.statLabel}>
              {onClick ? (
                <button type="button" className={`${styles.tileButton} ${panelStyles.statCardLink}`} onClick={onClick}>
                  {label}
                </button>
              ) : (
                label
              )}
              {info && <InfoTip label={label}>{info}</InfoTip>}
            </span>
          </div>
          <p className={panelStyles.statValue}>{value}</p>
          {sub && <p className={panelStyles.statSub}>{sub}</p>}
        </div>
      ))}
    </section>
  );
}

export interface TabItem<K extends string> {
  key: K;
  label: string;
}

export interface AnalyticsTabsProps<K extends string> {
  tabs: TabItem<K>[];
  tab: K;
  onTabChange: (tab: K) => void;
  children: ReactNode;
}

export function AnalyticsTabs<K extends string>({ tabs, tab, onTabChange, children }: AnalyticsTabsProps<K>) {
  const move = (step: number) => {
    const next = tabs[(tabs.findIndex((t) => t.key === tab) + step + tabs.length) % tabs.length];
    onTabChange(next.key);
    document.getElementById(`analytics-tab-${next.key}`)?.focus();
  };
  return (
    <>
      <ScrollableTabList className={styles.tabs} aria-label="Analytics">
        {tabs.map(({ key, label }) => (
          <button
            key={key}
            id={`analytics-tab-${key}`}
            type="button"
            role="tab"
            aria-selected={key === tab}
            aria-controls="analytics-panel"
            tabIndex={key === tab ? 0 : -1}
            className={`${styles.tab} ${key === tab ? styles.tabActive : ''}`}
            onClick={() => onTabChange(key)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') move(1);
              if (e.key === 'ArrowLeft') move(-1);
            }}
          >
            {label}
          </button>
        ))}
      </ScrollableTabList>
      <div id="analytics-panel" role="tabpanel" aria-labelledby={`analytics-tab-${tab}`} className={styles.panel}>
        {children}
      </div>
    </>
  );
}

export interface ChoiceProps<K extends string> {
  label: string;
  options: { key: K; label: string }[];
  value: K;
  onChange: (value: K) => void;
}

/** A small switch between ways to see the same chart. */
export function Choice<K extends string>({ label, options, value, onChange }: ChoiceProps<K>) {
  return (
    <div className={styles.choice} role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          aria-pressed={option.key === value}
          className={`${styles.choiceButton} ${option.key === value ? styles.choiceActive : ''}`}
          onClick={() => onChange(option.key)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

const FINDINGS_SHOWN = 6;
const FINDING_IS_PROBLEM: InsightDto['kind'][] = ['BOTTLENECK', 'STUCK', 'GRADING_ERRORS'];

export interface FindingsProps {
  insights: InsightDto[];
  steps: StepStatsDto[];
  stepHref: (stepId: number) => string;
}

/** What stands out, in words, each leading to the step it is about. */
export function Findings({ insights, steps, stepHref }: FindingsProps) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? insights : insights.slice(0, FINDINGS_SHOWN);
  return (
    <section aria-label={TEXT.findings}>
      <h2 className={styles.sectionTitle}>{TEXT.findings}</h2>
      {insights.length === 0 ? (
        <p className={styles.quietNote}>{TEXT.noFindings}</p>
      ) : (
        <div className={styles.findings}>
          {shown.map((insight) => {
            const { title, detail } = insightText(insight, steps);
            const body = (
              <>
                <i
                  className={`${styles.findingMark} ${
                    FINDING_IS_PROBLEM.includes(insight.kind) ? styles.findingMarkProblem : ''
                  }`}
                  aria-hidden="true"
                />
                <span>
                  <span className={styles.findingTitle}>{title}</span>
                  <span className={styles.findingDetail}>{detail}</span>
                </span>
              </>
            );
            return insight.stepId === null ? (
              <div key={insight.kind} className={styles.finding}>
                {body}
              </div>
            ) : (
              <Link
                key={insight.kind}
                href={stepHref(insight.stepId)}
                className={`${styles.finding} ${styles.findingLink}`}
              >
                {body}
              </Link>
            );
          })}
        </div>
      )}
      {!showAll && insights.length > FINDINGS_SHOWN && (
        // COPY-AUDIT: claude-opus
        <ShowMore onClick={() => setShowAll(true)}>{`Show all ${insights.length}`}</ShowMore>
      )}
    </section>
  );
}

const BIN_WIDTH = 10;
const CURVE_POINTS = 100;

/** "70–79" */
export const binRange = (bin: number) => `${bin * BIN_WIDTH}–${bin === 9 ? 100 : bin * BIN_WIDTH + 9}`;

/** How many students got each grade, in tens, with the bell curve their average and spread give. */
export function GradeHistogram({ distribution }: { distribution: DistributionDto }) {
  const { summary, bins } = distribution;
  if (!summary) return null;
  const columns = bins.map(
    (value, i): Column => ({
      label: binRange(i),
      shortLabel: String(i * BIN_WIDTH),
      tip: `${binRange(i)}%\n${plural(value, 'student')} (${Math.round((value / summary.count) * 100)}%)`,
      parts: [{ value, tone: 'strong' }],
    })
  );
  const hasCurve = summary.count >= MIN_FOR_SHAPE && summary.stdDev > 0;
  return (
    <ColumnChart
      columns={columns}
      curve={
        hasCurve
          ? Array.from({ length: CURVE_POINTS + 1 }, (_, i) =>
              bellCurve(summary, BIN_WIDTH, (i / CURVE_POINTS) * 100)
            )
          : undefined
      }
      markers={[{ at: summary.mean / 100, label: `Average ${formatPercent(summary.mean)}` }]}
      // COPY-AUDIT: claude-opus
      xTitle="Grade (%)"
    />
  );
}

export const histogramTable = (series: { label: string; bins: number[] }[]) => ({
  head: ['Grade', ...series.map((s) => s.label)],
  rows: Array.from({ length: 10 }, (_, i) => [`${binRange(i)}%`, ...series.map((s) => s.bins[i])]),
});

/** The numbers beside a histogram. */
export function GradeFacts({ summary }: { summary: NumberSummaryDto }) {
  // COPY-AUDIT: claude-opus
  const facts: { label: string; value: string; info?: string }[] = [
    { label: 'Average', value: formatPercent(summary.mean) },
    { label: 'Median', value: formatPercent(summary.median) },
    { label: 'Standard deviation', value: `${formatNumber(summary.stdDev)} pts`, info: TEXT.stdDevInfo },
    { label: TEXT.middleHalf, value: `${formatPercent(summary.q1)}–${formatPercent(summary.q3)}` },
    { label: 'Range', value: `${formatPercent(summary.min)}–${formatPercent(summary.max)}` },
    { label: 'Shape', value: summary.count < MIN_FOR_SHAPE ? '—' : shapeText(summary.skew) },
  ];
  return (
    <dl className={styles.facts}>
      {facts.map(({ label, value, info }) => (
        <div key={label}>
          <dt>
            {label}
            {info && <InfoTip label={label}>{info}</InfoTip>}
          </dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAY_LABELS = 7;

/** Submissions per day with the due date marked, and the hours of the week they come in. */
export function ActivityCharts({ activity, dueDate }: { activity: ActivityDto; dueDate?: string | null }) {
  const { days, bucketDays, weekHours } = activity;
  const labelEvery = Math.max(1, Math.ceil(days.length / MAX_DAY_LABELS));
  const columns = days.map((day, i): Column => {
    const name = bucketDays === 7 ? `Week of ${formatDay(day.date)}` : formatDay(day.date);
    return {
      label: i % labelEvery === 0 ? formatDay(day.date) : '',
      tip: [
        name,
        plural(day.submissions, 'submission'),
        plural(day.students, 'student'),
        `${plural(day.stepsCompleted, 'step')} completed`,
      ].join('\n'),
      parts: [{ value: day.submissions, tone: 'strong' }],
    };
  });

  const markers: ColumnMarker[] = [];
  if (dueDate && days.length > 0) {
    // Days are named by the reader's calendar, so the due date has to be too
    const due = new Date(dueDate);
    const dueDay = Date.UTC(due.getFullYear(), due.getMonth(), due.getDate());
    const at = ((dueDay - Date.parse(days[0].date)) / DAY_MS + due.getHours() / 24) / (days.length * bucketDays);
    // COPY-AUDIT: claude-opus
    if (at >= 0 && at <= 1) markers.push({ at, label: `Due ${formatDay(due)}` });
  }
  const isEmpty = days.every((d) => d.submissions === 0);

  return (
    <>
      <ChartCard
        title={TEXT.submissionsOverTime}
        isWide
        emptyText={isEmpty ? TEXT.noSubmissions : null}
        table={{
          head: [bucketDays === 7 ? 'Week of' : 'Day', 'Submissions', 'Students', 'Steps completed'],
          rows: days
            .filter((d) => d.submissions + d.stepsCompleted > 0)
            .map((d) => [formatDay(d.date), d.submissions, d.students, d.stepsCompleted]),
        }}
      >
        <ColumnChart columns={columns} markers={markers} />
      </ChartCard>
      <ChartCard title={TEXT.whenTheyWork} isWide emptyText={isEmpty ? TEXT.noSubmissions : null}>
        <WeekHeatmap grid={weekHours} />
      </ChartCard>
    </>
  );
}

const PROBLEM_FLAGS: StudentFlag[] = ['STUCK', 'LOW_GRADE', 'NOT_STARTED'];

/** Why a student is on the "need attention" list. */
export function FlagChips({ flags }: { flags: StudentFlag[] }) {
  return (
    <span className={styles.flags}>
      {flags.map((flag) => (
        <Tooltip key={flag} content={FLAG_REASON[flag]} openOnTap>
          <span
            tabIndex={0}
            className={`${styles.flag} ${PROBLEM_FLAGS.includes(flag) ? styles.flagProblem : ''}`}
          >
            {FLAG_LABEL[flag]}
          </span>
        </Tooltip>
      ))}
    </span>
  );
}

export const STATE_LEGEND: LegendEntry[] = [
  // COPY-AUDIT: claude-opus
  { label: 'Completed', tone: 'strong' },
  { label: 'Waiting for a grade', tone: 'soft' },
  { label: 'In progress', tone: 'warn' },
  { label: 'Opened', tone: 'muted' },
  { label: 'Not opened', tone: 'empty' },
];
