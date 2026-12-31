import { describe, expect, it, vi } from 'vitest';
import { NetworkAccessEnum } from './enums/networkAccess.enum';
import { StepGraderStateEnum } from './enums/stepGraderState.enum';
import { StudentNetworkEnum } from './enums/studentNetwork.enum';
import {
  type GraderCheck,
  canGrade,
  graderFingerprint,
  isUsableCheck,
  needsConfirmation,
  stepGraderState,
} from './graderCheck';
import { BUILT_IN_GRADER_CONFIG } from './graderConfigDefaults';
import type { GraderSettings } from './graderConfigValues';

const settings: GraderSettings = { ...BUILT_IN_GRADER_CONFIG };

const check = (overrides: Partial<GraderCheck> = {}): GraderCheck => ({
  fingerprint: graderFingerprint('zip', 'npm ci', settings),
  graderSha256: 'zip',
  graderFileName: 'lab-1.zip',
  passed: true,
  problems: [],
  notCovered: [],
  notCoveredCount: 0,
  runId: 1,
  sampleName: 'Full credit',
  checkedAt: '2026-12-30T00:00:00.000Z',
  confirmation: null,
  ...overrides,
});

describe('graderFingerprint', () => {
  const original = graderFingerprint('zip', 'npm ci', settings);

  it.each<[string, Partial<GraderSettings>]>([
    ['image', { image: 'gcc:14-trixie' }],
    ['command', { command: 'bash other.sh' }],
    ['time limit', { timeoutSeconds: 5 }],
    ['network', { networkAccess: NetworkAccessEnum.FULL }],
    ['sharing', { shareSubmission: true }],
    ['student network', { studentNetwork: StudentNetworkEnum.GRADER }],
    ['student memory', { studentMemoryMb: 256 }],
    ['setup command', { setupCommand: 'apt-get install x' }],
  ])('changes with the %s', (_name, change) => {
    expect(
      graderFingerprint('zip', 'npm ci', { ...settings, ...change }),
    ).not.toBe(original);
  });

  it('changes with the zip and the build command', () => {
    expect(graderFingerprint('zip2', 'npm ci', settings)).not.toBe(original);
    expect(graderFingerprint('zip', null, settings)).not.toBe(original);
  });

  it('stays the same for what grades the same', () => {
    const {
      shareSubmission: _share,
      studentNetwork: _network,
      studentMemoryMb: _memory,
      ...old
    } = settings;
    // Saved before the isolation settings existed, in another order, not tidied
    const same = Object.fromEntries(Object.entries(old).reverse());
    expect(
      graderFingerprint('zip', ' npm ci ', {
        ...settings,
        ...same,
        studentDir: 'student/',
        setupCommand: '  ',
      }),
    ).toBe(original);
    expect(graderFingerprint('zip', 'npm ci', old)).toBe(original);
    expect(graderFingerprint('zip', '  ', settings)).toBe(
      graderFingerprint('zip', null, settings),
    );
  });
});

describe('confirmation', () => {
  const uncovered = check({ notCovered: ['main.go'], notCoveredCount: 1 });

  it('is needed for a pass with files the check can’t test', () => {
    expect(needsConfirmation(uncovered)).toBe(true);
    expect(isUsableCheck(uncovered)).toBe(false);
    const confirmed = {
      ...uncovered,
      confirmation: { userId: 1, at: '2026-12-30T00:00:00.000Z' },
    };
    expect(needsConfirmation(confirmed)).toBe(false);
    expect(isUsableCheck(confirmed)).toBe(true);
  });

  it('can’t turn a failed check into a pass', () => {
    const failed = {
      ...uncovered,
      passed: false,
      confirmation: { userId: 1, at: '2026-12-30T00:00:00.000Z' },
    };
    expect(needsConfirmation(failed)).toBe(false);
    expect(isUsableCheck(failed)).toBe(false);
  });
});

describe('stepGraderState', () => {
  const limits = { maxGraderMemoryMb: 2048 };
  const state = (
    graderCheck: GraderCheck | null,
    { sha = 'zip', config = settings, max = limits, build = 'npm ci' } = {},
  ) =>
    stepGraderState({ graderCheck, buildCommand: build }, config, max, () =>
      Promise.resolve(sha),
    );

  it('says a step without a check never passed, without reading the zip', async () => {
    const sha = vi.fn(() => Promise.resolve('zip'));
    await expect(
      stepGraderState({ graderCheck: null }, settings, limits, sha),
    ).resolves.toBe(StepGraderStateEnum.NOT_CHECKED);
    expect(sha).not.toHaveBeenCalled();
  });

  it('is ready while everything is as checked', async () => {
    expect(await state(check())).toBe(StepGraderStateEnum.READY);
  });

  it('waits after any change, a failed check, or a lower memory maximum', async () => {
    const waiting = await Promise.all([
      state(check(), { sha: 'new zip' }),
      state(check(), { build: 'npm install' }),
      state(check(), { config: { ...settings, command: 'x' } }),
      state(check(), { max: { maxGraderMemoryMb: 1000 } }),
      state(check({ passed: false })),
      state(check({ notCovered: ['a.go'], notCoveredCount: 1 })),
    ]);
    expect(new Set(waiting)).toEqual(new Set([StepGraderStateEnum.WAITING]));
  });

  it('follows the teacher’s choice of one container, whatever the check says', async () => {
    const singleContainer = { userId: 1, at: '2026-12-30T00:00:00.000Z' };
    const sha = vi.fn(() => Promise.resolve('zip'));
    for (const graderCheck of [null, check(), check({ passed: false })]) {
      await expect(
        stepGraderState(
          { graderCheck, singleContainer },
          settings,
          limits,
          sha,
        ),
      ).resolves.toBe(StepGraderStateEnum.SINGLE_CONTAINER);
    }
    expect(sha).not.toHaveBeenCalled();
  });

  it('only grades checked steps and ones in one container', () => {
    expect(Object.values(StepGraderStateEnum).filter(canGrade)).toEqual([
      StepGraderStateEnum.READY,
      StepGraderStateEnum.SINGLE_CONTAINER,
    ]);
    expect(canGrade(undefined)).toBe(false);
  });
});
