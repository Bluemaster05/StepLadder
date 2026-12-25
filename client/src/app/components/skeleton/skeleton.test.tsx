import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TeacherDashboardView, type TeacherDashboardStats } from '@/app/components/dashboard';
import { LoadingText, SkeletonRegion, SkeletonTableRows } from '.';

afterEach(cleanup);

describe('LoadingText', () => {
  it('holds back the value until it is known', () => {
    const { rerender, container } = render(<LoadingText loading>—</LoadingText>);
    expect(container.textContent).toBe('');
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();

    rerender(<LoadingText loading={false}>12</LoadingText>);
    expect(container.textContent).toBe('12');
    expect(container.querySelector('[aria-hidden="true"]')).toBeNull();
  });
});

describe('SkeletonRegion', () => {
  it('tells screen readers what is loading and hides the placeholders from them', () => {
    render(
      <SkeletonRegion label="Loading roster…">
        <button type="button">Placeholder</button>
      </SkeletonRegion>
    );
    expect(screen.getByRole('status').textContent).toBe('Loading roster…');
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('SkeletonTableRows', () => {
  it('names each cell, which phones show in place of the headings', () => {
    const { container } = render(
      <table>
        <tbody>
          <SkeletonTableRows rows={2} cells={[{ label: 'Run' }, { label: 'Status', kind: 'pill' }]} />
        </tbody>
      </table>
    );
    expect([...container.querySelectorAll('td')].map((td) => td.dataset.label)).toEqual([
      'Run',
      'Status',
      'Run',
      'Status',
    ]);
  });
});

describe('a dashboard that is loading', () => {
  const stats: TeacherDashboardStats = {
    students: null,
    needsGrading: null,
    activeAssignments: 0,
    deadlinesToday: 0,
    runs: null,
    running: 0,
    failed: 0,
  };

  function renderDashboard(loading: boolean) {
    return render(
      <TeacherDashboardView
        userName="Dakota"
        today={new Date(2026, 8, 7)}
        loading={loading}
        loadError={null}
        onRetry={vi.fn()}
        courses={[]}
        upcoming={[]}
        deadlines={[]}
        gradingRuns={[]}
        configs={[]}
        configCount={null}
        stats={stats}
        platformHref={null}
        graderHref={null}
        onAddCourse={vi.fn()}
        createCourseModal={null}
      />
    );
  }

  it('shows neither dashes nor the empty states', () => {
    renderDashboard(true);
    expect(screen.queryByText('—')).toBeNull();
    expect(screen.queryByText('No courses yet')).toBeNull();
    expect(screen.queryByText('0 deadlines today')).toBeNull();
  });

  it('shows a dash for a number that could not be loaded', () => {
    renderDashboard(false);
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
  });
});
