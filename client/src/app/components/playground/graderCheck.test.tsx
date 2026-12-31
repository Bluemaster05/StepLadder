// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ok } from '@/test/api';
import { GraderCheckPanel, type GraderCheckPanelProps } from './GraderCheckPanel';
import {
  checkableSamples,
  compareSettings,
  draftToLabUpdate,
  labCheckStatus,
  labToDraft,
  runKindLabel,
  type LabDto,
} from './types';

const settings = {
  image: 'node:20',
  networkAccess: 'NONE',
  timeoutSeconds: 60,
  memoryMb: 256,
  command: 'bash run.sh',
  inputFilePath: 'in.json',
  outputFilePath: 'out.json',
  studentDir: 'student',
  graderDir: 'teachers',
  textAnswerFileName: 'answer.txt',
  workingDir: '.',
  studentMemoryMb: 512,
  studentNetwork: 'NONE',
  shareSubmission: false,
  allowDocker: false,
};
const sample = (id: number, fields: object = {}) => ({
  id,
  name: `Sample ${id}`,
  kind: 'ZIP',
  expectedScore: 10,
  latestRun: null,
  ...fields,
});
const lab = (fields: object = {}, set: object = {}) =>
  ok<LabDto>({
    id: 1,
    name: 'Lab',
    totalPoints: 10,
    hasGrader: true,
    samples: [sample(1)],
    graderCheck: null,
    settings: { ...settings, ...set },
    ...fields,
  }).data;
const check = (fields: object = {}) => ({
  passed: true,
  isCurrent: true,
  problems: [],
  notCovered: [],
  notCoveredCount: 0,
  needsConfirmation: false,
  confirmedAt: null,
  runId: 7,
  sampleName: 'Full marks',
  checkedAt: '2026-01-01T00:00:00Z',
  ...fields,
});

const show = (value: LabDto, props: Partial<GraderCheckPanelProps> = {}) => {
  const onCheck = vi.fn();
  const onConfirm = vi.fn();
  render(
    <GraderCheckPanel
      lab={value}
      draft={labToDraft(value)}
      limits={ok<NonNullable<GraderCheckPanelProps['limits']>>({ maxGraderMemoryMb: 1024 }).data}
      blocked={false}
      onCheck={onCheck}
      checking={false}
      starting={false}
      onConfirm={onConfirm}
      confirming={false}
      runHref={(id) => `/runs/${id}`}
      isolated
      isolatedOption={null}
      {...props}
    />
  );
  return { onCheck, onConfirm };
};

afterEach(cleanup);

describe('the grader check panel', () => {
  it('runs on the first sample that expects full marks', () => {
    const { onCheck } = show(lab({ samples: [sample(1, { expectedScore: 4 }), sample(2), sample(3)] }));
    fireEvent.click(screen.getByRole('button', { name: 'Run check' }));
    expect(onCheck).toHaveBeenCalledWith(2);
  });

  it.each([
    ['no grader zip', lab({ hasGrader: false }), /upload a grader zip/i],
    ['no full-marks sample', lab({ samples: [sample(1, { expectedScore: null })] }), /expected score of 10/i],
    ['too much memory', lab({}, { memoryMb: 600 }), /1112 MB.*1024 MB/],
  ])('says what is in the way with %s', (_name, value, text) => {
    show(value);
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /check/i })).toBeNull();
  });

  it('is not needed while the lab uses one container, and says what that costs', () => {
    show(lab(), { isolated: false });
    expect(screen.queryByRole('button', { name: /check/i })).toBeNull();
    expect(screen.getByRole('note').textContent).toMatch(/student code can read tests or change its own score/i);
  });

  it('runs for a grader that uses Docker', () => {
    show(lab({}, { allowDocker: true }));
    expect(screen.getByRole('button', { name: 'Run check' })).toBeTruthy();
  });

  it("can't start twice, or while the settings can't be saved", () => {
    show(lab(), { checking: true });
    expect(screen.getByRole('button', { name: 'Run check' }).hasAttribute('disabled')).toBe(true);
    cleanup();
    show(lab(), { blocked: true });
    expect(screen.getByRole('button', { name: 'Run check' }).hasAttribute('disabled')).toBe(true);
  });

  it('lists why a check failed and links to its run', () => {
    show(lab({ graderCheck: check({ passed: false, problems: ['Expected 10 points but got 0'] }) }));
    expect(screen.getByText('Failed')).toBeTruthy();
    expect(screen.getByText('Expected 10 points but got 0')).toBeTruthy();
    expect(screen.getByRole('link').getAttribute('href')).toBe('/runs/7');
  });

  it('asks for a confirmation about files it could not test, counting those not listed', () => {
    const { onConfirm } = show(
      lab({ graderCheck: check({ notCovered: ['a.go'], notCoveredCount: 3, needsConfirmation: true }) })
    );
    expect(screen.getByText('and 2 more')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm grader never runs these files' }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it('never offers to confirm a check that failed or is out of date', () => {
    const open = { notCovered: ['a.go'], notCoveredCount: 1 };
    show(lab({ graderCheck: check({ ...open, needsConfirmation: true, isCurrent: false }) }));
    expect(screen.getByText('Out of date')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /never runs/ })).toBeNull();
    cleanup();
    show(lab({ graderCheck: check({ ...open, passed: false, problems: ['no'] }) }));
    expect(screen.queryByRole('button', { name: /never runs/ })).toBeNull();
  });
});

describe('the lab draft', () => {
  it('leaves text samples out of the check only while files are shared', () => {
    const value = lab({ samples: [sample(1, { kind: 'TEXT' }), sample(2, { kind: 'FILE' })] });
    const draft = labToDraft(value);
    expect(checkableSamples(value.samples, draft).map((s) => s.id)).toEqual([1, 2]);
    const shared = { ...draft, config: { ...draft.config, shareSubmission: true } };
    expect(checkableSamples(value.samples, shared).map((s) => s.id)).toEqual([2]);
  });

  it('checks against the points as typed, which are saved first', () => {
    const value = lab({ samples: [sample(1, { expectedScore: 25 })] });
    expect(checkableSamples(value.samples, { ...labToDraft(value), totalPoints: '25' })).toHaveLength(1);
  });

  it('keeps the student settings when saved, with defaults for an old lab', () => {
    const set = { shareSubmission: true, studentNetwork: 'GRADER', studentMemoryMb: 128 };
    expect(draftToLabUpdate(labToDraft(lab({}, set))).settings).toMatchObject(set);
    const old = lab({}, { shareSubmission: undefined, studentNetwork: undefined, studentMemoryMb: undefined });
    expect(draftToLabUpdate(labToDraft(old)).settings).toMatchObject({
      shareSubmission: false,
      studentNetwork: 'NONE',
      studentMemoryMb: 512,
    });
  });

  it("doesn't call a run from before the settings existed outdated", () => {
    type Snapshot = NonNullable<Parameters<typeof compareSettings>[0]>;
    const now = ok<Snapshot>(settings).data;
    const { studentMemoryMb: _m, studentNetwork: _n, shareSubmission: _s, ...before } = settings;
    expect(compareSettings(ok<Snapshot>(before).data, 'a', now, 'a')?.changed).toBe(false);
    const shared = ok<Snapshot>({ ...settings, shareSubmission: true }).data;
    expect(compareSettings(now, 'a', shared, 'a')?.changed).toBe(true);
  });
});

describe('labels', () => {
  it('puts an out of date check before its result', () => {
    type Check = Parameters<typeof labCheckStatus>[0];
    const status = (fields: object) => labCheckStatus(ok<Check>(check(fields)).data);
    expect(labCheckStatus(null)).toBe('NONE');
    expect(status({})).toBe('PASSED');
    expect(status({ passed: false })).toBe('FAILED');
    expect(status({ passed: false, isCurrent: false })).toBe('OUTDATED');
    expect(status({ needsConfirmation: true })).toBe('UNCONFIRMED');
  });

  it('marks only isolated runs and checks', () => {
    expect(runKindLabel({ isolated: false, isCheck: false })).toBeNull();
    expect(runKindLabel({ isolated: true, isCheck: false })).toBe('Isolated');
    expect(runKindLabel({ isolated: true, isCheck: true })).toBe('Grader check');
  });
});
