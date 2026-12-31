import argon2 from 'argon2';
import { EntityManager } from '@mikro-orm/core';
import { User } from '../../src/users/entities/user.entity';
import { Role } from '../../src/users/enums/role.enum';
import { Course } from '../../src/courses/entities/course.entity';
import { Semester } from '../../src/courses/enums/semester.enum';
import { CourseMembership } from '../../src/courses/entities/course-membership.entity';
import { CourseMembershipRole } from '../../src/courses/enums/course-membership-role.enum';
import { Assignment } from '../../src/assignments/entities/assignment.entity';
import { StepProgressionModeEnum } from '../../src/steps/enums/stepProgressionMode.enum';
import { Step } from '../../src/steps/entities/step.entity';
import { StepCompletionCriterionEnum } from '../../src/steps/enums/stepCompletionCriterion.enum';
import { StepContentTypeEnum } from '../../src/steps/enums/stepContentType.enum';
import { GradingType } from '../../src/grading-type/entities/grading-type.entity';
import { GradingTypeEnum } from '../../src/grading-type/enums/gradingType.enum';
import { SubmissionType } from '../../src/submission-type/entities/submission-type.entity';
import { SubmissionTypeEnum } from '../../src/submission-type/enums/SubmissionType.enum';
import { Solution } from '../../src/submissions/entities/solution.entity';
import { Submission } from '../../src/submissions/entities/submission.entity';
import { GradingStatusEnum } from '../../src/submissions/enums/gradingStatus.enum';
import {
  type GraderCheck,
  graderFingerprint,
} from '../../src/grader-configs/graderCheck';
import { GraderConfig } from '../../src/grader-configs/entities/grader-config.entity';
import { BUILT_IN_GRADER_CONFIG } from '../../src/grader-configs/graderConfigDefaults';
import type { GraderSettings } from '../../src/grader-configs/graderConfigValues';
import { TEST_PASSWORD, uniqueEmail } from './auth';

// These write straight to the database for setup; the behavior under test still goes through HTTP

let hashedPassword: Promise<string> | undefined;
const testPasswordHash = () => (hashedPassword ??= argon2.hash(TEST_PASSWORD));

/** A user with one role, or with several (see ALLOWED_ROLE_SETS). */
export async function seedUser(
  em: EntityManager,
  role: Role | Role[],
  label?: string,
  name = { firstName: 'Test', lastName: 'User' },
) {
  const roles = Array.isArray(role) ? role : [role];
  const user = em.create(User, {
    email: uniqueEmail(label ?? roles.join('-').toLowerCase()),
    ...name,
    hashedPassword: await testPasswordHash(),
    roles,
    // As if they used the link in their verification email
    emailVerifiedAt: new Date(),
  });
  await em.persist(user).flush();
  return user;
}

export async function seedCourse(
  em: EntityManager,
  teacher: User,
  title = 'Test Course',
) {
  const course = em.create(Course, {
    title,
    sequence_number: 1,
    semester: Semester.Fall,
    year: 2026,
    teacher,
  });
  await em.persist(course).flush();
  return course;
}

export async function enroll(
  em: EntityManager,
  course: Course,
  user: User,
  role = CourseMembershipRole.STUDENT,
) {
  const membership = em.create(CourseMembership, { course, user, role });
  await em.persist(membership).flush();
  return membership;
}

export async function seedAssignment(
  em: EntityManager,
  course: Course,
  overrides: Partial<
    Pick<
      Assignment,
      | 'title'
      | 'visableToStudents'
      | 'stepProgressionMode'
      | 'due_date'
      | 'open_date'
      | 'beforeOpen'
      | 'isClosed'
      | 'allowLateSubmissions'
      | 'announcedAt'
    >
  > = {},
) {
  const assignment = em.create(Assignment, {
    title: 'Test Assignment',
    course,
    visableToStudents: true,
    stepProgressionMode: StepProgressionModeEnum.FREE,
    ...overrides,
  });
  await em.persist(assignment).flush();
  return assignment;
}

export interface LookupTypes {
  grading: Record<GradingTypeEnum, GradingType>;
  submission: Record<SubmissionTypeEnum, SubmissionType>;
}

// The schema refresh empties the reference tables, so each file seeds them once
export async function seedLookupTypes(em: EntityManager): Promise<LookupTypes> {
  const grading = {} as Record<GradingTypeEnum, GradingType>;
  for (const type of Object.values(GradingTypeEnum)) {
    grading[type] = em.create(GradingType, { type });
  }
  const submission = {} as Record<SubmissionTypeEnum, SubmissionType>;
  for (const type of Object.values(SubmissionTypeEnum)) {
    submission[type] = em.create(SubmissionType, { type });
  }
  em.persist([...Object.values(grading), ...Object.values(submission)]);
  await em.flush();
  return { grading, submission };
}

/** The system default config's settings, also before anything has made that config. */
async function defaultSettings(em: EntityManager): Promise<GraderSettings> {
  return (
    (await em.findOne(GraderConfig, { isSystemDefault: true })) ??
    BUILT_IN_GRADER_CONFIG
  );
}

/** The check a step has once its grader, with this hash, passed with these settings. */
export function passedGraderCheck(
  graderSha256: string,
  settings: GraderSettings,
  buildCommand: string | null = null,
): GraderCheck {
  return {
    fingerprint: graderFingerprint(graderSha256, buildCommand, settings),
    graderSha256,
    graderFileName: 'grader.zip',
    passed: true,
    problems: [],
    notCovered: [],
    notCoveredCount: 0,
    runId: 1,
    sampleName: 'Correct answer',
    checkedAt: new Date().toISOString(),
    confirmation: null,
  };
}

/** Marks a step made through the API as having passed the grader check as it is now. */
export async function passGraderCheck(
  em: EntityManager,
  stepId: number,
): Promise<void> {
  const step = await em.findOneOrFail(
    Step,
    { id: stepId },
    { populate: ['graderConfig'], refresh: true },
  );
  step.graderCheck = passedGraderCheck(
    step.gradingFileSha256 ?? '',
    step.graderConfig ?? (await defaultSettings(em)),
    step.buildCommand,
  );
  await em.flush();
}

export async function seedStep(
  em: EntityManager,
  assignment: Assignment,
  types: { gradingType: GradingType; submissionType: SubmissionType },
  overrides: Partial<
    Pick<
      Step,
      | 'order'
      | 'points'
      | 'max_attempts'
      | 'step_html'
      | 'completionCriterion'
      | 'unlockedAttempts'
      | 'gradingFileName'
      | 'graderCheck'
      | 'isDraft'
      | 'title'
      | 'gradingNotes'
      | 'gradingNotesFormat'
    >
  > = {},
) {
  const step = em.create(Step, {
    assignment,
    gradingType: types.gradingType,
    submissionType: types.submissionType,
    order: 1,
    points: 10,
    step_html: '<p>Step</p>',
    contentType: StepContentTypeEnum.HTML,
    completionCriterion: StepCompletionCriterionEnum.FULL_POINTS,
    ...overrides,
  });
  // As if its teacher had run the grader check. Without it, submissions wait
  if (step.gradingFileName && !('graderCheck' in overrides)) {
    step.gradingFileSha256 = 'a'.repeat(64);
    step.graderCheck = passedGraderCheck(
      step.gradingFileSha256,
      await defaultSettings(em),
    );
  }
  await em.persist(step).flush();
  return step;
}

export async function seedSolution(
  em: EntityManager,
  user: User,
  step: Step,
  overrides: Partial<
    Pick<
      Solution,
      'attempts' | 'isComplete' | 'gradeOverride' | 'extraAttempts'
    >
  > = {},
) {
  const solution = em.create(Solution, {
    user,
    step,
    attempts: 0,
    isComplete: false,
    ...overrides,
  });
  await em.persist(solution).flush();
  return solution;
}

export async function seedSubmission(
  em: EntityManager,
  solution: Solution,
  overrides: Partial<
    Pick<Submission, 'content' | 'grade' | 'status' | 'feedback_html'>
  > = {},
) {
  const submission = em.create(Submission, {
    solution,
    content: 'answer',
    feedback_html: '',
    status: GradingStatusEnum.AWAITING_REVIEW,
    ...overrides,
  });
  await em.persist(submission).flush();
  return submission;
}
