import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { StepCompletionCriterionEnum } from '../steps/enums/stepCompletionCriterion.enum';
import { StepGradePolicyEnum } from '../steps/enums/stepGradePolicy.enum';
import { GradingStatusEnum } from '../submissions/enums/gradingStatus.enum';
import { assignmentGradeSummary } from './assignmentGradeSummary';

const { GRADED, AWAITING_REVIEW, ERROR, QUEUED } = GradingStatusEnum;

const step = (id: number, type = GradingTypeEnum.AUTOGRADE) => ({
  id,
  title: `Part ${id}`,
  order: id,
  points: 10,
  gradePolicy: StepGradePolicyEnum.HIGHEST,
  completionCriterion: StepCompletionCriterionEnum.FULL_POINTS,
  gradingType: { type },
});
/** Attempts in the order they were made. */
const solution = (
  attempts: [GradingStatusEnum, number | null][],
  gradeOverride: number | null = null,
) => ({
  attempts: attempts.length,
  isComplete: false,
  gradeOverride,
  submissions: attempts.map(([status, grade], i) => ({
    id: i + 1,
    status,
    grade,
    createdAt: new Date(2026, 0, i + 1),
  })),
});

describe('assignmentGradeSummary', () => {
  it('adds up the grades once every step has one, passed or not', () => {
    expect(
      assignmentGradeSummary(
        [step(1), step(2)],
        new Map([
          [1, solution([[GRADED, 10]])],
          [2, solution([[GRADED, 0]])],
        ]),
      ),
    ).toEqual({
      grade: 10,
      points: 20,
      steps: [
        { title: 'Part 1', grade: 10, points: 10 },
        { title: 'Part 2', grade: 0, points: 10 },
      ],
    });
  });

  it.each([
    ['not started', undefined],
    ['waiting for a teacher', solution([[AWAITING_REVIEW, null]])],
    ['whose grading failed', solution([[ERROR, null]])],
    [
      'with newer work in the queue',
      solution([
        [GRADED, 4],
        [QUEUED, null],
      ]),
    ],
  ])('is null while a step is %s', (_case, second) => {
    const solutions = new Map([[1, solution([[GRADED, 10]])]]);
    if (second) solutions.set(2, second);
    expect(assignmentGradeSummary([step(1), step(2)], solutions)).toBeNull();
  });

  it('counts the grade the step keeps, and an override before any attempt', () => {
    const summary = assignmentGradeSummary(
      [step(1), step(2), step(3)],
      new Map([
        [
          1,
          solution([
            [GRADED, 9],
            [GRADED, 4],
          ]),
        ],
        [2, solution([], 7)],
        [3, solution([[AWAITING_REVIEW, null]], 5)],
      ]),
    );
    expect(summary?.steps.map((s) => s.grade)).toEqual([9, 7, 5]);
  });

  it("doesn't wait for a step with nothing to grade", () => {
    const summary = assignmentGradeSummary(
      [step(1), step(2, GradingTypeEnum.NONE)],
      new Map([[1, solution([[GRADED, 8]])]]),
    );
    expect(summary).toMatchObject({ grade: 8, points: 20 });
    expect(summary?.steps[1].grade).toBeNull();
  });

  it('is null for an assignment with no steps', () => {
    expect(assignmentGradeSummary([], new Map())).toBeNull();
  });
});
