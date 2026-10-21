import { Course } from '../../courses/entities/course.entity';
import { CourseMembershipRole } from '../../courses/enums/course-membership-role.enum';
import { Semester } from '../../courses/enums/semester.enum';
import { GradingTypeEnum } from '../../grading-type/enums/gradingType.enum';
import { StepCompletionCriterionEnum } from '../../steps/enums/stepCompletionCriterion.enum';
import { StepProgressionModeEnum } from '../../steps/enums/stepProgressionMode.enum';
import { SubmissionTypeEnum } from '../../submission-type/enums/SubmissionType.enum';
import { Role } from '../../users/enums/role.enum';
import { SeedBuilder, tiptap } from '../support/SeedBuilder';

const { FileUpload, PlainText, RichText, None } = SubmissionTypeEnum;
const { AUTOGRADE, CHECKOFF, NONE } = GradingTypeEnum;
const { FULL_POINTS, MANUAL_CHECKOFF } = StepCompletionCriterionEnum;

/** Prof. Rivera: Python with a custom grader config, and a grader that had to be fixed. */
export async function seedRivera(b: SeedBuilder): Promise<Course[]> {
  const rivera = b.user('rivera@example.com', Role.TEACHER);
  const wes = b.user('wes@example.com');
  const lena = b.user('lena@example.com');
  const [alice, ta, kai, mason, nora, omar, priya, sam, tara] = b.students(
    'alice@example.com',
    'ta@example.com',
    'kai@example.com',
    'mason@example.com',
    'nora@example.com',
    'omar@example.com',
    'priya@example.com',
    'sam@example.com',
    'tara@example.com',
  );

  // --- Intro to Programming --------------------------------------------------------
  const intro = b.course({
    title: 'Intro to Programming',
    teacher: rivera,
    sequence: 124,
    semester: Semester.Fall,
    year: 2026,
  });
  // ta@ is a TA in Web Services but a student here; lena is a TA in Data Structures
  b.enroll(intro, [alice, ta, kai, lena, mason, nora, omar, priya]);
  b.enroll(intro, [wes], CourseMembershipRole.TEACHING_ASSISTANT);

  const basics = b.assignment(intro, { title: 'Python Basics', dueInDays: 10 });
  const setup = await b.step(basics, {
    points: 0,
    html: 'Install Python 3 and run python3 --version. Mark this step done when it works.',
    richText: true,
    submission: None,
    grading: NONE,
  });
  const pyCode = await b.step(basics, {
    points: 10,
    html: '<h2>solution.py</h2><p>Write <code>celsius_to_fahrenheit</code>, <code>word_count</code> and <code>second_largest</code>. Extra credit: <code>is_anagram</code>. 5 attempts.</p>',
    submission: FileUpload,
    grading: AUTOGRADE,
    criterion: FULL_POINTS,
    maxAttempts: 5,
    grader: 'py-basics',
  });
  const hardest = await b.step(basics, {
    points: 2,
    html: '<p>What was the hardest part? A TA will check this off.</p>',
    submission: PlainText,
    grading: CHECKOFF,
    criterion: MANUAL_CHECKOFF,
  });

  // Visible, but the teacher hasn't uploaded the grader yet: submitting is refused
  const loops = b.assignment(intro, { title: 'Loops Practice', dueInDays: 17 });
  await b.step(loops, {
    points: 10,
    html: '<p>Loop exercises in <code>solution.py</code>.</p>',
    submission: FileUpload,
    grading: AUTOGRADE,
    criterion: FULL_POINTS,
    maxAttempts: 3,
    grader: 'py-basics',
    noGraderFile: true,
  });

  b.markRead(alice, setup, 9);
  await b.autoAttempt(alice, pyCode, 'py-basics/extra-credit', { daysAgo: 8 });
  await b.manualAttempt(alice, hardest, {
    daysAgo: 8,
    text: 'second_largest with duplicate values.',
    grade: 2,
    feedback: '<p>Good catch on the duplicates.</p>',
    gradedBy: wes,
    gradedDaysAgo: 7,
  });
  await b.autoAttempt(ta, pyCode, 'py-basics/perfect', { daysAgo: 6 });
  b.markRead(kai, setup, 7);
  await b.autoAttempt(kai, pyCode, 'py-basics/perfect', { daysAgo: 6 });
  await b.manualAttempt(kai, hardest, {
    daysAgo: 6,
    text: 'Remembering the colon after def.',
  });
  await b.autoAttempt(lena, pyCode, 'py-basics/partial', { daysAgo: 5 });
  await b.autoAttempt(lena, pyCode, 'py-basics/runtime-error', { daysAgo: 4 });
  await b.autoAttempt(mason, pyCode, 'py-basics/syntax-error', { daysAgo: 5 });
  await b.autoAttempt(mason, pyCode, 'py-basics/perfect', { daysAgo: 4.8 });
  await b.manualAttempt(mason, hardest, {
    daysAgo: 4.8,
    text: 'Syntax errors. I forgot a colon.',
  });
  await b.autoAttempt(nora, pyCode, 'py-basics/partial', { daysAgo: 3 });
  await b.autoAttempt(omar, pyCode, 'py-basics/syntax-error', { daysAgo: 2 });
  // priya has not started

  // --- Data Structures ----------------------------------------------------------
  const ds = b.course({
    title: 'Data Structures',
    teacher: rivera,
    sequence: 215,
    semester: Semester.Fall,
    year: 2026,
  });
  b.enroll(ds, [kai, mason, nora, sam, tara]);
  b.enroll(ds, [lena], CourseMembershipRole.TEACHING_ASSISTANT);

  // The first grader upload had a typo, so early submissions errored. The teacher has
  // uploaded the fix and re-run some of them; nora's and sam's still need re-running.
  const stacks = b.assignment(ds, { title: 'Stacks Lab', dueInDays: -2 });
  const stackCode = await b.step(stacks, {
    points: 20,
    html: '<p>Implement <code>Stack</code> in <code>stack.py</code> with push, pop, peek, is_empty and size. pop on an empty stack raises IndexError. 4 attempts.</p>',
    submission: FileUpload,
    grading: AUTOGRADE,
    criterion: FULL_POINTS,
    maxAttempts: 4,
    grader: 'ds-stack',
  });
  const broken = { grader: 'ds-stack-broken' as const };
  await b.autoAttempt(kai, stackCode, 'ds-stack/perfect', {
    ...broken,
    daysAgo: 6,
    regradedBy: rivera,
    regradeDaysAgo: 4,
  });
  await b.autoAttempt(mason, stackCode, 'ds-stack/partial', {
    ...broken,
    daysAgo: 6,
    regradedBy: rivera,
    regradeDaysAgo: 4,
  });
  await b.autoAttempt(mason, stackCode, 'ds-stack/perfect', { daysAgo: 3 });
  await b.autoAttempt(nora, stackCode, 'ds-stack/perfect', {
    ...broken,
    daysAgo: 5.5,
  });
  await b.autoAttempt(sam, stackCode, 'ds-stack/partial', {
    ...broken,
    daysAgo: 5,
  });
  await b.autoAttempt(tara, stackCode, 'ds-stack/missing-class', {
    daysAgo: 3.5,
  });
  await b.autoAttempt(tara, stackCode, 'ds-stack/partial', { daysAgo: 3 });

  const queues = b.assignment(ds, {
    title: 'Queues Lab (draft)',
    dueInDays: 9,
    visible: false,
  });
  await b.step(queues, {
    points: 20,
    html: '<p>Draft: queue lab, reusing the stack grader for now.</p>',
    submission: FileUpload,
    grading: AUTOGRADE,
    criterion: FULL_POINTS,
    grader: 'ds-stack',
  });

  return [intro, ds];
}

/** Prof. Chen: manual grading and check-offs, and a grader whose output is broken. */
export async function seedChen(b: SeedBuilder): Promise<Course[]> {
  const chen = b.user('chen@example.com', Role.TEACHER);
  const wes = b.user('wes@example.com');
  const [ben, frank, rosa, sam, uma, victor] = b.students(
    'ben@example.com',
    'frank@example.com',
    'rosa@example.com',
    'sam@example.com',
    'uma@example.com',
    'victor@example.com',
  );

  const se = b.course({
    title: 'Software Engineering',
    teacher: chen,
    sequence: 314,
    semester: Semester.Fall,
    year: 2026,
  });
  b.enroll(se, [ben, frank, rosa, sam, uma, victor]);
  b.enroll(se, [wes], CourseMembershipRole.TEACHING_ASSISTANT);

  const charter = b.assignment(se, { title: 'Team Charter', dueInDays: -14 });
  const charterText = await b.step(charter, {
    points: 5,
    html: '<p>Write your team charter: roles, meeting times, how you decide.</p>',
    submission: RichText,
    grading: CHECKOFF,
    criterion: MANUAL_CHECKOFF,
  });
  const designDoc = await b.step(charter, {
    points: 20,
    html: '<p>Upload your design doc and architecture diagram. Graded out of 20; full marks completes the step.</p>',
    submission: FileUpload,
    grading: CHECKOFF,
    criterion: FULL_POINTS,
  });
  const reading = await b.step(charter, {
    points: 0,
    html: '<p>Read the team contract guidelines.</p>',
    submission: None,
    grading: NONE,
  });

  const charterBody = tiptap(
    'Roles: Rosa (lead), Uma (backend), Victor (frontend).',
    'We meet Tuesdays at 4pm and decide by majority vote.',
  );
  await b.manualAttempt(rosa, charterText, {
    daysAgo: 18,
    text: charterBody,
    grade: 5,
    feedback: '<p>Approved.</p>',
    gradedBy: wes,
    gradedDaysAgo: 17,
  });
  await b.manualAttempt(rosa, designDoc, {
    daysAgo: 16,
    file: 'manual/design-doc',
    grade: 20,
    feedback: '<p>Thorough. Good call flagging the tile caching question.</p>',
    gradedBy: chen,
    gradedDaysAgo: 15,
  });
  b.markRead(rosa, reading, 15);
  await b.manualAttempt(uma, charterText, {
    daysAgo: 18,
    text: charterBody,
    grade: 5,
    gradedBy: wes,
    gradedDaysAgo: 17,
  });
  await b.manualAttempt(uma, designDoc, {
    daysAgo: 16,
    file: 'manual/design-doc',
    grade: 14,
    feedback: '<p>Missing the data model. Add it and resubmit.</p>',
    gradedBy: chen,
    gradedDaysAgo: 15,
  });
  await b.manualAttempt(uma, designDoc, {
    daysAgo: 2,
    file: 'manual/design-doc',
  });
  await b.manualAttempt(victor, charterText, {
    daysAgo: 13,
    text: tiptap('We will figure it out.'),
  });
  await b.manualAttempt(victor, designDoc, {
    daysAgo: 13,
    file: 'manual/project-site',
    grade: 0,
    feedback:
      '<p>This is your website, not the design doc. Please upload the design doc.</p>',
    gradedBy: wes,
    gradedDaysAgo: 12,
  });
  await b.manualAttempt(frank, charterText, {
    daysAgo: 3,
    text: tiptap('Frank: everything. Meetings: whenever.'),
  });
  await b.manualAttempt(frank, designDoc, {
    daysAgo: 3,
    file: 'manual/design-doc',
  });
  await b.manualAttempt(ben, charterText, {
    daysAgo: 15,
    text: charterBody,
    grade: 5,
    gradedBy: chen,
    gradedDaysAgo: 14,
  });
  // sam has not started

  // Every run fails reading the grader's output until Chen fixes the grader
  const style = b.assignment(se, { title: 'Code Style Check', dueInDays: 3 });
  const styleStep = await b.step(style, {
    points: 5,
    html: '<p>Upload your code; an automatic style check runs on it.</p>',
    submission: FileUpload,
    grading: AUTOGRADE,
    criterion: FULL_POINTS,
    maxAttempts: 3,
    grader: 'output-broken',
  });
  await b.autoAttempt(rosa, styleStep, 'js-warmup/perfect', { daysAgo: 1 });
  await b.autoAttempt(uma, styleStep, 'js-warmup/partial', { daysAgo: 0.8 });

  const sprint = b.assignment(se, {
    title: 'Sprint Demo',
    dueInDays: 20,
    mode: StepProgressionModeEnum.SEQUENTIAL,
  });
  const goal = await b.step(sprint, {
    points: 5,
    html: '<p>State your sprint goal.</p>',
    submission: PlainText,
    grading: CHECKOFF,
    criterion: MANUAL_CHECKOFF,
  });
  const retro = await b.step(sprint, {
    points: 5,
    html: '<p>Write a short retrospective.</p>',
    submission: RichText,
    grading: CHECKOFF,
    criterion: MANUAL_CHECKOFF,
  });
  await b.step(sprint, {
    points: 10,
    html: '<p>Upload the demo build.</p>',
    submission: FileUpload,
    grading: CHECKOFF,
    criterion: MANUAL_CHECKOFF,
  });
  await b.manualAttempt(rosa, goal, {
    daysAgo: 4,
    text: 'Users can search trails by difficulty.',
    grade: 5,
    gradedBy: wes,
    gradedDaysAgo: 3,
  });
  await b.manualAttempt(rosa, retro, {
    daysAgo: 1,
    text: tiptap('Went well: pairing.', 'To improve: smaller pull requests.'),
  });
  await b.manualAttempt(frank, goal, {
    daysAgo: 2,
    text: 'Finish everything.',
  });

  // A future semester: students enrolled, nothing published yet
  const senior = b.course({
    title: 'Senior Project',
    teacher: chen,
    sequence: 490,
    semester: Semester.Winter,
    year: 2027,
  });
  b.enroll(senior, [rosa, uma]);
  const proposal = b.assignment(senior, {
    title: 'Project Proposal (draft)',
    dueInDays: 100,
    visible: false,
  });
  await b.step(proposal, {
    points: 10,
    html: '<p>Draft: one-page proposal.</p>',
    submission: FileUpload,
    grading: CHECKOFF,
    criterion: MANUAL_CHECKOFF,
  });

  return [se, senior];
}

/**
 * Prof. Okafor: a course that is set up but not started, and a teacher with nothing.
 * Okafor is also a platform admin, the one combination of account roles allowed.
 */
export async function seedOkafor(b: SeedBuilder): Promise<Course[]> {
  const okafor = b.user(
    'okafor@example.com',
    Role.TEACHER,
    Role.PLATFORM_ADMIN,
  );
  b.user('newteacher@example.com', Role.TEACHER);
  const students = b.students(
    'xavier@example.com',
    'yara@example.com',
    'zane@example.com',
  );

  const db = b.course({
    title: 'Database Systems',
    teacher: okafor,
    sequence: 355,
    semester: Semester.Fall,
    year: 2026,
  });
  b.enroll(db, students);

  const er = b.assignment(db, {
    title: 'ER Diagrams (draft)',
    dueInDays: 21,
    visible: false,
  });
  await b.step(er, {
    points: 10,
    html: '<p>Draft: draw an ER diagram for a library.</p>',
    submission: FileUpload,
    grading: CHECKOFF,
    criterion: MANUAL_CHECKOFF,
  });
  await b.step(er, {
    points: 5,
    html: '<p>Draft: name one weak entity.</p>',
    submission: PlainText,
    grading: CHECKOFF,
    criterion: MANUAL_CHECKOFF,
  });
  // Published with no steps yet
  b.assignment(db, { title: 'Course Overview' });

  return [db];
}
