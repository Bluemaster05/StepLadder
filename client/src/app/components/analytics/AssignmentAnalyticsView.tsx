'use client';

import { Skeleton } from '@/app/components/skeleton';
import { AnalyticsSkeleton, ChartSkeleton } from './AnalyticsSkeleton';
import { useState } from 'react';
import { AppLink } from '@/app/components/app-link';
import type { AssignmentAnalyticsDto, StepStatsDto, TimelineDto } from '@/lib/api/analytics.api';
import { AssignmentHeader } from '@/app/components/assignment/AssignmentHeader';
import { LoadError } from '@/app/components/load-error';
import { Pager } from '@/app/components/pager';
import { InfoTip } from '@/app/components/tooltip';
import { formatUserName } from '@/lib/userName';
import {
  ActivityCharts,
  AnalyticsTabs,
  Choice,
  Findings,
  GradeFacts,
  GradeHistogram,
  histogramTable,
  STATE_LEGEND,
  StatTiles,
} from './AnalyticsParts';
import { ChartCard } from './charts/ChartCard';
import { BoxPlot, PairedBars, StackedRows, type StackRow } from './charts/RowCharts';
import { Scatter, TimelineChart } from './charts/PlaneCharts';
import { correlationText, STATE_LABEL, TEXT } from './copy';
import { FerpaToggle, type FerpaProps } from './Ferpa';
import { StudentMatrix } from './StudentMatrix';
import {
  formatMinutes,
  formatNumber,
  formatPercent,
  needsAttention,
  niceCeiling,
  niceMinutes,
  plural,
  share,
  stepLabel,
  stepName,
} from './types';
import assignmentStyles from '@/app/components/assignment/AssignmentPage.module.css';
import styles from './analytics.module.css';

export type AssignmentAnalyticsTab = 'overview' | 'steps' | 'time' | 'students';

const TABS: { key: AssignmentAnalyticsTab; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'steps', label: 'Steps' },
  { key: 'time', label: 'Time' },
  { key: 'students', label: 'Students' },
];

export interface TimelineState {
  data: TimelineDto | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onPageChange: (page: number) => void;
}

export interface AssignmentAnalyticsViewProps extends FerpaProps {
  data: AssignmentAnalyticsDto | null;
  loading: boolean;
  loadError: string | null;
  onRetry: () => void;
  tab: AssignmentAnalyticsTab;
  onTabChange: (tab: AssignmentAnalyticsTab) => void;
  timeline: TimelineState;
  isExporting: boolean;
  onExport: () => void;
  stepHref: (stepId: number) => string;
  studentHref: (studentId: number) => string;
}

export function AssignmentAnalyticsView(props: AssignmentAnalyticsViewProps) {
  const { data, loading, loadError, onRetry, tab, onTabChange, isExporting, onExport, isFerpaHidden, onToggleFerpa } = props;
  const [showFlagged, setShowFlagged] = useState(false);

  const openFlagged = () => {
    setShowFlagged(true);
    onTabChange('students');
  };

  return (
    <div className={styles.page}>
      <AssignmentHeader
        courseLabel={data?.assignment.courseTitle ?? ''}
        courseTitle=""
        isLoading={loading && !loadError}
        title="Analytics"
        meta={data?.assignment.title}
        actions={
          <>
            <FerpaToggle isFerpaHidden={isFerpaHidden} onToggleFerpa={onToggleFerpa} />
            {loading && !loadError ? (
              <Skeleton variant="block" width="96px" height="32px" />
            ) : data && data.studentCount > 0 && (
              <button
                type="button"
                className={`${assignmentStyles.secondaryButton} ${styles.exportButton}`}
                onClick={onExport}
                disabled={isExporting || isFerpaHidden}
                title={isFerpaHidden ? TEXT.exportHidden : undefined}
              >
                {isExporting ? 'Exporting…' : 'Export CSV'}
              </button>
            )}
          </>
        }
      />
      {loadError ? (
        <LoadError message={loadError} onRetry={onRetry} />
      ) : loading || !data ? (
        <AnalyticsSkeleton tiles={6} hasTabs />
      ) : data.studentCount === 0 || data.steps.length === 0 ? (
        <div className={assignmentStyles.notice}>
          {data.studentCount === 0 ? TEXT.noStudents : TEXT.noSteps}
        </div>
      ) : (
        <>
          <SummaryTiles data={data} onOpenFlagged={openFlagged} />
          <AnalyticsTabs tabs={TABS} tab={tab} onTabChange={onTabChange}>
            {tab === 'overview' && <OverviewTab data={data} stepHref={props.stepHref} />}
            {tab === 'steps' && <StepsTab data={data} stepHref={props.stepHref} />}
            {tab === 'time' && <TimeTab data={data} stepHref={props.stepHref} isFerpaHidden={isFerpaHidden} />}
            {tab === 'students' && (
              <StudentsTab
                data={data}
                stepHref={props.stepHref}
                studentHref={props.studentHref}
                timeline={props.timeline}
                isFlaggedFirst={showFlagged}
                isFerpaHidden={isFerpaHidden}
              />
            )}
          </AnalyticsTabs>
        </>
      )}
    </div>
  );
}

interface TabProps {
  data: AssignmentAnalyticsDto;
  stepHref: (stepId: number) => string;
}

function SummaryTiles({ data, onOpenFlagged }: { data: AssignmentAnalyticsDto; onOpenFlagged: () => void }) {
  const { studentCount, startedCount, finishedCount, onTimeCount } = data;
  const grades = data.grades.summary;
  const flagged = data.students.filter((s) => needsAttention(s.flags)).length;
  return (
    <StatTiles
      tiles={[
        {
          label: TEXT.averageGrade,
          value: formatPercent(grades?.mean),
          sub: grades ? `Median ${formatPercent(grades.median)}` : TEXT.noGrades,
        },
        {
          label: TEXT.finished,
          value: `${finishedCount} of ${studentCount}`,
          sub: `${startedCount - finishedCount} in progress`,
        },
        data.assignment.dueDate
          ? {
              label: TEXT.onTime,
              value: finishedCount > 0 ? formatPercent(share(onTimeCount, finishedCount)) : '—',
              sub: `${finishedCount - onTimeCount} finished late`,
            }
          : { label: TEXT.onTime, value: '—', sub: 'No due date' },
        {
          label: TEXT.typicalTime,
          value: formatMinutes(data.minutes?.median),
          sub: data.minutes ? `${formatMinutes(data.minutes.q1)}–${formatMinutes(data.minutes.q3)}` : undefined,
          info: TEXT.typicalTimeInfo,
        },
        {
          label: TEXT.attempts,
          value: String(data.totalAttempts),
          sub: startedCount > 0 ? `${formatNumber(data.totalAttempts / startedCount)} per student` : undefined,
        },
        {
          label: TEXT.needAttention,
          value: String(flagged),
          sub: `${formatPercent(share(flagged, studentCount))} of class`,
          info: TEXT.needAttentionInfo,
          onClick: onOpenFlagged,
        },
      ]}
    />
  );
}

/** The class split by how far each student is with a step. */
function stepProgressRow(step: StepStatsDto, studentCount: number, href: string): StackRow {
  const { completed, waiting, attempted, opened } = step;
  const working = step.takesSubmission ? Math.max(0, attempted - completed - waiting) : 0;
  const onlyOpened = Math.max(0, opened - completed - waiting - working);
  return {
    id: step.stepId,
    label: stepLabel(step),
    href,
    end: formatPercent(share(completed, studentCount)),
    parts: [
      { label: STATE_LABEL.COMPLETED, value: completed, tone: 'strong' },
      { label: STATE_LABEL.WAITING, value: waiting, tone: 'soft' },
      { label: STATE_LABEL.IN_PROGRESS, value: working, tone: 'warn' },
      { label: STATE_LABEL.OPENED, value: onlyOpened, tone: 'muted' },
      { label: STATE_LABEL.NOT_STARTED, value: studentCount - opened, tone: 'empty' },
    ],
  };
}

function OverviewTab({ data, stepHref }: TabProps) {
  // Unfinished work drags grades down, so once enough have finished they are shown first
  const [scope, setScope] = useState<'finished' | 'all'>(data.finishedCount >= 5 ? 'finished' : 'all');
  const distribution = scope === 'finished' ? data.finishedGrades : data.grades;
  const graded = data.steps.filter((s) => s.takesSubmission);
  const progress = data.steps.map((s) => stepProgressRow(s, data.studentCount, stepHref(s.stepId)));

  return (
    <>
      <Findings insights={data.insights} steps={data.steps} stepHref={stepHref} />
      <div className={styles.charts}>
        <ChartCard
          title={TEXT.gradeSpread}
          info={TEXT.gradeSpreadInfo}
          isWide
          emptyText={data.grades.summary ? null : TEXT.noGrades}
          controls={
            data.grades.summary && (
              <Choice
                label="Students"
                options={[
                  { key: 'finished', label: `${TEXT.finishedOnly} (${data.finishedGrades.summary?.count ?? 0})` },
                  { key: 'all', label: `${TEXT.everyoneGraded} (${data.grades.summary.count})` },
                ]}
                value={scope}
                onChange={setScope}
              />
            )
          }
          table={histogramTable([
            { label: TEXT.finishedOnly, bins: data.finishedGrades.bins },
            { label: TEXT.everyoneGraded, bins: data.grades.bins },
          ])}
        >
          {distribution.summary ? (
            <div className={styles.withFacts}>
              <GradeHistogram distribution={distribution} />
              <GradeFacts summary={distribution.summary} />
            </div>
          ) : (
            <p className={styles.quietNote}>{TEXT.noGrades}</p>
          )}
        </ChartCard>
        <ChartCard
          title={TEXT.progressByStep}
          legend={STATE_LEGEND}
          table={{
            head: ['Step', ...progress[0].parts.map((p) => p.label)],
            rows: progress.map((r) => [r.label, ...r.parts.map((p) => p.value)]),
          }}
        >
          <StackedRows rows={progress} />
        </ChartCard>
        <ChartCard
          title={TEXT.gradesByStep}
          info={TEXT.gradesByStepInfo}
          emptyText={graded.some((s) => s.score) ? null : TEXT.noGrades}
          table={summaryTable(graded, (s) => s.score, formatPercent)}
        >
          <BoxPlot
            rows={graded.map((s) => ({
              id: s.stepId,
              label: stepLabel(s),
              href: stepHref(s.stepId),
              summary: s.score,
            }))}
            max={100}
            format={formatPercent}
          />
        </ChartCard>
      </div>
    </>
  );
}

function summaryTable(
  steps: StepStatsDto[],
  pick: (step: StepStatsDto) => StepStatsDto['score'],
  format: (value: number | null | undefined) => string
) {
  return {
    head: ['Step', 'Students', 'Average', 'Median', 'Min', '25th', '75th', 'Max'],
    rows: steps.map((step) => {
      const s = pick(step);
      return [
        stepLabel(step),
        s?.count ?? 0,
        ...[s?.mean, s?.median, s?.min, s?.q1, s?.q3, s?.max].map((value) => format(value)),
      ];
    }),
  };
}

function StepsTab({ data, stepHref }: TabProps) {
  const both = data.steps.filter((s) => s.score && s.minutes);
  const longest = niceMinutes(Math.max(1, ...both.map((s) => s.minutes?.median ?? 0)) * 1.08);
  return (
    <>
      <section className={styles.tableCard} aria-label={TEXT.stepNumbers}>
        <div className={styles.tableHead}>
          <h2 className={styles.cardTitle}>{TEXT.stepNumbers}</h2>
        </div>
        <div className={styles.tableScroll}>
          <table className={`${styles.table} ${styles.stepTable}`}>
            <thead>
              <tr>
                <th scope="col">Step</th>
                <th scope="col">Completed</th>
                <th scope="col">Average grade</th>
                <th scope="col">Avg. attempts</th>
                <th scope="col">
                  First try
                  <InfoTip label="First try">{TEXT.firstTryInfo}</InfoTip>
                </th>
                <th scope="col">Median time</th>
                <th scope="col">Stuck</th>
                <th scope="col">Grading errors</th>
                <th scope="col">
                  Fit
                  <InfoTip label="Fit">{TEXT.fitInfo}</InfoTip>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.steps.map((s) => (
                <tr key={s.stepId}>
                  <th scope="row">
                    <AppLink href={stepHref(s.stepId)} className={styles.nameLink}>
                      {stepLabel(s)}
                    </AppLink>
                    <span className={styles.rowSub}>{plural(s.points, 'point')}</span>
                  </th>
                  <td data-label="Completed">
                    {s.completed} of {data.studentCount}
                  </td>
                  <td data-label="Average grade">{formatPercent(s.score?.mean)}</td>
                  <td data-label="Avg. attempts">{formatNumber(s.attempts?.mean)}</td>
                  <td data-label="First try">{formatPercent(s.firstTryPercent)}</td>
                  <td data-label="Median time">{formatMinutes(s.minutes?.median)}</td>
                  <td data-label="Stuck" className={s.stuck > 0 ? styles.problem : undefined}>
                    {s.takesSubmission ? s.stuck : '—'}
                  </td>
                  <td data-label="Grading errors" className={s.gradingErrors > 0 ? styles.problem : undefined}>
                    {s.takesSubmission ? s.gradingErrors : '—'}
                  </td>
                  <td data-label="Fit">{s.discrimination === null ? '—' : s.discrimination.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <div className={styles.charts}>
        <ChartCard
          title={TEXT.effortVsGrade}
          info={TEXT.effortVsGradeInfo}
          emptyText={both.length === 0 ? TEXT.noTimes : null}
        >
          <Scatter
            points={both.map((s) => ({
              id: s.stepId,
              x: s.minutes?.median ?? 0,
              y: s.score?.mean ?? 0,
              label: String(s.number),
              tip: `${stepName(s)}\nMedian time: ${formatMinutes(s.minutes?.median)}\nAverage grade: ${formatPercent(s.score?.mean)}`,
            }))}
            xDomain={[0, longest]}
            yDomain={[0, 100]}
            formatX={formatMinutes}
            formatY={formatPercent}
            xTitle={TEXT.typicalTime}
            yTitle={TEXT.averageGrade}
          />
        </ChartCard>
        <AttemptsByStep steps={data.steps} stepHref={stepHref} />
      </div>
    </>
  );
}

function AttemptsByStep({ steps, stepHref }: { steps: StepStatsDto[]; stepHref: (id: number) => string }) {
  const tried = steps.filter((s) => s.attempts);
  // A multiple of 4, so every gridline is a whole attempt
  const most = Math.ceil(Math.max(4, ...tried.map((s) => s.attempts?.max ?? 0)) / 4) * 4;
  return (
    <ChartCard
      title="Attempts by step"
      info={TEXT.gradesByStepInfo}
      emptyText={tried.length === 0 ? TEXT.noSubmissions : null}
      table={summaryTable(tried, (s) => s.attempts, formatNumber)}
    >
      <BoxPlot
        rows={tried.map((s) => ({
          id: s.stepId,
          label: stepLabel(s),
          href: stepHref(s.stepId),
          summary: s.attempts,
        }))}
        max={most}
        format={formatNumber}
      />
    </ChartCard>
  );
}

type GradeDriver = 'lead' | 'minutes' | 'attempts';

function TimeTab({ data, stepHref, isFerpaHidden }: TabProps & { isFerpaHidden: boolean }) {
  const [driver, setDriver] = useState<GradeDriver>(data.leadVsGrade.count > 0 ? 'lead' : 'minutes');
  const timed = data.steps.filter((s) => s.minutes);
  // Half again past the slowest quarter; one sitting left open all day would flatten the rest
  const reach = niceMinutes(Math.max(1, ...timed.map((s) => (s.minutes?.q3 ?? 0) * 1.5)));
  const totalMinutes = timed.reduce((sum, s) => sum + (s.minutes?.median ?? 0), 0);

  const finished = data.students.filter((s) => s.progress === 'FINISHED' && s.percent !== null);
  const drivers = {
    lead: {
      axis: TEXT.leadAxis,
      correlation: data.leadVsGrade,
      value: (s: (typeof finished)[number]) => (s.leadHours === null ? null : s.leadHours / 24),
      format: (days: number) => `${formatNumber(days)} d`,
    },
    minutes: {
      axis: TEXT.minutesAxis,
      correlation: data.minutesVsGrade,
      value: (s: (typeof finished)[number]) => s.minutes,
      format: formatMinutes,
    },
    attempts: {
      axis: TEXT.attemptsAxis,
      correlation: data.attemptsVsGrade,
      value: (s: (typeof finished)[number]) => s.attempts,
      format: formatNumber,
    },
  }[driver];
  const points = finished.flatMap((s) => {
    const x = drivers.value(s);
    return x === null || s.percent === null
      ? []
      : [
          {
            id: s.id,
            x,
            y: s.percent,
            tip: isFerpaHidden
              ? undefined
              : `${formatUserName(s)}\n${drivers.axis}: ${drivers.format(x)}\nGrade: ${formatPercent(s.percent)}`,
          },
        ];
  });
  const xs = points.map((p) => p.x);
  const top = Math.max(1, ...xs);
  const xDomain: [number, number] =
    driver === 'lead' ? [Math.min(0, Math.floor(Math.min(...xs, 0))), Math.ceil(top)] : [0, driver === 'minutes' ? niceMinutes(top) : niceCeiling(top)];
  const lowest = Math.min(100, ...points.map((p) => p.y));

  return (
    <div className={styles.charts}>
      <ChartCard
        title={TEXT.timeByStep}
        info={TEXT.timeByStepInfo}
        emptyText={timed.length === 0 ? TEXT.noTimes : null}
        table={summaryTable(timed, (s) => s.minutes, formatMinutes)}
      >
        <BoxPlot
          rows={timed.map((s) => ({
            id: s.stepId,
            label: stepLabel(s),
            href: stepHref(s.stepId),
            summary: s.minutes,
          }))}
          max={reach}
          format={formatMinutes}
        />
      </ChartCard>
      <ChartCard
        title={TEXT.timeVsPoints}
        info={TEXT.timeVsPointsInfo}
        emptyText={timed.length === 0 ? TEXT.noTimes : null}
        legend={[
          { label: 'Time', tone: 'strong' },
          { label: 'Points', tone: 'muted' },
        ]}
      >
        <PairedBars
          rows={data.steps.map((s) => ({
            id: s.stepId,
            label: stepLabel(s),
            href: stepHref(s.stepId),
            first: share(s.minutes?.median ?? 0, totalMinutes),
            second: share(s.points, data.totalPoints),
          }))}
          firstLabel="Share of time"
          secondLabel="Share of points"
          format={formatPercent}
        />
      </ChartCard>
      <ActivityCharts activity={data.activity} dueDate={data.assignment.dueDate} />
      <ChartCard
        title={TEXT.whatGoesWithGrades}
        info={TEXT.whatGoesWithGradesInfo}
        isWide
        controls={
          <Choice
            label="Compare grades with"
            options={[
              { key: 'lead', label: 'Start time' },
              { key: 'minutes', label: 'Active time' },
              { key: 'attempts', label: 'Attempts' },
            ]}
            value={driver}
            onChange={setDriver}
          />
        }
      >
        {points.length === 0 ? (
          <p className={styles.quietNote}>{TEXT.noGrades}</p>
        ) : (
          <>
            <p className={styles.chartNote}>{correlationText(drivers.correlation.r)}</p>
            <Scatter
              points={points}
              xDomain={xDomain}
              yDomain={[Math.max(0, Math.floor((lowest - 5) / 20) * 20), 100]}
              formatX={drivers.format}
              formatY={formatPercent}
              xTitle={drivers.axis}
              yTitle="Grade"
              hasTrend={drivers.correlation.r !== null}
            />
          </>
        )}
      </ChartCard>
    </div>
  );
}

interface StudentsTabProps extends TabProps {
  studentHref: (studentId: number) => string;
  timeline: TimelineState;
  isFlaggedFirst: boolean;
  isFerpaHidden: boolean;
}

function StudentsTab({
  data,
  stepHref,
  studentHref,
  timeline,
  isFlaggedFirst,
  isFerpaHidden,
}: StudentsTabProps) {
  const stepNames = new Map(data.steps.map((s) => [s.stepId, { number: s.number, label: stepLabel(s) }]));
  return (
    <>
      <StudentMatrix
        title={TEXT.students}
        initialFlagged={isFlaggedFirst}
        metrics={['grade', 'attempts', 'minutes']}
        studentHref={studentHref}
        isFerpaHidden={isFerpaHidden}
        columns={data.steps.map((s) => ({
          id: s.stepId,
          short: String(s.number),
          label: stepLabel(s),
          href: stepHref(s.stepId),
        }))}
        students={data.students.map((s) => ({
          ...s,
          cells: s.cells.map((cell) => ({
            ...cell,
            stateLabel: STATE_LABEL[cell.state],
            isUntouched: cell.state === 'NOT_STARTED',
          })),
        }))}
      />
      {timeline.error ? (
        <LoadError message={timeline.error} onRetry={timeline.onRetry} />
      ) : (
        <ChartCard
          title={TEXT.timeline}
          info={TEXT.timelineInfo}
          emptyText={timeline.data?.total === 0 ? TEXT.noSubmissions : null}
        >
          {timeline.data ? (
            <div className={timeline.loading ? styles.stale : undefined}>
              <TimelineChart
                timeline={timeline.data}
                dueDate={data.assignment.dueDate}
                stepNames={stepNames}
                isFerpaHidden={isFerpaHidden}
              />
              <Pager
                {...timeline.data}
                onPageChange={timeline.onPageChange}
                disabled={timeline.loading}
                label="Timeline pages"
              />
            </div>
          ) : (
            <ChartSkeleton />
          )}
        </ChartCard>
      )}
    </>
  );
}
