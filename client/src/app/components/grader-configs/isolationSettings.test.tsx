// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ok } from '@/test/api';
import { GraderConfigFields } from './GraderConfigFields';
import { CheckConfirmationsPanel, type CheckConfirmationsPanelProps } from './CheckConfirmationsPanel';
import {
  draftFromConfig,
  draftProblems,
  draftToSettings,
  isolationProblems,
  type GraderConfigDraft,
  type GraderConfigResponseDto,
  type GraderLimitsDto,
} from './types';

const limits = ok<GraderLimitsDto>({ maxGraderMemoryMb: 1024, maxGraderTimeoutSeconds: 600 }).data;
const draft = (fields: Partial<GraderConfigDraft> = {}): GraderConfigDraft => ({
  ...draftFromConfig(
    ok<GraderConfigResponseDto>({
      name: 'Config',
      image: 'node:20',
      networkAccess: 'NONE',
      timeoutSeconds: 60,
      memoryMb: 256,
      inputFilePath: 'in.json',
      outputFilePath: 'out.json',
      studentDir: 'student',
      graderDir: 'grader',
      textAnswerFileName: 'answer.txt',
      command: 'bash run.sh',
      workingDir: '.',
      shareSubmission: false,
      studentNetwork: 'NONE',
      studentMemoryMb: 512,
    }).data
  ),
  ...fields,
});

beforeEach(() => {
  // jsdom has no layout
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  );
  Element.prototype.scrollTo = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('student code settings', () => {
  it.each(['', '63', '100.5', 'abc', '-1'])('refuses "%s" MB for student code', (studentMemoryMb) => {
    expect(draftProblems(draft({ studentMemoryMb }), limits)).toMatchObject([{ tab: 'student' }]);
  });

  it('allows the limits themselves and refuses more', () => {
    expect(draftProblems(draft({ studentMemoryMb: '64' }), limits)).toEqual([]);
    expect(draftProblems(draft({ studentMemoryMb: '1024' }), limits)).toEqual([]);
    expect(draftProblems(draft({ studentMemoryMb: '1025' }), limits)).toHaveLength(1);
  });

  it('warns, without blocking the save, when both containers do not fit', () => {
    const tooMuch = draft({ memoryMb: '513' });
    expect(isolationProblems(tooMuch, limits)).toHaveLength(1);
    expect(draftProblems(tooMuch, limits)).toEqual([]);
    expect(isolationProblems(draft({ memoryMb: '512' }), limits)).toEqual([]);
  });

  it('sends what was chosen', () => {
    expect(
      draftToSettings(draft({ shareSubmission: true, studentUsesNetwork: true, studentMemoryMb: '128' }))
    ).toMatchObject({ shareSubmission: true, studentNetwork: 'GRADER', studentMemoryMb: 128 });
  });

  it('has sharing off by default, and warns once it is on', () => {
    const onChange = vi.fn();
    const props = { onChange, activeTab: 'student', onTabChange: vi.fn(), limits, problems: [] } as const;
    const { rerender } = render(<GraderConfigFields {...props} problems={[]} draft={draft()} />);
    expect(screen.queryByRole('note')).toBeNull();
    fireEvent.click(screen.getByLabelText('Share submitted files with the grader'));
    expect(onChange).toHaveBeenCalledWith({ shareSubmission: true });
    rerender(<GraderConfigFields {...props} problems={[]} draft={draft({ shareSubmission: true })} />);
    expect(screen.getByRole('note').textContent).toMatch(/import or run shared files/);
  });
});

describe('confirmations for admins', () => {
  const show = (fields: Partial<CheckConfirmationsPanelProps>) =>
    render(
      <CheckConfirmationsPanel
        confirmations={null}
        error={null}
        onRetry={vi.fn()}
        search=""
        onSearchChange={vi.fn()}
        isSearching={false}
        onPageChange={vi.fn()}
        {...fields}
      />
    );
  const none = { items: [], total: 0, page: 1, pageSize: 10, totalPages: 1 };

  it('tells none at all from none for a search', () => {
    show({ confirmations: none });
    expect(screen.getByText('No confirmations yet.')).toBeTruthy();
    cleanup();
    show({ confirmations: none, search: 'x', isSearching: true });
    expect(screen.getByText('No confirmations match your search.')).toBeTruthy();
    expect(screen.getByRole('searchbox')).toBeTruthy();
  });

  it('shows a failed load as an error, not as none', () => {
    show({ error: 'Could not load' });
    expect(screen.getByText('Could not load')).toBeTruthy();
    expect(screen.queryByText('No confirmations yet.')).toBeNull();
  });

  it('counts files past those listed, and names a deleted account', () => {
    show({
      confirmations: {
        ...none,
        total: 1,
        items: [
          {
            stepId: 1,
            stepOrder: 2,
            assignmentTitle: 'Loops',
            courseTitle: 'Go',
            confirmedByName: null,
            confirmedAt: '2026-01-02T00:00:00Z',
            notCovered: ['a.go'],
            notCoveredCount: 21,
          },
        ],
      },
    });
    expect(screen.getByText('21 files')).toBeTruthy();
    expect(screen.getByText(/and 20 more/)).toBeTruthy();
    expect(screen.getByText(/Deleted account/)).toBeTruthy();
  });
});
