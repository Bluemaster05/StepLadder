import { Assignment } from '../../assignments/entities/assignment.entity';
import { Course } from '../../courses/entities/course.entity';
import { Semester } from '../../courses/enums/semester.enum';
import { GradingTypeEnum } from '../../grading-type/enums/gradingType.enum';
import { Step } from '../../steps/entities/step.entity';
import { StepCompletionCriterionEnum } from '../../steps/enums/stepCompletionCriterion.enum';
import { StepProgressionModeEnum } from '../../steps/enums/stepProgressionMode.enum';
import { SubmissionTypeEnum } from '../../submission-type/enums/SubmissionType.enum';
import { User } from '../../users/entities/user.entity';
import { Role } from '../../users/enums/role.enum';
import type { CaseId } from '../support/fixtures';
import { SeedBuilder, tiptap } from '../support/SeedBuilder';

const FILLER_STUDENTS = 150;
// Filler students added to each course the medium profile created
const PER_ACTIVE_COURSE = 35;
const PER_PAST_COURSE = 25;

/** Small deterministic PRNG (mulberry32), so every large seed has the same data. */
function random(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    chance: (p: number) => next() < p,
    pick: <T>(items: readonly T[]): T =>
      items[Math.floor(next() * items.length)],
    between: (min: number, max: number) => min + next() * (max - min),
  };
}
type Random = ReturnType<typeof random>;

/**
 * Large profile only: many generated students in every course, plus past semesters.
 * Their work is random but drawn from the same recorded grading results.
 */
export async function seedFiller(b: SeedBuilder, activeCourses: Course[]) {
  const rng = random(465);
  const students = Array.from({ length: FILLER_STUDENTS }, (_, i) =>
    b.user(`student${String(i + 1).padStart(3, '0')}@example.com`),
  );

  for (const course of activeCourses) {
    const roster = sample(rng, students, PER_ACTIVE_COURSE);
    b.enroll(course, roster);
    for (const student of roster) {
      await simulateStudent(b, rng, course, student, 0);
    }
  }

  const teachers = ['dakota', 'rivera', 'chen'].map((name) =>
    b.user(`${name}@example.com`, Role.TEACHER),
  );
  const terms: [Semester, number][] = [
    [Semester.Fall, 2024],
    [Semester.Winter, 2025],
    [Semester.Summer, 2025],
  ];
  for (const [t, teacher] of teachers.entries()) {
    for (const [i, [semester, year]] of terms.entries()) {
      const course = await pastCourse(
        b,
        teacher,
        semester,
        year,
        200 + t * 10 + i,
      );
      const roster = sample(rng, students, PER_PAST_COURSE);
      b.enroll(course, roster);
      // Roughly when that term ran
      const daysAgo = 300 + (2 - i) * 120;
      for (const student of roster) {
        await simulateStudent(b, rng, course, student, daysAgo);
      }
    }
  }
}

function sample<T>(rng: Random, items: T[], count: number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

async function pastCourse(
  b: SeedBuilder,
  teacher: User,
  semester: Semester,
  year: number,
  sequence: number,
) {
  const course = b.course({
    title: `Programming Lab ${sequence}`,
    teacher,
    sequence,
    semester,
    year,
  });
  const labs = b.assignment(course, { title: 'Weekly Labs' });
  await b.step(labs, {
    points: 10,
    html: '<p>Warm-up functions in <code>index.js</code>.</p>',
    submission: SubmissionTypeEnum.FileUpload,
    grading: GradingTypeEnum.AUTOGRADE,
    criterion: StepCompletionCriterionEnum.FULL_POINTS,
    maxAttempts: 3,
    grader: 'js-warmup',
  });
  await b.step(labs, {
    points: 10,
    html: '<p>Python basics in <code>solution.py</code>.</p>',
    submission: SubmissionTypeEnum.FileUpload,
    grading: GradingTypeEnum.AUTOGRADE,
    criterion: StepCompletionCriterionEnum.FULL_POINTS,
    maxAttempts: 5,
    grader: 'py-basics',
  });
  const project = b.assignment(course, {
    title: 'Term Project',
    mode: StepProgressionModeEnum.SEQUENTIAL,
  });
  await b.step(project, {
    points: 20,
    html: '<p>Project proposal.</p>',
    submission: SubmissionTypeEnum.RichText,
    grading: GradingTypeEnum.CHECKOFF,
    criterion: StepCompletionCriterionEnum.MANUAL_CHECKOFF,
  });
  await b.step(project, {
    points: 30,
    html: '<p>Final build.</p>',
    submission: SubmissionTypeEnum.FileUpload,
    grading: GradingTypeEnum.CHECKOFF,
    criterion: StepCompletionCriterionEnum.FULL_POINTS,
  });
  return course;
}

/** Random but plausible work on every published assignment of a course. */
async function simulateStudent(
  b: SeedBuilder,
  rng: Random,
  course: Course,
  student: User,
  baseDaysAgo: number,
) {
  // Past courses: everyone did the work. Current ones: some never start
  const isPast = baseDaysAgo > 0;
  if (!isPast && rng.chance(0.15)) return;

  let day = baseDaysAgo + rng.between(10, 30);
  const byAssignment = new Map<Assignment, Step[]>();
  for (const step of b.stepsOf(course)) {
    if (!step.assignment.visableToStudents) continue;
    const steps = byAssignment.get(step.assignment) ?? [];
    steps.push(step);
    byAssignment.set(step.assignment, steps);
  }

  for (const steps of byAssignment.values()) {
    if (!isPast && rng.chance(0.2)) continue;
    const sequential =
      steps[0].assignment.stepProgressionMode ===
      StepProgressionModeEnum.SEQUENTIAL;
    for (const step of steps) {
      day = Math.max(baseDaysAgo + 0.1, day - rng.between(0.2, 2));
      const done = await simulateStep(b, rng, step, student, day, isPast);
      if (!done && sequential) break;
      if (!isPast && rng.chance(0.15)) break;
    }
  }
}

/** Returns whether the step ended up complete. */
async function simulateStep(
  b: SeedBuilder,
  rng: Random,
  step: Step,
  student: User,
  daysAgo: number,
  isPast: boolean,
): Promise<boolean> {
  const teacher = step.assignment.course.teacher;
  const type = step.submissionType.type;

  if (step.gradingType.type === GradingTypeEnum.NONE) {
    b.markRead(student, step, daysAgo);
    return true;
  }

  if (step.gradingType.type === GradingTypeEnum.AUTOGRADE) {
    const grader = b.stepGrader(step);
    if (!grader) return false;
    const cases = b.casesFor(grader);
    const limit = Math.min(step.max_attempts ?? 4, 4);
    for (let attempt = 0; attempt < limit; attempt++) {
      // Later attempts lean towards a correct answer
      const good = cases.filter((c) => b.isFullScore(step, c));
      const caseId: CaseId =
        good.length > 0 && rng.chance(0.35 + attempt * 0.25)
          ? rng.pick(good)
          : rng.pick(cases);
      await b.autoAttempt(student, step, caseId, {
        daysAgo: daysAgo - attempt * 0.05,
      });
      if (b.isFullScore(step, caseId)) return true;
    }
    return false;
  }

  // Checked off or graded by hand
  const content =
    type === SubmissionTypeEnum.FileUpload
      ? {
          file: rng.pick(['manual/project-site', 'manual/design-doc'] as const),
        }
      : type === SubmissionTypeEnum.RichText
        ? { text: tiptap('Here is my write-up for this step.') }
        : { text: 'Submitted for review.' };
  const roll = rng.next();
  if (!isPast && roll < 0.3) {
    await b.manualAttempt(student, step, { daysAgo, ...content });
    return false;
  }
  const partial =
    step.completionCriterion === StepCompletionCriterionEnum.FULL_POINTS &&
    roll > 0.85;
  await b.manualAttempt(student, step, {
    daysAgo,
    ...content,
    grade: partial ? Math.round(step.points * 0.7) : step.points,
    feedback: partial ? '<p>Close. See comments.</p>' : '',
    gradedBy: teacher,
    gradedDaysAgo: Math.max(0, daysAgo - 1),
  });
  return !partial;
}
