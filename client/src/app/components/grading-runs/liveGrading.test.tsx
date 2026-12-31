// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LiveGradingView, type LiveGradingViewProps } from './LiveGradingView';
import type { LiveCooldown, LiveSubmission } from './liveGrading';

const fromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

const submission = (id: number, name: string, fields: Partial<LiveSubmission>): LiveSubmission => ({
  studentId: id,
  studentName: name,
  studentEmail: `${name.toLowerCase()}@example.com`,
  stepId: 4,
  stepOrder: 2,
  stepTitle: null,
  submissionId: id,
  status: 'QUEUED',
  submittedAt: fromNow(-3),
  queuedAt: fromNow(-3),
  stepPoints: 10,
  startedAt: null,
  finishedAt: null,
  queuePosition: null,
  isOnHold: false,
  grade: null,
  errorReason: null,
  runId: id,
  ...fields,
});

const SUBMISSIONS = [
  submission(1, 'Done', { status: 'GRADED', grade: 8, finishedAt: fromNow(-1) }),
  submission(2, 'Later', { queuedAt: fromNow(20) }),
  submission(3, 'Sooner', { queuedAt: fromNow(10) }),
  submission(4, 'Waiting', { queuePosition: 1 }),
  submission(5, 'Going', { status: 'RUNNING', startedAt: fromNow(-1) }),
];
const cooldown = (id: number, name: string, endsAt: string): LiveCooldown => {
  const { studentId, studentName, studentEmail, stepId, stepOrder, stepTitle, submissionId, status, submittedAt, queuedAt } =
    submission(id, name, { status: 'GRADED' });
  return { studentId, studentName, studentEmail, stepId, stepOrder, stepTitle, submissionId, status, submittedAt, queuedAt, endsAt };
};

const show = (props: Partial<LiveGradingViewProps> = {}) => {
  const onStartGrading = vi.fn();
  const onResetCooldown = vi.fn();
  render(
    <LiveGradingView
      courseId={1}
      courseTitle="Algorithms"
      assignmentTitle="Sorting"
      assignmentHref="/a"
      submissions={SUBMISSIONS}
      cooldowns={[cooldown(6, 'Cooling', fromNow(12)), cooldown(7, 'Over', fromNow(-1))]}
      clockOffsetMs={0}
      error={null}
      onRetry={vi.fn()}
      runHref={(id) => `/runs/${id}`}
      studentCards={{ summaryFor: () => undefined, onOpen: vi.fn(), gradesHref: () => '/grades' }}
      startingIds={new Set()}
      onStartGrading={onStartGrading}
      resettingIds={new Set()}
      onResetCooldown={onResetCooldown}
      {...props}
    />
  );
  return { onStartGrading, onResetCooldown };
};

const section = (name: string) => within(screen.getByRole('region', { name }));
const students = (name: string) =>
  section(name)
    .getAllByRole('row')
    .slice(1)
    .map((row) => /\w+(?=@)/.exec(row.textContent ?? '')?.[0]);

afterEach(cleanup);

describe('LiveGradingView', () => {
  it('lists running work first, then what comes next, then what is done', () => {
    show();
    expect(students('Submissions').map((s) => s?.replace(/^.*(?=going|waiting|sooner|later|done)/, ''))).toEqual([
      'going',
      'waiting',
      'sooner',
      'later',
      'done',
    ]);
  });

  it('offers to run only scheduled submissions now', () => {
    const { onStartGrading } = show();
    const buttons = section('Submissions').getAllByRole('button', { name: /^Run now/ });
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[0]);
    expect(onStartGrading).toHaveBeenCalledExactlyOnceWith(3);
  });

  it('resets the cooldown of a student who is still waiting', () => {
    const { onResetCooldown } = show();
    const buttons = screen.getAllByRole('button', { name: /^Reset cooldown/ });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);
    expect(onResetCooldown).toHaveBeenCalledWith(expect.objectContaining({ studentId: 6, stepId: 4 }));
  });

  it('filters by stage and by student', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: /Scheduled/ }));
    expect(students('Submissions')).toHaveLength(2);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'LATER' } });
    expect(students('Submissions')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /^Reset cooldown/ })).toBeNull();
  });

  it('has no overrides in an archived course', () => {
    show({ archived: true });
    expect(screen.queryByRole('button', { name: /^(Run now|Reset cooldown)/ })).toBeNull();
  });
});
