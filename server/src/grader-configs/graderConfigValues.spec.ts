import { describe, expect, it } from 'vitest';
import {
  checkGraderSettings,
  checkIsolation,
  type GraderSettings,
  normalizeGraderSettings,
  pickGraderSettings,
} from './graderConfigValues';
import { NetworkAccessEnum } from './enums/networkAccess.enum';

const settings: GraderSettings = {
  image: 'node:20-bullseye',
  networkAccess: NetworkAccessEnum.NONE,
  timeoutSeconds: 60,
  memoryMb: 512,
  inputFilePath: './teachers//assignment.json',
  outputFilePath: 'out/out.json',
  reportFilePath: '  ',
  studentDir: 'student/',
  graderDir: 'teachers',
  textAnswerFileName: ' answer.txt ',
  setupCommand: '  ',
  command: '  bash teachers/run.sh ',
  workingDir: './',
  unwrapSingleFolder: true,
};
const limits = { maxGraderTimeoutSeconds: 120, maxGraderMemoryMb: 1024 };

describe('checkGraderSettings', () => {
  it('passes good settings', () => {
    expect(checkGraderSettings(settings, limits)).toEqual([]);
  });

  it('holds settings to the platform caps', () => {
    const errors = checkGraderSettings(
      { ...settings, timeoutSeconds: 121, memoryMb: 2048 },
      limits,
    );
    expect(errors).toEqual([
      'Time limit can be at most 120 seconds (the platform maximum)',
      'Memory limit can be at most 1024 MB (the platform maximum)',
    ]);
  });

  it('checks paths like a saved config', () => {
    expect(
      checkGraderSettings({ ...settings, studentDir: '../x' }, limits),
    ).toContainEqual(expect.stringContaining('Student folder'));
  });
});

describe('the student memory limit', () => {
  it('is held to the platform maximum on its own when saved', () => {
    expect(
      checkGraderSettings({ ...settings, studentMemoryMb: 1025 }, limits),
    ).toEqual([
      'Student memory limit can be at most 1024 MB (the platform maximum)',
    ]);
    // Over it together, but the config may never run isolated
    expect(
      checkGraderSettings({ ...settings, studentMemoryMb: 1024 }, limits),
    ).toEqual([]);
  });

  it('counts with the grader’s when isolated', () => {
    const both = (memoryMb: number, studentMemoryMb?: number) =>
      checkIsolation({ memoryMb, studentMemoryMb }, limits);
    expect(both(512, 512)).toEqual([]);
    // 512 MB when it isn't set
    expect(both(512)).toEqual([]);
    expect(both(513)).toEqual([
      'Memory limit (513 MB) and student memory limit (512 MB) can be at most 1024 MB together (the platform maximum)',
    ]);
  });
});

it('refuses isolation for graders that use Docker', () => {
  expect(checkIsolation({ memoryMb: 256, allowDocker: true }, limits)).toEqual([
    'Isolated runs don’t support “Allow Docker” yet',
  ]);
});

describe('normalizeGraderSettings', () => {
  it('trims values, tidies paths and fills in optional ones', () => {
    expect(normalizeGraderSettings(settings)).toMatchObject({
      inputFilePath: 'teachers/assignment.json',
      reportFilePath: null,
      studentDir: 'student',
      textAnswerFileName: 'answer.txt',
      setupCommand: null,
      command: 'bash teachers/run.sh',
      workingDir: '.',
      recordActivity: false,
      recordFileOpens: false,
    });
  });

  it('only records file opens with the activity log on', () => {
    expect(
      normalizeGraderSettings({ ...settings, recordFileOpens: true })
        .recordFileOpens,
    ).toBe(false);
    expect(
      normalizeGraderSettings({
        ...settings,
        recordActivity: true,
        recordFileOpens: true,
      }).recordFileOpens,
    ).toBe(true);
  });
});

describe('pickGraderSettings', () => {
  it('keeps only the settings', () => {
    const picked = pickGraderSettings({
      ...settings,
      ...{ name: 'x', id: 4 },
    });
    expect(picked).not.toHaveProperty('name');
    expect(picked).not.toHaveProperty('id');
    expect(picked.reportFilePath).toBe('  ');
  });
});
