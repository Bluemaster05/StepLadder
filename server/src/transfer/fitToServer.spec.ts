import { describe, expect, it } from 'vitest';
import { BUILT_IN_GRADER_CONFIG } from '../grader-configs/graderConfigDefaults';
import { fitToServer } from './fitToServer';

const limits = { maxGraderTimeoutSeconds: 600, maxGraderMemoryMb: 1024 };

describe('fitToServer', () => {
  it('lowers a student memory limit over the maximum, and says so', () => {
    const { settings, warnings } = fitToServer(
      { ...BUILT_IN_GRADER_CONFIG, studentMemoryMb: 4096 },
      limits,
      'Config "A"',
    );
    expect(settings.studentMemoryMb).toBe(1024);
    expect(warnings).toEqual([
      'Config "A": Student memory limit lowered from 4096 to 1024 MB (server maximum).',
    ]);
  });

  it('takes exports from before the isolation settings', () => {
    const { studentMemoryMb: _memory, ...old } = BUILT_IN_GRADER_CONFIG;
    expect(fitToServer(old, limits, 'x').warnings).toEqual([]);
  });
});
