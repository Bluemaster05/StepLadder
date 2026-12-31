import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { AssignmentAnalyticsDto, NumberSummaryDto, StepStatsDto } from '@/lib/api/analytics.api';
import { AssignmentAnalyticsView, type AssignmentAnalyticsViewProps } from './AssignmentAnalyticsView';
import { trendLine } from './charts/PlaneCharts';
import { insightText } from './copy';
import { StudentMatrix, type MatrixStudent } from './StudentMatrix';
import { bellCurve, formatMinutes, formatWait, needsAttention, niceCeiling, niceMinutes } from './types';

beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});

describe('formatting', () => {
  it('writes times the short way', () => {
    expect([null, 0, 0.4, 44, 59.6, 146, 120, 754].map(formatMinutes)).toEqual([
      '—',
      '0',
      '<1 min',
      '44 min',
      '1h',
      '2h 26m',
      '2h',
      '13h',
    ]);
    expect(formatWait(60 * 24 * 3)).toBe('3 days');
  });

  it('ends scales on round numbers', () => {
    expect([0, 1, 13, 41, 100].map(niceCeiling)).toEqual([1, 1, 15, 50, 100]);
    expect([3, 61, 1500].map(niceMinutes)).toEqual([4, 120, 2880]);
  });

  it('draws a bell curve that holds as many students as the bars', () => {
    const summary = { mean: 50, stdDev: 10, count: 40 };
    const inBars = Array.from({ length: 10 }, (_, i) => bellCurve(summary, 10, i * 10 + 5));
    expect(inBars.reduce((a, b) => a + b, 0)).toBeCloseTo(40, 0);
    expect(bellCurve({ ...summary, stdDev: 0 }, 10, 50)).toBe(0);
  });

  it('fits a line only through points that spread out', () => {
    expect(trendLine([{ x: 0, y: 1 }, { x: 1, y: 3 }, { x: 2, y: 5 }], [0, 2])).toEqual({ from: [0, 1], to: [2, 5] });
    expect(trendLine([{ x: 1, y: 1 }, { x: 1, y: 3 }, { x: 1, y: 5 }], [1, 1])).toBeNull();
  });

  it('does not ask for attention only because work was late', () => {
    expect(needsAttention(['LATE'])).toBe(false);
    expect(needsAttention(['LATE', 'STUCK'])).toBe(true);
  });
});

const summary = (mean: number): NumberSummaryDto => ({
  count: 6,
  mean,
  median: mean,
  stdDev: 5,
  min: mean - 10,
  q1: mean - 5,
  q3: mean + 5,
  max: mean + 10,
  skew: 0,
});

const step = (number: number): StepStatsDto => ({
  stepId: number * 10,
  number,
  title: `Topic ${number}`,
  points: 10,
  takesSubmission: true,
  isAutograded: true,
  opened: 6,
  attempted: 6,
  waiting: 0,
  completed: 5,
  stuck: 1,
  stoppedHere: 1,
  returned: 0,
  score: summary(80),
  attempts: summary(12),
  totalAttempts: 12,
  firstTryPercent: 50,
  minutes: summary(30),
  measuredTimes: 5,
  gradingErrors: 0,
  discrimination: 0.4,
});

describe('findings', () => {
  it('has words for every kind, naming the step', () => {
    const kinds = [
      'BOTTLENECK',
      'STUCK',
      'HARDEST',
      'TIME_SINK',
      'MANY_ATTEMPTS',
      'GRADING_ERRORS',
      'WEAK_SIGNAL',
      'LAST_DAY_RUSH',
      'EARLY_START',
      'REVISITED',
      'EASY',
    ] as const;
    for (const kind of kinds) {
      const { title, detail } = insightText({ kind, stepId: 10, value: 5, compare: 8 }, [step(1)]);
      expect(title).not.toBe('');
      expect(`${title} ${detail}`).not.toMatch(/undefined|NaN|null/);
      if (kind !== 'LAST_DAY_RUSH' && kind !== 'EARLY_START') expect(title).toContain('Topic 1');
    }
  });
});

const distribution = { summary: summary(80), bins: [0, 0, 0, 0, 0, 0, 1, 2, 2, 1] };

const data: AssignmentAnalyticsDto = {
  assignment: { id: 1, title: 'Lab 1', courseId: 1, courseTitle: 'Labs', dueDate: null, isPublished: true },
  totalPoints: 20,
  studentCount: 1,
  startedCount: 1,
  finishedCount: 0,
  onTimeCount: 0,
  totalAttempts: 24,
  grades: distribution,
  finishedGrades: { summary: null, bins: Array.from({ length: 10 }, () => 0) },
  minutes: null,
  steps: [step(1), step(2)],
  students: [
    {
      id: 5,
      firstName: 'Ann',
      lastName: 'Adams',
      email: 'ann@example.com',
      progress: 'IN_PROGRESS',
      percent: 80,
      points: 16,
      completedSteps: 1,
      attempts: 4,
      minutes: 30,
      startedAt: null,
      lastActiveAt: null,
      finishedAt: null,
      leadHours: null,
      flags: ['STUCK'],
      cells: [
        { state: 'COMPLETED', percent: 100, attempts: 1, minutes: 10 },
        { state: 'IN_PROGRESS', percent: 60, attempts: 3, minutes: 20 },
      ],
    },
  ],
  activity: {
    bucketDays: 1,
    days: [{ date: '2026-10-05', submissions: 4, students: 1, stepsCompleted: 1 }],
    weekHours: Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0)),
  },
  leadVsGrade: { r: null, count: 0 },
  minutesVsGrade: { r: null, count: 0 },
  attemptsVsGrade: { r: null, count: 0 },
  insights: [{ kind: 'STUCK', stepId: 20, value: 1, compare: null }],
};

const props: AssignmentAnalyticsViewProps = {
  data,
  loading: false,
  loadError: null,
  onRetry: vi.fn(),
  tab: 'overview',
  onTabChange: vi.fn(),
  timeline: { data: null, loading: true, error: null, onRetry: vi.fn(), onPageChange: vi.fn() },
  isExporting: false,
  onExport: vi.fn(),
  stepHref: (id) => `/steps/${id}`,
  studentHref: (id) => `/students/${id}`,
  isFerpaHidden: false,
  onToggleFerpa: vi.fn(),
};

describe('AssignmentAnalyticsView', () => {
  it('leads from a finding to its step', () => {
    render(<AssignmentAnalyticsView {...props} />);
    const findings = screen.getByRole('region', { name: 'Findings' });
    expect(within(findings).getByRole('link').getAttribute('href')).toBe('/steps/20');
  });

  it('shows every tab without data that is missing', () => {
    for (const tab of ['overview', 'steps', 'time', 'students'] as const) {
      const { unmount, container } = render(<AssignmentAnalyticsView {...props} tab={tab} />);
      expect(container.textContent).not.toMatch(/undefined|NaN/);
      unmount();
    }
  });

  it('opens the students who need attention from their count', async () => {
    const onTabChange = vi.fn();
    render(<AssignmentAnalyticsView {...props} onTabChange={onTabChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Need attention' }));
    expect(onTabChange).toHaveBeenCalledWith('students');
  });

  it('hides what is about one student and keeps the class numbers', () => {
    const timeline = {
      ...props.timeline,
      loading: false,
      data: {
        items: [
          {
            id: 5,
            firstName: 'Ann',
            lastName: 'Adams',
            email: 'ann@example.com',
            events: [{ stepId: 10, at: '2026-10-05T10:00:00Z', percent: 73, completedStep: true }],
          },
        ],
        total: 1,
        page: 1,
        pageSize: 15,
        totalPages: 1,
        from: '2026-10-05T10:00:00Z',
        to: '2026-10-05T10:00:00Z',
      },
    };
    const finished: AssignmentAnalyticsDto = { ...data, students: [{ ...data.students[0], progress: 'FINISHED' }] };
    for (const tab of ['time', 'students'] as const) {
      const view = (isFerpaHidden: boolean) => (
        <AssignmentAnalyticsView {...props} data={finished} timeline={timeline} tab={tab} isFerpaHidden={isFerpaHidden} />
      );
      const { container, rerender, unmount } = render(view(false));
      expect(container.innerHTML).toMatch(/Adams/);
      rerender(view(true));
      expect(container.innerHTML).not.toMatch(/Adams|ann@example|students\/5|73%/);
      expect(screen.getByText('Average grade')).toBeTruthy();
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Export CSV' }).disabled).toBe(true);
      unmount();
    }
  });

  it('shows a failed load with a retry instead of an empty page', async () => {
    const onRetry = vi.fn();
    render(<AssignmentAnalyticsView {...props} data={null} loadError="Could not load analytics" onRetry={onRetry} />);
    await userEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalled();
  });
});

describe('StudentMatrix', () => {
  const student = (id: number, over: Partial<MatrixStudent>): MatrixStudent => ({
    id,
    firstName: `F${id}`,
    lastName: `L${id}`,
    email: `s${id}@example.com`,
    percent: null,
    minutes: null,
    attempts: 0,
    flags: [],
    cells: [{ percent: null, minutes: null, attempts: 0, stateLabel: 'Not opened', isUntouched: true }],
    ...over,
  });
  const names = () => screen.getAllByRole('rowheader').map((cell) => cell.textContent);

  it('filters, searches and sorts', async () => {
    render(
      <StudentMatrix
        title="Students"
        metrics={['grade', 'attempts', 'minutes']}
        columns={[{ id: 1, short: '1', label: 'Step 1' }]}
        studentHref={(id) => `/students/${id}`}
        students={[
          student(1, { percent: 50 }),
          student(2, { percent: 90, flags: ['LATE'] }),
          student(3, { percent: 70, flags: ['STUCK'] }),
        ]}
      />
    );
    expect(names()).toEqual(['F1 L1', 'F2 L2', 'F3 L3']);
    const table = screen.getByRole('table');
    await userEvent.click(within(table).getAllByRole('button')[1]);
    expect(names()).toEqual(['F2 L2', 'F3 L3', 'F1 L1']);
    await userEvent.click(screen.getByRole('button', { name: 'Need attention' }));
    expect(names()).toEqual(['F3 L3']);
    await userEvent.type(screen.getByRole('searchbox'), 'nobody');
    expect(screen.queryByRole('table')).toBeNull();
  });
});
