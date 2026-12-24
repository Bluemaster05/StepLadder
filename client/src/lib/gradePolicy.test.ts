import { describe, expect, it } from 'vitest';
import { keptAttempt } from './gradePolicy';

const attempts = (...grades: (number | null)[]) => grades.map((grade, i) => ({ id: i + 1, grade }));

describe('keptAttempt', () => {
  it('keeps the highest grade, the earliest on a tie', () => {
    expect(keptAttempt(attempts(4, 9, 9, 2), 'HIGHEST')?.id).toBe(2);
  });

  it('keeps the latest graded attempt', () => {
    expect(keptAttempt(attempts(4, 9, 0, null), 'LATEST')?.id).toBe(3);
  });

  it('has nothing to keep without a grade', () => {
    expect(keptAttempt(attempts(null), 'LATEST')).toBeNull();
  });
});
