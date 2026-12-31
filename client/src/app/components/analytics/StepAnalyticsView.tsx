'use client';

import { AnalyticsSkeleton } from './AnalyticsSkeleton';
import { useState } from 'react';
import { AppLink } from '@/app/components/app-link';
import type { StepAnalyticsDto, StepStudentDto } from '@/lib/api/analytics.api';
import { AssignmentHeader } from '@/app/components/assignment/AssignmentHeader';
import { LoadError } from '@/app/components/load-error';
import { Pager, usePagedList } from '@/app/components/pager';
import { InfoTip } from '@/app/components/tooltip';
import { formatUserName } from '@/lib/userName';
import { ActivityCharts, binRange, Choice, histogramTable, StatTiles } from './AnalyticsParts';
import { ChartCard } from './charts/ChartCard';
import { ColumnChart } from './charts/ColumnChart';
import { PercentLines } from './charts/PlaneCharts';
import { FLAG_LABEL, FLAG_REASON, STATE_LABEL, TEXT } from './copy';
import { Blurred, FerpaToggle, useFerpaOrder, type FerpaProps } from './Ferpa';
import {
  formatMinutes,
  formatMoment,
  formatNumber,
  formatPercent,
  formatWait,
  plural,
  share,
  stepName,
} from './types';
import assignmentStyles from '@/app/components/assignment/AssignmentPage.module.css';
import styles from './analytics.module.css';

export interface StepAnalyticsViewProps extends FerpaProps {
  data: StepAnalyticsDto | null;
  loading: boolean;
  loadError: string | null;
  onRetry: () => void;
  assignmentHref: string;
  stepHref: (stepId: number) => string;
  studentHref: (studentId: number) => string;
}

export function StepAnalyticsView({
  data,
  loading,
  loadError,
  onRetry,
  assignmentHref,
  stepHref,
  studentHref,
  isFerpaHidden,
  onToggleFerpa,
}: StepAnalyticsViewProps) {
  return (
    <div className={styles.page}>
      <AssignmentHeader
        courseLabel={data?.assignment.courseTitle ?? ''}
        courseTitle={data?.assignment.title ?? ''}
        isLoading={loading && !loadError} title={data ? stepName(data.step) : loading ? '' : 'Step analytics'}
        meta={
          data ? `Step ${data.step.number} of ${data.stepCount} · ${plural(data.step.points, 'point')}` : undefined
        }
        actions={
          <>
            <AppLink href={assignmentHref} className={assignmentStyles.secondaryButton}>
              All steps
            </AppLink>
            {data && data.previousStepId !== null && (
              <AppLink href={stepHref(data.previousStepId)} className={assignmentStyles.secondaryButton}>
                Previous
              </AppLink>
            )}
            {data && data.nextStepId !== null && (
              <AppLink href={stepHref(data.nextStepId)} className={assignmentStyles.secondaryButton}>
                Next
              </AppLink>
            )}
            <FerpaToggle isFerpaHidden={isFerpaHidden} onToggleFerpa={onToggleFerpa} />
          </>
        }
      />
      {loadError ? (
        <LoadError message={loadError} onRetry={onRetry} />
      ) : loading || !data ? (
        <AnalyticsSkeleton tiles={6} />
      ) : data.studentCount === 0 ? (
        <div className={assignmentStyles.notice}>{TEXT.noStudents}</div>
      ) : (
        <Content data={data} studentHref={studentHref} isFerpaHidden={isFerpaHidden} />
      )}
    </div>
  );
}

function Content({
  data,
  studentHref,
  isFerpaHidden,
}: {
  data: StepAnalyticsDto;
  studentHref: (id: number) => string;
  isFerpaHidden: boolean;
}) {
  const { step, studentCount } = data;
  const completed = {
    label: 'Completed',
    value: `${step.completed} of ${studentCount}`,
    sub: `${formatPercent(share(step.completed, studentCount))} of class`,
  };
  const time = {
    label: TEXT.typicalTime,
    value: formatMinutes(step.minutes?.median),
    sub: step.minutes ? `${formatMinutes(step.minutes.q1)}–${formatMinutes(step.minutes.q3)}` : undefined,
    info: TEXT.timeByStepInfo,
  };

  return (
    <>
      <StatTiles
        tiles={
          step.takesSubmission
            ? [
                completed,
                {
                  label: TEXT.averageGrade,
                  value: formatPercent(step.score?.mean),
                  sub: step.score ? `Median ${formatPercent(step.score.median)}` : TEXT.noGrades,
                },
                {
                  label: 'First try',
                  value: formatPercent(step.firstTryPercent),
                  sub: `${step.attempted} attempted`,
                  info: TEXT.firstTryInfo,
                },
                {
                  label: 'Avg. attempts',
                  value: formatNumber(step.attempts?.mean),
                  sub: step.attempts ? `Max: ${step.attempts.max}` : undefined,
                },
                time,
                {
                  label: FLAG_LABEL.STUCK,
                  value: String(step.stuck),
                  sub: `${formatPercent(share(step.stuck, studentCount))} of class`,
                  info: FLAG_REASON.STUCK,
                },
              ]
            : [
                completed,
                { label: 'Opened', value: `${step.opened} of ${studentCount}` },
                time,
                { label: 'Reopened', value: String(step.returned), sub: 'After completion' },
              ]
        }
      />
      {!step.takesSubmission && <p className={styles.quietNote}>{TEXT.notScored}</p>}
      <div className={styles.charts}>
        {step.takesSubmission && <AttemptCharts data={data} />}
        <TimeChart data={data} />
        {step.takesSubmission && <FeedbackCard data={data} />}
        {step.takesSubmission && <GradingCard data={data} isFerpaHidden={isFerpaHidden} />}
        {step.takesSubmission && (
          <ActivityCharts activity={data.activity} dueDate={data.assignment.dueDate} />
        )}
      </div>
      <StepStudents
        students={data.students}
        isScored={step.takesSubmission}
        studentHref={studentHref}
        isFerpaHidden={isFerpaHidden}
      />
    </>
  );
}

function AttemptCharts({ data }: { data: StepAnalyticsDto }) {
  const { firstGrades, finalGrades, attemptBars, attemptProgress } = data;
  const hasGrades = finalGrades.summary !== null;
  const last = attemptBars.length;
  // The server puts everyone past ten attempts in the tenth bar
  const attemptLabel = (attempts: number) => (attempts === 10 && last === 10 ? '10+' : String(attempts));
  return (
    <>
      <ChartCard
        title={TEXT.firstVsKept}
        emptyText={hasGrades ? null : TEXT.noGrades}
        legend={[
          { label: `First attempt (avg. ${formatPercent(firstGrades.summary?.mean)})`, tone: 'muted' },
          { label: `Final grade (avg. ${formatPercent(finalGrades.summary?.mean)})`, tone: 'strong' },
        ]}
        table={histogramTable([
          { label: 'First attempt', bins: firstGrades.bins },
          { label: 'Final grade', bins: finalGrades.bins },
        ])}
      >
        <ColumnChart
          isGrouped
          columns={finalGrades.bins.map((final, i) => ({
            label: binRange(i),
            shortLabel: String(i * 10),
            tip: `${binRange(i)}%\nFirst attempt: ${plural(firstGrades.bins[i], 'student')}\nFinal grade: ${plural(final, 'student')}`,
            parts: [
              { value: firstGrades.bins[i], tone: 'muted' },
              { value: final, tone: 'strong' },
            ],
          }))}
          xTitle="Grade (%)"
        />
      </ChartCard>
      <ChartCard
        title={TEXT.attemptsNeeded}
        info={TEXT.attemptsNeededInfo}
        emptyText={attemptBars.length === 0 ? TEXT.noSubmissions : null}
        legend={[
          { label: 'Completed', tone: 'strong' },
          { label: 'Not completed', tone: 'warn' },
        ]}
        table={{
          head: ['Attempts', 'Completed', 'Not completed'],
          rows: attemptBars.map((b) => [attemptLabel(b.attempts), b.completed, b.notCompleted]),
        }}
      >
        <ColumnChart
          columns={attemptBars.map((b) => ({
            label: attemptLabel(b.attempts),
            tip: `${attemptLabel(b.attempts)} ${b.attempts === 1 ? 'attempt' : 'attempts'}\nCompleted: ${b.completed}\nNot completed: ${b.notCompleted}`,
            parts: [
              { value: b.completed, tone: 'strong' },
              { value: b.notCompleted, tone: 'warn' },
            ],
          }))}
          xTitle="Attempts"
        />
      </ChartCard>
      <ChartCard
        title={TEXT.doRetriesHelp}
        info={TEXT.doRetriesHelpInfo}
        emptyText={attemptProgress.length === 0 ? TEXT.noSubmissions : null}
        legend={[
          { label: 'Completed by attempt', tone: 'strong', isLine: true },
          { label: 'Average grade', tone: 'muted', isLine: true },
        ]}
        table={{
          head: ['Attempt', 'Students', 'Average grade', 'Completed'],
          rows: attemptProgress.map((p) => [
            p.attempt,
            p.students,
            formatPercent(p.meanPercent),
            formatPercent(p.completedPercent),
          ]),
        }}
      >
        <PercentLines
          labels={attemptProgress.map((p) => String(p.attempt))}
          series={[
            { label: 'grade', tone: 'muted', values: attemptProgress.map((p) => p.meanPercent) },
            { label: 'completed', tone: 'strong', values: attemptProgress.map((p) => p.completedPercent) },
          ]}
          tips={attemptProgress.map(
            (p) =>
              `Attempt ${p.attempt}\n${plural(p.students, 'student')}\nAverage grade: ${formatPercent(p.meanPercent)}\nCompleted: ${formatPercent(p.completedPercent)}`
          )}
          xTitle="Attempt"
        />
      </ChartCard>
    </>
  );
}

function TimeChart({ data }: { data: StepAnalyticsDto }) {
  const { minutesBins, step } = data;
  const count = step.minutes?.count ?? 0;
  const labelEvery = Math.ceil(minutesBins.length / 7);
  const range = (from: number, to: number | null) =>
    to === null ? `${formatMinutes(from)}+` : `${formatMinutes(from)}–${formatMinutes(to)}`;
  return (
    <ChartCard
      title={TEXT.timeSpent}
      info={TEXT.timeByStepInfo}
      isWide={!step.takesSubmission}
      emptyText={minutesBins.length === 0 ? TEXT.noTimes : null}
      table={{
        head: ['Time', 'Students'],
        rows: minutesBins.map((b) => [range(b.from, b.to), b.count]),
      }}
    >
      <ColumnChart
        columns={minutesBins.map((b, i) => ({
          label: i % labelEvery === 0 ? formatMinutes(b.from) : '',
          tip: `${range(b.from, b.to)}\n${plural(b.count, 'student')}`,
          parts: [{ value: b.count, tone: 'strong' }],
        }))}
      />
      {step.measuredTimes < count && (
        <p className={styles.chartNote}>
          {step.measuredTimes === 0
            ? 'Estimated from submission times'
            : `${count - step.measuredTimes} of ${count} times estimated`}
        </p>
      )}
    </ChartCard>
  );
}

/** The feedback lines most students lost points with. */
function FeedbackCard({ data }: { data: StepAnalyticsDto }) {
  const most = Math.max(1, ...data.feedback.map((f) => f.students));
  return (
    <ChartCard
      title={TEXT.commonMistakes}
      info={TEXT.commonMistakesInfo}
      emptyText={data.feedback.length === 0 ? TEXT.noMistakes : null}
    >
      <ol className={styles.mistakes}>
        {data.feedback.map((theme) => (
          <li key={theme.text}>
            <span className={styles.mistakeText}>{theme.text}</span>
            <span className={styles.mistakeBar} aria-hidden="true">
              <i style={{ width: `${(theme.students / most) * 100}%` }} />
              <i className={styles.mistakeOpen} style={{ width: `${(theme.unresolved / most) * 100}%` }} />
            </span>
            <span className={styles.mistakeCount}>
              {plural(theme.students, 'student')} · {theme.unresolved} still open
            </span>
          </li>
        ))}
      </ol>
    </ChartCard>
  );
}

function GradingCard({ data, isFerpaHidden }: { data: StepAnalyticsDto; isFerpaHidden: boolean }) {
  const { errors, retryGap, gradingWait, quickRetries, retries } = data;
  return (
    <ChartCard title="Retries and grading">
      <dl className={`${styles.facts} ${styles.factsRow}`}>
        <div>
          <dt>{TEXT.retryPace}</dt>
          <dd>{formatWait(retryGap?.median)}</dd>
        </div>
        <div>
          <dt>
            {TEXT.quickRetries}
            <InfoTip label={TEXT.quickRetries}>{TEXT.quickRetriesInfo}</InfoTip>
          </dt>
          <dd>{retries > 0 ? `${quickRetries} of ${retries}` : '—'}</dd>
        </div>
        <div>
          <dt>{TEXT.gradingWait}</dt>
          <dd>{formatWait(gradingWait?.median)}</dd>
        </div>
      </dl>
      <h3 className={styles.subTitle}>{TEXT.gradingErrors}</h3>
      {errors.length === 0 ? (
        <p className={styles.quietNote}>{TEXT.noErrors}</p>
      ) : (
        <ul className={styles.errors}>
          {errors.map((error) => (
            <li key={error.reason}>
              {/* Can quote one student's code or file names */}
              <span>{isFerpaHidden ? <Blurred kind="text" /> : error.reason}</span>
              <span className={styles.mistakeCount}>
                {plural(error.attempts, 'attempt')} · {plural(error.students, 'student')}
              </span>
            </li>
          ))}
        </ul>
      )}
    </ChartCard>
  );
}

const STUDENTS_PAGE_SIZE = 25;

/** Grades of one student's attempts as small bars, oldest first. */
function Trail({ grades }: { grades: number[] }) {
  if (grades.length === 0) return <>—</>;
  return (
    <span className={styles.trail} role="img" aria-label={grades.map((g) => formatPercent(g)).join(', ')}>
      {grades.map((grade, i) => (
        <i key={i} style={{ height: `${Math.max(8, Math.min(100, grade))}%` }} title={formatPercent(grade)} />
      ))}
    </span>
  );
}

type StudentSort = 'name' | 'attempts' | 'minutes' | 'percent';

function StepStudents({
  students,
  isScored,
  studentHref,
  isFerpaHidden,
}: {
  students: StepStudentDto[];
  isScored: boolean;
  studentHref: (id: number) => string;
  isFerpaHidden: boolean;
}) {
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<StudentSort>('name');
  const [isStuckOnly, setIsStuckOnly] = useState(false);
  const rows = useFerpaOrder(students, isFerpaHidden);
  // Searching for a name would show whose row is left
  const query = isFerpaHidden ? '' : search.trim().toLowerCase();
  const visible = rows
    .filter(
      (s) =>
        (!isStuckOnly || s.isStuck) && (!query || `${formatUserName(s)} ${s.email}`.toLowerCase().includes(query))
    )
    .sort((a, b) =>
      sort === 'name'
        ? 0
        : sort === 'percent'
          ? // Lowest first: those are the ones to look at. No grade goes last
            (a.percent ?? Infinity) - (b.percent ?? Infinity) || 0
          : (b[sort] ?? -1) - (a[sort] ?? -1)
    );
  const { pageItems, pager, listRef } = usePagedList(visible, {
    pageSize: STUDENTS_PAGE_SIZE,
    resetKey: `${query} ${sort} ${isStuckOnly}`,
  });
  const stuckCount = students.filter((s) => s.isStuck).length;

  return (
    <section className={styles.tableCard} aria-label={TEXT.students}>
      <div className={styles.tableHead}>
        <h2 className={styles.cardTitle}>{TEXT.students}</h2>
        <Choice
          label="Sort by"
          options={[
            { key: 'name', label: 'Name' },
            ...(isScored
              ? [
                  { key: 'percent' as const, label: 'Lowest grade' },
                  { key: 'attempts' as const, label: 'Most attempts' },
                ]
              : []),
            { key: 'minutes', label: 'Most time' },
          ]}
          value={sort}
          onChange={setSort}
        />
      </div>
      <div className={styles.filters}>
        <input
          type="search"
          className={styles.search}
          placeholder={isFerpaHidden ? TEXT.searchHidden : 'Search by name or email'}
          aria-label="Search students"
          disabled={isFerpaHidden}
          value={isFerpaHidden ? '' : search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {stuckCount > 0 && (
          <Choice
            label="Filter students"
            options={[
              { key: 'all', label: 'All' },
              { key: 'stuck', label: `Stuck (${stuckCount})` },
            ]}
            value={isStuckOnly ? 'stuck' : 'all'}
            onChange={(value) => setIsStuckOnly(value === 'stuck')}
          />
        )}
      </div>
      {visible.length === 0 ? (
        <p className={styles.tableEmpty}>{TEXT.noMatches}</p>
      ) : (
        <div className={styles.tableScroll} ref={listRef}>
          <table className={`${styles.table} ${styles.stepTable}`}>
            <thead>
              <tr>
                <th scope="col">Student</th>
                <th scope="col">Status</th>
                {isScored && <th scope="col">Attempts</th>}
                {isScored && <th scope="col">Attempt grades</th>}
                {isScored && <th scope="col">Final grade</th>}
                <th scope="col">Time</th>
                <th scope="col">Last active</th>
              </tr>
            </thead>
            <tbody>
              {pageItems.map((s) => (
                <tr key={s.id}>
                  <th scope="row">
                    {isFerpaHidden ? (
                      <Blurred kind="name" />
                    ) : (
                      <AppLink href={studentHref(s.id)} className={styles.nameLink}>
                        {formatUserName(s, 'Student')}
                      </AppLink>
                    )}
                  </th>
                  <td data-label="Status" className={s.isStuck && !isFerpaHidden ? styles.problem : undefined}>
                    {isFerpaHidden ? <Blurred kind="label" /> : s.isStuck ? 'Stuck' : STATE_LABEL[s.state]}
                  </td>
                  {isScored && <td data-label="Attempts">{isFerpaHidden ? <Blurred /> : s.attempts || '—'}</td>}
                  {isScored && (
                    <td data-label="Attempt grades">
                      {isFerpaHidden ? <Blurred /> : <Trail grades={s.trail} />}
                    </td>
                  )}
                  {isScored && <td data-label="Final grade">{isFerpaHidden ? <Blurred /> : formatPercent(s.percent)}</td>}
                  <td data-label="Time">
                    {isFerpaHidden ? <Blurred /> : formatMinutes(s.minutes)}
                    {!isFerpaHidden && s.minutes !== null && !s.isMeasured && <span className={styles.estimate}> est.</span>}
                  </td>
                  <td data-label="Last active">{isFerpaHidden ? <Blurred kind="label" /> : formatMoment(s.lastActiveAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager {...pager} label="Student pages" />
    </section>
  );
}
