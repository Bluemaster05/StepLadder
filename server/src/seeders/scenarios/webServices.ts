import { BeforeOpenEnum } from '../../assignments/enums/beforeOpen.enum';
import { Course } from '../../courses/entities/course.entity';
import { CourseMembershipRole } from '../../courses/enums/course-membership-role.enum';
import { Semester } from '../../courses/enums/semester.enum';
import { GradingTypeEnum } from '../../grading-type/enums/gradingType.enum';
import { StepCompletionCriterionEnum } from '../../steps/enums/stepCompletionCriterion.enum';
import { StepProgressionModeEnum } from '../../steps/enums/stepProgressionMode.enum';
import { Step } from '../../steps/entities/step.entity';
import { SubmissionTypeEnum } from '../../submission-type/enums/SubmissionType.enum';
import { User } from '../../users/entities/user.entity';
import { Role } from '../../users/enums/role.enum';
import { includes, type SeedProfile } from '../support/profile';
import { SeedBuilder, tiptap } from '../support/SeedBuilder';
import { seedNotifications } from './notifications';

const { FileUpload, PlainText, RichText, None } = SubmissionTypeEnum;
const { AUTOGRADE, CHECKOFF, NONE } = GradingTypeEnum;
const { FULL_POINTS, MANUAL_CHECKOFF, ATTEMPT_THRESHOLD } =
  StepCompletionCriterionEnum;

/**
 * Dakota's Web Services course: the core of every profile. Each autograded and manual
 * grading case appears here at least once (see docs/SeedData.md for who shows what).
 */
export async function seedWebServices(
  b: SeedBuilder,
  profile: SeedProfile,
): Promise<Course[]> {
  const dakota = b.user(
    'dakota@example.com',
    Role.TEACHER,
    Role.PLATFORM_ADMIN,
  );
  const ta = b.user('ta@example.com');
  const [student, alice, ben, carla, dev, emma] = b.students(
    'student@example.com',
    'alice@example.com',
    'ben@example.com',
    'carla@example.com',
    'dev@example.com',
    'emma@example.com',
  );

  const course = b.course({
    title: 'Web Services',
    teacher: dakota,
    sequence: 465,
    semester: Semester.Fall,
    year: 2026,
  });
  b.enroll(course, [student, alice, ben, carla, dev, emma]);
  b.enroll(course, [ta], CourseMembershipRole.TEACHING_ASSISTANT);

  // Edge cases: a course with nobody in it, and one with only a title
  b.course({
    title: 'Empty Course',
    teacher: dakota,
    sequence: 466,
    semester: Semester.Fall,
    year: 2026,
  });
  b.course({ title: 'Minimal Course', teacher: dakota });

  // A config with setup and build commands, ready for the ds-stack-pytest zip (yarn seed:zips).
  // No seeded step uses it, so it builds the first time it's saved or rebuilt
  b.graderConfig(dakota, 'pythonSetup');

  // --- A1: free order, past due, autograded file + text --------------------------
  const warmup = b.assignment(course, {
    title: 'JavaScript Warm-up',
    dueInDays: -21,
    allowLate: true,
  });
  const warmupRead = await b.step(warmup, {
    points: 0,
    html: '<h2>Before you start</h2><p>Read the <a href="https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Functions">MDN guide to functions</a>, then mark this step done.</p>',
    submission: None,
    grading: NONE,
  });
  const warmupCode = await b.step(warmup, {
    points: 10,
    html: '<h2>Five functions</h2><p>Write <code>index.js</code> exporting <code>add</code>, <code>reverseString</code>, <code>isPalindrome</code> (ignore case), <code>fizzBuzz(n)</code> and <code>countVowels</code>. Zip it and upload. 13 attempts.</p>',
    submission: FileUpload,
    grading: AUTOGRADE,
    criterion: FULL_POINTS,
    maxAttempts: 13,
    grader: 'js-warmup',
  });
  const warmupQuiz = await b.step(warmup, {
    points: 5,
    html: '<p>Which HTTP status code means the resource was not found? 2 attempts.</p>',
    submission: PlainText,
    grading: AUTOGRADE,
    criterion: FULL_POINTS,
    maxAttempts: 2,
    grader: 'text-answer',
  });

  // --- A2: sequential, autograded API then manual steps ---------------------------
  const api = b.assignment(course, {
    title: 'REST API Basics',
    dueInDays: 5,
    mode: StepProgressionModeEnum.SEQUENTIAL,
  });
  const apiCode = await b.step(api, {
    points: 20,
    html: "<h2>Items API</h2><p>Export <code>handler(req, res)</code> from <code>app.js</code> using only Node's <code>http</code> module: <code>GET /health</code>, <code>GET /items</code>, <code>POST /items</code>, <code>GET /items/:id</code> (404 when missing). Unlimited attempts; runs time out after 20 seconds.</p>",
    submission: FileUpload,
    grading: AUTOGRADE,
    criterion: FULL_POINTS,
    grader: 'http-api',
  });
  const apiReflection = await b.step(api, {
    points: 10,
    html: 'In a short paragraph, explain why POST /items returns 201 instead of 200. Graded by hand out of 10; you need full marks to continue.',
    richText: true,
    submission: PlainText,
    grading: CHECKOFF,
    criterion: FULL_POINTS,
  });
  const apiDemo = await b.step(api, {
    points: 10,
    html: '<p>Zip your site and request a check-off. A TA will review it.</p>',
    submission: FileUpload,
    grading: CHECKOFF,
    criterion: MANUAL_CHECKOFF,
  });

  // --- A3: sequential check-offs, one per submission type -------------------------
  const lab = b.assignment(course, {
    title: 'Checkoff Lab',
    dueInDays: 12,
    mode: StepProgressionModeEnum.SEQUENTIAL,
  });
  const labRich = await b.step(lab, {
    points: 10,
    html: '<p>Describe REST in your own words (rich text).</p>',
    submission: RichText,
    grading: CHECKOFF,
    criterion: MANUAL_CHECKOFF,
  });
  const labText = await b.step(lab, {
    points: 10,
    html: '<p>Paste the output of <code>curl -i localhost:3000/health</code>.</p>',
    submission: PlainText,
    grading: CHECKOFF,
    criterion: MANUAL_CHECKOFF,
  });
  const staticSite = await b.step(lab, {
    points: 10,
    html: '<p>Upload your static site as a zip.</p>',
    submission: FileUpload,
    grading: CHECKOFF,
    criterion: MANUAL_CHECKOFF,
    maxUploadMb: 5,
  });
  await b.step(lab, {
    points: 10,
    html: '<p>Upload your design document and diagram.</p>',
    submission: FileUpload,
    grading: CHECKOFF,
    criterion: MANUAL_CHECKOFF,
  });

  seedNotifications(b, { course, warmup, api, lab, student, ta, dakota });

  // --- A4: hidden draft ----------------------------------------------------------
  const final = b.assignment(course, {
    title: 'Final Project (draft)',
    dueInDays: 40,
    visible: false,
  });
  await b.step(final, {
    points: 50,
    html: '<p>Draft: final project brief goes here.</p>',
    submission: FileUpload,
    grading: CHECKOFF,
    criterion: MANUAL_CHECKOFF,
  });
  await b.step(final, {
    points: 50,
    html: '<p>Draft: presentation check-off.</p>',
    submission: None,
    grading: CHECKOFF,
    criterion: MANUAL_CHECKOFF,
  });

  // --- A5: minimum score gate ------------------------------------------------------
  const drills = b.assignment(course, {
    title: 'Function Drills',
    dueInDays: -3,
    mode: StepProgressionModeEnum.SEQUENTIAL,
  });
  const drillsCode = await b.step(drills, {
    points: 10,
    html: '<p>Same five functions as the warm-up. You need at least <strong>6/10</strong> to continue, or use both attempts.</p>',
    submission: FileUpload,
    grading: AUTOGRADE,
    criterion: ATTEMPT_THRESHOLD,
    unlockedAttempts: 1,
    minScore: 6,
    maxAttempts: 2,
    grader: 'js-warmup',
  });
  const drillsWrap = await b.step(drills, {
    points: 0,
    html: '<p>Wrap-up reading: <a href="https://nodejs.org/en/learn">Node.js Learn</a>.</p>',
    submission: None,
    grading: NONE,
  });

  // --- A6 and A7: not open yet -------------------------------------------------------
  const auth = b.assignment(course, {
    title: 'Authentication Lab',
    opensInDays: 3,
    beforeOpen: BeforeOpenEnum.HIDE_STEPS,
    dueInDays: 17,
  });
  await b.step(auth, {
    points: 10,
    html: '<p>Explain the difference between a session cookie and a bearer token.</p>',
    submission: RichText,
    grading: CHECKOFF,
    criterion: MANUAL_CHECKOFF,
  });
  await b.step(auth, {
    points: 20,
    html: '<p>Add a login endpoint to your API and upload the project as a zip.</p>',
    submission: FileUpload,
    grading: CHECKOFF,
    criterion: MANUAL_CHECKOFF,
  });
  const caching = b.assignment(course, {
    title: 'Caching Lab',
    opensInDays: 10,
    dueInDays: 24,
  });
  await b.step(caching, {
    points: 10,
    html: '<p>Add an <code>ETag</code> header to one endpoint and upload the project as a zip.</p>',
    submission: FileUpload,
    grading: CHECKOFF,
    criterion: MANUAL_CHECKOFF,
  });

  // --- Personas ------------------------------------------------------------------

  // alice: top student. Full marks, plus check-offs approved and waiting
  b.markRead(alice, warmupRead, 25);
  await b.autoAttempt(alice, warmupCode, 'js-warmup/perfect', { daysAgo: 24 });
  await b.autoAttempt(alice, warmupQuiz, 'text-answer/correct', {
    daysAgo: 24,
  });
  await b.autoAttempt(alice, apiCode, 'http-api/perfect', { daysAgo: 6 });
  await b.manualAttempt(alice, apiReflection, {
    daysAgo: 5,
    text: '201 Created tells the client a new resource exists, and the Location or body says where. 200 only says the request worked.',
    grade: 10,
    feedback: '<p>Exactly right.</p>',
    gradedBy: ta,
    gradedDaysAgo: 4,
  });
  await b.manualAttempt(alice, apiDemo, {
    daysAgo: 2,
    file: 'manual/project-site',
  });
  await b.manualAttempt(alice, labRich, {
    daysAgo: 9,
    text: tiptap(
      'REST models a system as resources identified by URLs.',
      'Clients use standard HTTP methods on those resources, and every request carries everything the server needs.',
    ),
    grade: 10,
    feedback: '<p>Nice and clear.</p>',
    gradedBy: ta,
    gradedDaysAgo: 8,
  });
  await b.manualAttempt(alice, labText, {
    daysAgo: 7,
    text: 'HTTP/1.1 200 OK\ncontent-type: application/json\n\n{"status":"ok"}',
    grade: 10,
    gradedBy: dakota,
    gradedDaysAgo: 6,
  });
  await b.manualAttempt(alice, staticSite, {
    daysAgo: 1,
    file: 'manual/project-site',
  });
  await b.autoAttempt(alice, drillsCode, 'js-warmup/perfect', { daysAgo: 4 });
  b.markRead(alice, drillsWrap, 4);

  // ben: partial credit and retries; out of attempts on the warm-up
  // Uses all 13 attempts without ever reaching full marks
  await b.autoAttempt(ben, warmupCode, 'js-warmup/partial', { daysAgo: 26 });
  await b.autoAttempt(ben, warmupCode, 'js-warmup/mostly-wrong', {
    daysAgo: 25,
  });
  for (let i = 0; i < 10; i++) {
    await b.autoAttempt(
      ben,
      warmupCode,
      i % 2 === 0 ? 'js-warmup/partial' : 'js-warmup/mostly-wrong',
      { daysAgo: 24.9 - i * 0.18 },
    );
  }
  await b.autoAttempt(ben, warmupCode, 'js-warmup/partial', { daysAgo: 23 });
  await b.autoAttempt(ben, warmupQuiz, 'text-answer/wrong', { daysAgo: 23 });
  await b.autoAttempt(ben, warmupQuiz, 'text-answer/verbose', { daysAgo: 22 });
  await b.autoAttempt(ben, apiCode, 'http-api/partial', { daysAgo: 4 });
  await b.autoAttempt(ben, apiCode, 'http-api/partial', { daysAgo: 3 });
  await b.manualAttempt(ben, labRich, {
    daysAgo: 8,
    text: tiptap('REST is when the server sends JSON.'),
    grade: 10,
    feedback: '<p>Approved, but read up on statelessness.</p>',
    gradedBy: ta,
    gradedDaysAgo: 7,
  });
  await b.manualAttempt(ben, labText, {
    daysAgo: 1,
    text: 'curl: (7) Failed to connect to localhost port 3000',
  });
  await b.autoAttempt(ben, drillsCode, 'js-warmup/mostly-wrong', {
    daysAgo: 4,
  });

  // carla: failing work (crashes, wrong files, wrong answers)
  await b.autoAttempt(carla, warmupCode, 'js-warmup/syntax-error', {
    daysAgo: 22,
  });
  await b.autoAttempt(carla, warmupCode, 'js-warmup/missing-file', {
    daysAgo: 21.5,
  });
  await b.autoAttempt(carla, warmupQuiz, 'text-answer/wrong', {
    daysAgo: 21.4,
  });
  await b.autoAttempt(carla, warmupQuiz, 'text-answer/wrong', {
    daysAgo: 21.3,
  });
  await b.autoAttempt(carla, apiCode, 'http-api/crash-on-load', { daysAgo: 2 });
  // Just meets the minimum score, so the next step unlocks
  await b.autoAttempt(carla, drillsCode, 'js-warmup/partial', { daysAgo: 3.5 });

  // dev: grading errors (bad zip, then a timeout left for staff to re-run)
  await b.autoAttempt(dev, warmupCode, 'js-warmup/corrupt', { daysAgo: 23 });
  await b.autoAttempt(dev, warmupCode, 'js-warmup/nested-folder', {
    daysAgo: 22,
  });
  await b.autoAttempt(dev, apiCode, 'http-api/infinite-loop', { daysAgo: 1 });

  // student@: the original account, part-way through
  b.markRead(student, warmupRead, 20);
  // 13 attempts on the warm-up code step: 2s and 6s, then a final 10, using every attempt
  await b.autoAttempt(student, warmupCode, 'js-warmup/mostly-wrong', {
    daysAgo: 20,
  });
  for (let i = 0; i < 10; i++) {
    await b.autoAttempt(
      student,
      warmupCode,
      i < 5 ? 'js-warmup/mostly-wrong' : 'js-warmup/partial',
      { daysAgo: 19.95 - i * 0.04 },
    );
  }
  await b.autoAttempt(student, warmupCode, 'js-warmup/partial', {
    daysAgo: 19.5,
  });
  await b.autoAttempt(student, warmupCode, 'js-warmup/perfect', {
    daysAgo: 19,
  });
  await b.autoAttempt(student, apiCode, 'http-api/perfect', { daysAgo: 2 });
  await b.manualAttempt(student, apiReflection, {
    daysAgo: 1,
    text: 'Because something new was created on the server.',
  });
  await b.manualAttempt(student, labRich, {
    daysAgo: 0.5,
    text: tiptap('REST uses URLs for resources and HTTP verbs for actions.'),
  });

  // emma has not started anything

  const courses = [course];
  if (includes(profile, 'medium')) {
    await seedWebServicesExtras(b, course, dakota, {
      warmupRead,
      warmupCode,
      warmupQuiz,
      apiCode,
      apiReflection,
    });
    courses.push(await seedPastWebServices(b, dakota));
    // Not signed up yet: registering with either email joins this course
    b.invite(
      course,
      ['new.student@example.com', 'late.joiner@example.com'],
      dakota,
    );
  }
  return courses;
}

async function seedWebServicesExtras(
  b: SeedBuilder,
  course: Course,
  dakota: User,
  steps: Record<
    'warmupRead' | 'warmupCode' | 'warmupQuiz' | 'apiCode' | 'apiReflection',
    Step
  >,
) {
  const [frank, grace, henry, isla, jack] = b.students(
    'frank@example.com',
    'grace@example.com',
    'henry@example.com',
    'isla@example.com',
    'jack@example.com',
  );
  b.enroll(course, [frank, grace, henry, isla, jack]);

  // grace: steady full marks
  b.markRead(grace, steps.warmupRead, 24);
  await b.autoAttempt(grace, steps.warmupCode, 'js-warmup/perfect', {
    daysAgo: 23,
  });
  await b.autoAttempt(grace, steps.warmupQuiz, 'text-answer/correct', {
    daysAgo: 23,
  });
  await b.autoAttempt(grace, steps.apiCode, 'http-api/perfect', { daysAgo: 3 });

  // henry: a reflection graded below full marks, so the next step stays locked
  await b.autoAttempt(henry, steps.warmupCode, 'js-warmup/mostly-wrong', {
    daysAgo: 22,
  });
  await b.autoAttempt(henry, steps.warmupCode, 'js-warmup/perfect', {
    daysAgo: 21,
  });
  await b.autoAttempt(henry, steps.apiCode, 'http-api/partial', { daysAgo: 5 });
  await b.autoAttempt(henry, steps.apiCode, 'http-api/perfect', { daysAgo: 4 });
  await b.manualAttempt(henry, steps.apiReflection, {
    daysAgo: 3,
    text: '201 is for created. 200 is ok.',
    grade: 6,
    feedback:
      '<p>Right idea, but say what the client learns from a 201 (where the new item lives).</p>',
    gradedBy: dakota,
    gradedDaysAgo: 2,
  });

  // isla: read the intro only
  b.markRead(isla, steps.warmupRead, 15);

  // frank: one wrong quiz answer, attempts left
  await b.autoAttempt(frank, steps.warmupQuiz, 'text-answer/wrong', {
    daysAgo: 21,
  });

  // jack has not started
}

/** Last year's run of the course: everyone finished, everything graded. */
async function seedPastWebServices(b: SeedBuilder, dakota: User) {
  const course = b.course({
    title: 'Web Services',
    teacher: dakota,
    sequence: 465,
    semester: Semester.Fall,
    year: 2025,
  });
  const [olivia, peter, quinn] = b.students(
    'olivia@example.com',
    'peter@example.com',
    'quinn@example.com',
  );
  b.enroll(course, [olivia, peter, quinn]);

  const warmup = b.assignment(course, {
    title: 'JavaScript Warm-up',
    dueInDays: -380,
  });
  const code = await b.step(warmup, {
    points: 10,
    html: '<p>Five functions in <code>index.js</code>.</p>',
    submission: FileUpload,
    grading: AUTOGRADE,
    criterion: FULL_POINTS,
    maxAttempts: 3,
    grader: 'js-warmup',
  });
  const api = b.assignment(course, {
    title: 'REST API Basics',
    dueInDays: -350,
  });
  const apiCode = await b.step(api, {
    points: 20,
    html: "<p>Items API with Node's http module.</p>",
    submission: FileUpload,
    grading: AUTOGRADE,
    criterion: FULL_POINTS,
    grader: 'http-api',
  });

  await b.autoAttempt(olivia, code, 'js-warmup/perfect', { daysAgo: 385 });
  await b.autoAttempt(olivia, apiCode, 'http-api/perfect', { daysAgo: 355 });
  await b.autoAttempt(peter, code, 'js-warmup/partial', { daysAgo: 384 });
  await b.autoAttempt(peter, code, 'js-warmup/perfect', { daysAgo: 383 });
  await b.autoAttempt(peter, apiCode, 'http-api/partial', { daysAgo: 352 });
  await b.autoAttempt(quinn, code, 'js-warmup/perfect', { daysAgo: 381 });
  await b.autoAttempt(quinn, apiCode, 'http-api/crash-on-load', {
    daysAgo: 353,
  });
  await b.autoAttempt(quinn, apiCode, 'http-api/perfect', { daysAgo: 351 });
  return course;
}
