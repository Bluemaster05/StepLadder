'use client';

import { AnalyticsSkeleton } from './AnalyticsSkeleton';
import { AppLink } from '@/app/components/app-link';
import type { CourseAnalyticsDto } from '@/lib/api/analytics.api';
import { AssignmentHeader } from '@/app/components/assignment/AssignmentHeader';
import { LoadError } from '@/app/components/load-error';
import { formatUserName } from '@/lib/userName';
import { ActivityCharts, GradeFacts, GradeHistogram, histogramTable, StatTiles } from './AnalyticsParts';
import { ChartCard } from './charts/ChartCard';
import { BoxPlot, StackedRows } from './charts/RowCharts';
import { Scatter } from './charts/PlaneCharts';
import { correlationText, PROGRESS_LABEL, TEXT } from './copy';
import { FerpaToggle, type FerpaProps } from './Ferpa';
import { StudentMatrix } from './StudentMatrix';
import { formatDay, formatMinutes, formatNumber, formatPercent, needsAttention, niceMinutes, plural, share } from './types';
import assignmentStyles from '@/app/components/assignment/AssignmentPage.module.css';
import styles from './analytics.module.css';

export interface CourseAnalyticsViewProps extends FerpaProps {
  data: CourseAnalyticsDto | null;
  loading: boolean;
  loadError: string | null;
  onRetry: () => void;
  assignmentHref: (assignmentId: number) => string;
  studentHref: (studentId: number) => string;
}

export function CourseAnalyticsView({
  data,
  loading,
  loadError,
  onRetry,
  assignmentHref,
  studentHref,
  isFerpaHidden,
  onToggleFerpa,
}: CourseAnalyticsViewProps) {
  return (
    <div className={styles.page}>
      <AssignmentHeader
        courseLabel=""
        courseTitle={data?.courseTitle ?? ''}
        isLoading={loading && !loadError}
        title="Course analytics"
        meta={
          data
            ? `${plural(data.studentCount, 'student')} · ${plural(data.assignments.length, 'published assignment')}`
            : undefined
        }
        actions={<FerpaToggle isFerpaHidden={isFerpaHidden} onToggleFerpa={onToggleFerpa} />}
      />
      {loadError ? (
        <LoadError message={loadError} onRetry={onRetry} />
      ) : loading || !data ? (
        <AnalyticsSkeleton tiles={5} />
      ) : data.studentCount === 0 || data.assignments.length === 0 ? (
        <div className={assignmentStyles.notice}>
          {data.studentCount === 0 ? TEXT.noStudents : TEXT.noAssignments}
        </div>
      ) : (
        <Content
          data={data}
          assignmentHref={assignmentHref}
          studentHref={studentHref}
          isFerpaHidden={isFerpaHidden}
        />
      )}
    </div>
  );
}

function Content({
  data,
  assignmentHref,
  studentHref,
  isFerpaHidden,
}: {
  data: CourseAnalyticsDto;
  assignmentHref: (id: number) => string;
  studentHref: (id: number) => string;
  isFerpaHidden: boolean;
}) {
  const { assignments, students, studentCount } = data;
  const flagged = students.filter((s) => needsAttention(s.flags)).length;
  const expected = studentCount * assignments.length;
  const finished = assignments.reduce((sum, a) => sum + a.finishedCount, 0);
  const withDueDate = assignments.filter((a) => a.dueDate);
  const finishedDue = withDueDate.reduce((sum, a) => sum + a.finishedCount, 0);
  const onTime = withDueDate.reduce((sum, a) => sum + a.onTimeCount, 0);
  const timed = assignments.filter((a) => a.minutes);
  const reach = niceMinutes(Math.max(1, ...timed.map((a) => (a.minutes?.q3 ?? 0) * 1.5)));
  const points = students.flatMap((s) =>
    s.minutes === null || s.percent === null
      ? []
      : [
          {
            id: s.id,
            x: s.minutes,
            y: s.percent,
            tip: isFerpaHidden
              ? undefined
              : `${formatUserName(s)}\nActive time: ${formatMinutes(s.minutes)}\nGrade: ${formatPercent(s.percent)}`,
          },
        ]
  );
  const lowest = Math.min(100, ...points.map((p) => p.y));

  return (
    <>
      <StatTiles
        tiles={[
          {
            label: TEXT.averageGrade,
            value: formatPercent(data.grades.summary?.mean),
            sub: data.grades.summary ? `Median ${formatPercent(data.grades.summary.median)}` : TEXT.noGrades,
            info: TEXT.courseGradeInfo,
          },
          {
            label: 'Assignments finished',
            value: formatPercent(share(finished, expected)),
            sub: `${finished} of ${expected}`,
          },
          {
            label: TEXT.onTime,
            value: finishedDue > 0 ? formatPercent(share(onTime, finishedDue)) : '—',
            sub: `${finishedDue - onTime} finished late`,
          },
          {
            label: TEXT.attempts,
            value: String(data.totalAttempts),
            sub: `${formatNumber(data.totalAttempts / studentCount)} per student`,
          },
          {
            label: TEXT.needAttention,
            value: String(flagged),
            sub: `${formatPercent(share(flagged, studentCount))} of class`,
            info: TEXT.needAttentionInfo,
          },
        ]}
      />
      <div className={styles.charts}>
        <ChartCard
          title={TEXT.gradeSpread}
          info={TEXT.gradeSpreadInfo}
          isWide
          emptyText={data.grades.summary ? null : TEXT.noGrades}
          table={histogramTable([{ label: 'Students', bins: data.grades.bins }])}
        >
          {data.grades.summary && (
            <div className={styles.withFacts}>
              <GradeHistogram distribution={data.grades} />
              <GradeFacts summary={data.grades.summary} />
            </div>
          )}
        </ChartCard>
        <ChartCard
          title={TEXT.gradesByAssignment}
          info={TEXT.gradesByStepInfo}
          emptyText={assignments.some((a) => a.grades) ? null : TEXT.noGrades}
        >
          <BoxPlot
            rows={assignments.map((a) => ({
              id: a.id,
              label: a.title,
              href: assignmentHref(a.id),
              summary: a.grades,
            }))}
            max={100}
            format={formatPercent}
          />
        </ChartCard>
        <ChartCard
          title={TEXT.completionByAssignment}
          legend={[
            { label: PROGRESS_LABEL.FINISHED, tone: 'strong' },
            { label: PROGRESS_LABEL.IN_PROGRESS, tone: 'warn' },
            { label: PROGRESS_LABEL.NOT_STARTED, tone: 'empty' },
          ]}
        >
          <StackedRows
            rows={assignments.map((a) => ({
              id: a.id,
              label: a.title,
              href: assignmentHref(a.id),
              end: formatPercent(share(a.finishedCount, studentCount)),
              parts: [
                { label: PROGRESS_LABEL.FINISHED, value: a.finishedCount, tone: 'strong' },
                { label: PROGRESS_LABEL.IN_PROGRESS, value: a.startedCount - a.finishedCount, tone: 'warn' },
                { label: PROGRESS_LABEL.NOT_STARTED, value: studentCount - a.startedCount, tone: 'empty' },
              ],
            }))}
          />
        </ChartCard>
        <ChartCard
          title={TEXT.timeByAssignment}
          info={TEXT.typicalTimeInfo}
          emptyText={timed.length === 0 ? TEXT.noTimes : null}
        >
          <BoxPlot
            rows={timed.map((a) => ({
              id: a.id,
              label: a.title,
              href: assignmentHref(a.id),
              summary: a.minutes,
            }))}
            max={reach}
            format={formatMinutes}
          />
        </ChartCard>
        <ChartCard title={TEXT.timeVsGrade} emptyText={points.length === 0 ? TEXT.noTimes : null}>
          <p className={styles.chartNote}>{correlationText(data.minutesVsGrade.r)}</p>
          <Scatter
            points={points}
            xDomain={[0, niceMinutes(Math.max(1, ...points.map((p) => p.x)))]}
            yDomain={[Math.max(0, Math.floor((lowest - 5) / 20) * 20), 100]}
            formatX={formatMinutes}
            formatY={formatPercent}
            xTitle={TEXT.minutesAxis}
            yTitle="Grade"
            hasTrend={data.minutesVsGrade.r !== null}
          />
        </ChartCard>
      </div>
      <section className={styles.tableCard} aria-label={TEXT.assignmentNumbers}>
        <div className={styles.tableHead}>
          <h2 className={styles.cardTitle}>{TEXT.assignmentNumbers}</h2>
        </div>
        <div className={styles.tableScroll}>
          <table className={`${styles.table} ${styles.stepTable}`}>
            <thead>
              <tr>
                <th scope="col">Assignment</th>
                <th scope="col">Finished</th>
                <th scope="col">Average grade</th>
                <th scope="col">Median time</th>
                <th scope="col">Attempts</th>
                <th scope="col">Finished late</th>
                <th scope="col">Need attention</th>
              </tr>
            </thead>
            <tbody>
              {assignments.map((a) => (
                <tr key={a.id}>
                  <th scope="row">
                    <AppLink href={assignmentHref(a.id)} className={styles.nameLink}>
                      {a.title}
                    </AppLink>
                    <span className={styles.rowSub}>
                      {[a.dueDate ? `Due ${formatDay(new Date(a.dueDate))}` : 'No due date', plural(a.stepCount, 'step')].join(' · ')}
                    </span>
                  </th>
                  <td data-label="Finished">
                    {a.finishedCount} of {studentCount}
                  </td>
                  <td data-label="Average grade">{formatPercent(a.grades?.mean)}</td>
                  <td data-label="Median time">{formatMinutes(a.minutes?.median)}</td>
                  <td data-label="Attempts">{a.totalAttempts}</td>
                  <td data-label="Finished late">{a.dueDate ? a.finishedCount - a.onTimeCount : '—'}</td>
                  <td data-label="Need attention">{a.flaggedCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <StudentMatrix
        title={TEXT.gradebook}
        metrics={['grade', 'minutes']}
        studentHref={studentHref}
        isFerpaHidden={isFerpaHidden}
        columns={assignments.map((a, i) => ({
          id: a.id,
          short: String(i + 1),
          label: a.title,
          href: assignmentHref(a.id),
        }))}
        students={students.map((s) => ({
          ...s,
          cells: s.cells.map((cell) => ({
            percent: cell.percent,
            minutes: cell.minutes,
            stateLabel: PROGRESS_LABEL[cell.progress],
            isUntouched: cell.progress === 'NOT_STARTED',
          })),
        }))}
      />
      <div className={styles.charts}>
        <ActivityCharts activity={data.activity} />
      </div>
    </>
  );
}
