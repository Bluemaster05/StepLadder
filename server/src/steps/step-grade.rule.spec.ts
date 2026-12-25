import { describe, expect, it } from 'vitest';
import { StepGradePolicyEnum } from './enums/stepGradePolicy.enum';
import { stepGrade } from './step-grade.rule';

const { HIGHEST, LATEST } = StepGradePolicyEnum;

const step = (gradePolicy: StepGradePolicyEnum) => ({
  gradePolicy,
  points: 10,
});
/** Attempts in the order they were made. */
const attempts = (...grades: (number | null)[]) =>
  grades.map((grade, i) => ({
    id: i + 1,
    grade,
    createdAt: new Date(2026, 0, i + 1),
  }));

describe('stepGrade', () => {
  it('keeps the highest or the latest grade, as the step says', () => {
    const made = attempts(4, 9, 6);
    expect(stepGrade(step(HIGHEST), null, made, false).grade).toBe(9);
    expect(stepGrade(step(LATEST), null, made, false).grade).toBe(6);
  });

  it('finds the latest whatever order the attempts come in', () => {
    const made = attempts(4, 9, 6).reverse();
    expect(stepGrade(step(LATEST), null, made, false).grade).toBe(6);
  });

  it('breaks a tie in time by id', () => {
    const createdAt = new Date();
    const made = [
      { id: 2, grade: 3, createdAt },
      { id: 1, grade: 8, createdAt },
    ];
    expect(stepGrade(step(LATEST), null, made, false).grade).toBe(3);
  });

  it('keeps the earlier grade while the latest attempt has none', () => {
    const made = attempts(7, null);
    expect(stepGrade(step(LATEST), null, made, false).grade).toBe(7);
  });

  it('counts a latest grade of zero', () => {
    expect(stepGrade(step(LATEST), null, attempts(7, 0), false).grade).toBe(0);
  });

  it('gives full points for a step finished without a graded attempt', () => {
    expect(stepGrade(step(HIGHEST), undefined, [], true).grade).toBe(10);
    expect(stepGrade(step(HIGHEST), undefined, [], false).grade).toBeNull();
  });

  it('puts the override in place of the earned grade and still reports that', () => {
    expect(
      stepGrade(step(HIGHEST), { gradeOverride: 0 }, attempts(4, 9), true),
    ).toEqual({ grade: 0, original: 9 });
  });

  it("doesn't call full points earned when the override completed the step", () => {
    expect(
      stepGrade(step(HIGHEST), { gradeOverride: 8 }, attempts(null), true),
    ).toEqual({ grade: 8, original: null });
  });
});
