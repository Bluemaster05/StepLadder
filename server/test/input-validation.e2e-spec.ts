import { createTestApp, TestApp } from './helpers/app';
import { Agent, anonymous, csrf, loginAs } from './helpers/auth';
import {
  enroll,
  LookupTypes,
  seedAssignment,
  seedCourse,
  seedLookupTypes,
  seedSolution,
  seedStep,
  seedSubmission,
  seedUser,
} from './helpers/factories';
import { Role } from '../src/users/enums/role.enum';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';

const NUL = 'a\u0000b';
const HUGE = '999999999999999999999999999999';
const FAR_DATE = '+200000-01-01T00:00:00.000Z';

const CONFIG = {
  name: 'Validation config',
  image: 'node:20-bullseye',
  networkAccess: 'NONE',
  timeoutSeconds: 300,
  memoryMb: 1024,
  inputFilePath: 'config/input.json',
  outputFilePath: 'results/result.json',
  studentDir: 'submission',
  graderDir: 'grader',
  textAnswerFileName: 'answer.md',
  command: 'bash grader/run.sh',
  workingDir: '.',
  unwrapSingleFolder: false,
};

interface ErrorBody {
  message: string | string[];
}

// Each bad value must be a 400 whose message names the field, never a 500
describe('Input validation (e2e)', () => {
  let ctx: TestApp;
  let types: LookupTypes;
  /** Teaches the course and is a platform admin, so every route is open. */
  let staff: Agent;
  let student: Agent;
  let courseId: number;
  let assignmentId: number;
  let stepId: number;
  let submissionId: number;
  let configId: number;
  let labId: number;

  const send = async (
    method: 'post' | 'patch' | 'put',
    url: string,
    body: object,
    status: number,
    agent: Agent = staff,
  ) =>
    agent[method](url)
      .set('X-CSRF-Token', await csrf(agent))
      .send(body)
      .expect(status);

  const messagesOf = (body: unknown): string[] => {
    const { message } = body as ErrorBody;
    return Array.isArray(message) ? message : [message];
  };

  const rejects = async (
    method: 'post' | 'patch' | 'put',
    url: string,
    body: object,
    expected: string | RegExp,
    agent: Agent = staff,
  ) => {
    const res = await send(method, url, body, 400, agent);
    const messages = messagesOf(res.body);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatch(expected);
  };

  const rejectsQuery = async (
    url: string,
    query: Record<string, string>,
    expected: string | RegExp,
  ) => {
    const res = await staff.get(url).query(query).expect(400);
    const messages = messagesOf(res.body);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatch(expected);
  };

  const patchStep = async (fields: Record<string, string>) => {
    const req = staff
      .patch(`/api/steps/${stepId}`)
      .set('X-CSRF-Token', await csrf(staff));
    for (const [key, value] of Object.entries(fields)) req.field(key, value);
    return req;
  };

  beforeAll(async () => {
    ctx = await createTestApp();
    const em = ctx.orm.em.fork();
    types = await seedLookupTypes(em);
    const staffUser = await seedUser(em, [Role.TEACHER, Role.PLATFORM_ADMIN]);
    const studentUser = await seedUser(em, Role.STUDENT);
    const course = await seedCourse(em, staffUser);
    await enroll(em, course, studentUser);
    const assignment = await seedAssignment(em, course);
    const step = await seedStep(em, assignment, {
      gradingType: types.grading[GradingTypeEnum.CHECKOFF],
      submissionType: types.submission[SubmissionTypeEnum.PlainText],
    });
    const solution = await seedSolution(em, studentUser, step);
    submissionId = (await seedSubmission(em, solution)).id;
    courseId = course.id;
    assignmentId = assignment.id;
    stepId = step.id;

    staff = await loginAs(ctx.app, staffUser.email);
    student = await loginAs(ctx.app, studentUser.email);
    configId = (await send('post', '/api/grader-configs', CONFIG, 201)).body
      .id as number;
    labId = (await send('post', '/api/labs', { name: 'Lab' }, 201)).body
      .id as number;
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe('null for a field that needs a value', () => {
    it.each([['title', 'Title']])('course %s', async (field, label) => {
      await rejects(
        'patch',
        `/api/courses/${courseId}`,
        { [field]: null },
        label,
      );
    });

    it.each([
      ['title', 'Title'],
      ['visableToStudents', 'Publish to students'],
      ['isClosed', 'Is closed'],
      ['allowLateSubmissions', 'Allow late submissions'],
      ['step_progression_mode', 'Step progression mode'],
    ])('assignment %s', async (field, label) => {
      await rejects(
        'patch',
        `/api/assignments/${assignmentId}`,
        { [field]: null },
        label,
      );
    });

    it('submission feedback', async () => {
      await rejects(
        'patch',
        `/api/submissions/${submissionId}`,
        { grade: 5, feedback_html: null },
        'Feedback',
      );
    });

    it.each(Object.keys(CONFIG))('grader config %s', async (field) => {
      await rejects(
        'patch',
        `/api/grader-configs/${configId}`,
        { [field]: null },
        /^[A-Z].+ (must be|is required|must not)/,
      );
    });

    it.each([
      'maxGraderTimeoutSeconds',
      'maxGraderMemoryMb',
      'maxUploadMb',
      'maxBuildSeconds',
      'maxBuildMemoryMb',
      'maxImageMb',
      'sandboxShellEnabled',
      'agentAccessEnabled',
      'maxSandboxSessions',
      'gradingConcurrency',
      'sandboxConcurrency',
      'graderCpuLimit',
    ])('platform limit %s', async (field) => {
      await rejects(
        'patch',
        '/api/grader-configs/limits',
        { [field]: null },
        /must be/,
      );
    });

    it.each(['requestLogMode', 'logRetentionDays', 'slowRequestMs'])(
      'log setting %s',
      async (field) => {
        await rejects(
          'patch',
          '/api/admin/logs/settings',
          { [field]: null },
          /must be/,
        );
      },
    );

    it.each(['name', 'totalPoints', 'settings'])('lab %s', async (field) => {
      await rejects(
        'patch',
        `/api/labs/${labId}`,
        { [field]: null },
        /must be|is required/,
      );
    });

    it.each(Object.keys(CONFIG).filter((field) => field !== 'name'))(
      'lab setting %s',
      async (field) => {
        await rejects(
          'patch',
          `/api/labs/${labId}`,
          { settings: { [field]: null } },
          /must be|is required/,
        );
      },
    );

    it('leaves a lab that can still be saved as a config', async () => {
      await send(
        'patch',
        `/api/labs/${labId}`,
        { settings: { image: null, memoryMb: null, timeoutSeconds: null } },
        400,
      );
      await send(
        'post',
        `/api/labs/${labId}/save-config`,
        { mode: 'new', name: 'From the lab' },
        201,
      );
    });

    it('still clears the fields that may be empty', async () => {
      await send(
        'patch',
        `/api/courses/${courseId}`,
        { sequence_number: null, semester: null, year: null },
        200,
      );
      await send(
        'patch',
        `/api/assignments/${assignmentId}`,
        { due_date: null, instructions: null },
        200,
      );
      await send(
        'patch',
        `/api/grader-configs/${configId}`,
        { description: null },
        200,
      );
    });
  });

  describe('a NUL character', () => {
    const REFUSED = 'cannot contain NUL characters.';

    it('in a body', async () => {
      const writes: ['post' | 'patch', string, object, string][] = [
        ['post', '/api/courses', { title: NUL }, 'Title'],
        ['patch', `/api/courses/${courseId}`, { title: NUL }, 'Title'],
        ['patch', `/api/assignments/${assignmentId}`, { title: NUL }, 'Title'],
        [
          'patch',
          `/api/assignments/${assignmentId}`,
          { instructions: NUL },
          'Instructions',
        ],
        [
          'patch',
          `/api/submissions/${submissionId}`,
          { grade: 1, feedback_html: NUL },
          'Feedback',
        ],
        ['patch', `/api/grader-configs/${configId}`, { name: NUL }, 'Name'],
        ['patch', `/api/labs/${labId}`, { name: NUL }, 'Name'],
        [
          'patch',
          `/api/labs/${labId}`,
          { settings: { setupCommand: NUL } },
          'Setup command',
        ],
        [
          'post',
          '/api/users',
          { firstName: NUL, lastName: 'B', email: 'nul@test.local' },
          'First name',
        ],
      ];
      for (const [method, url, body, label] of writes) {
        await rejects(method, url, body, `${label} ${REFUSED}`);
      }
    });

    it('in a multipart field', async () => {
      const res = await patchStep({ title: NUL });
      expect(res.status).toBe(400);
      expect(messagesOf(res.body)).toEqual([`Title ${REFUSED}`]);
    });

    it('in a search or filter', async () => {
      const reads: [string, string][] = [
        ['/api/users/search', 'search'],
        [`/api/courses/${courseId}/student-candidates`, 'search'],
        ['/api/grading-runs', 'student'],
        ['/api/grading-runs/summary', 'student'],
        ['/api/grader-queue', 'search'],
        ['/api/grader-queue/students', 'search'],
        ['/api/admin/logs/requests', 'path'],
        ['/api/admin/logs/app', 'search'],
        ['/api/admin/performance/requests', 'route'],
      ];
      for (const [url, param] of reads) {
        await rejectsQuery(url, { [param]: NUL }, REFUSED);
      }
    });

    it('in the URL', async () => {
      const res = await staff.get('/api/admin/jobs/a%00b').expect(400);
      expect(messagesOf(res.body)).toEqual([`Key ${REFUSED}`]);
    });

    it('in a login, which is refused before any route runs', async () => {
      await anonymous(ctx.app)
        .post('/api/auth/login')
        .send({ email: `a\u0000@test.local`, password: 'password123' })
        .expect((res) => {
          if (![400, 401].includes(res.status))
            throw new Error(`Got ${res.status}`);
        });
    });
  });

  describe('dates and numbers out of range', () => {
    it.each([
      '/api/grading-runs',
      '/api/grading-runs/summary',
      '/api/admin/logs/requests',
      '/api/admin/logs/app',
      '/api/admin/performance/requests',
      '/api/admin/performance/endpoints',
      '/api/admin/performance/server',
    ])('%s refuses a date it cannot store', async (url) => {
      await rejectsQuery(url, { from: FAR_DATE }, 'From must be a valid date.');
      await rejectsQuery(url, { to: FAR_DATE }, 'To must be a valid date.');
      await rejectsQuery(url, { to: '2026-W01' }, 'To must be a valid date.');
      await staff
        .get(url)
        .query({ to: '2026-01-01T00:00:00.000Z' })
        .expect(200);
    });

    it('a page number past the maximum', async () => {
      for (const url of [
        '/api/users/search',
        `/api/grader-configs/${configId}/usage`,
        '/api/admin/jobs/purge-logs/runs',
      ]) {
        await rejectsQuery(url, { page: HUGE }, 'Page must be');
      }
    });

    it('an id past the maximum, in the URL and in a query', async () => {
      await rejectsQuery(
        '/api/grading-runs',
        { courseId: HUGE },
        'Course must',
      );
      await staff
        .get(`/api/courses/${HUGE}`)
        .expect((res) => expect([400, 403, 404]).toContain(res.status));
    });

    it('a week date as a due date', async () => {
      const expected = 'Due date must be a valid date.';
      const body = { due_date: '2026-W01' };
      await rejects(
        'patch',
        `/api/assignments/${assignmentId}`,
        body,
        expected,
      );
      await rejects(
        'post',
        '/api/assignments',
        { ...body, title: 'Week', course_id: courseId },
        expected,
      );
    });
  });

  describe('step fields', () => {
    it.each(['', 'null'])(
      'clears the passing score with "%s"',
      async (empty) => {
        const set = await patchStep({ min_score: '5' });
        expect(set.body.min_score).toBe(5);
        const cleared = await patchStep({ min_score: empty });
        expect(cleared.status).toBe(200);
        expect(cleared.body.min_score).toBeNull();
      },
    );

    it.each([
      ['points', 'Points'],
      ['order', 'Order'],
      ['unlocked_attempts', 'Unlocked attempts'],
      ['min_score', 'Passing score'],
    ])('refuses blank %s instead of saving 0', async (field, label) => {
      const res = await patchStep({ [field]: '  ' });
      expect(res.status).toBe(400);
      expect(messagesOf(res.body)).toEqual([
        `${label} must be a whole number.`,
      ]);
    });

    it('refuses an unreadable draft setting', async () => {
      const res = await patchStep({ is_draft: 'banana' });
      expect(res.status).toBe(400);
      expect(messagesOf(res.body)[0]).toMatch(/must be true or false\.$/);
    });

    it('says how long a field may be', async () => {
      const res = await patchStep({ step_html: 'x'.repeat(1024 * 1024 + 1) });
      expect(res.status).toBe(413);
      expect(messagesOf(res.body)[0]).toContain('maximum is 1 MB');
    });
  });

  describe('values that used to be changed or accepted silently', () => {
    it('refuses blank numbers', async () => {
      await rejects(
        'patch',
        `/api/labs/${labId}`,
        { totalPoints: '' },
        'must be a whole number.',
      );
      await rejects(
        'patch',
        '/api/grader-configs/limits',
        { maxSandboxSessions: ' ' },
        'must be a whole number.',
      );
    });

    it('refuses a grader command of only spaces', async () => {
      await rejects(
        'patch',
        `/api/grader-configs/${configId}`,
        { command: '   ' },
        'Command is required.',
      );
    });

    it("refuses a grade above the step's points, and keeps full marks", async () => {
      const url = `/api/submissions/${submissionId}`;
      await rejects(
        'patch',
        url,
        { grade: 11 },
        "Grade can't be more than 10.",
      );
      await send('patch', url, { grade: 10 }, 200);
    });
  });

  describe('readable messages', () => {
    it('gives one message for a missing title', async () => {
      await rejects('post', '/api/courses', {}, 'Title is required.');
    });

    it('explains a bad id', async () => {
      const res = await staff.get('/api/courses/abc').expect(400);
      expect(messagesOf(res.body)).toEqual(['ID must be a whole number.']);
      for (const course_id of [null, 1.5, 0]) {
        await rejects(
          'post',
          '/api/assignments',
          { title: 'Bad id', course_id },
          /^Course must be/,
        );
      }
    });

    it('explains malformed JSON', async () => {
      const res = await staff
        .patch(`/api/courses/${courseId}`)
        .set('X-CSRF-Token', await csrf(staff))
        .set('Content-Type', 'application/json')
        .send('{"title":')
        .expect(400);
      expect(messagesOf(res.body)).toEqual(['Invalid JSON in request body.']);
    });

    it('gives the limit for a body that is too large', async () => {
      const res = await send(
        'patch',
        `/api/assignments/${assignmentId}`,
        { instructions: 'x'.repeat(150 * 1024) },
        413,
      );
      expect(messagesOf(res.body)[0]).toContain('maximum is 100 KB');
    });

    it('calls rich text by its label', async () => {
      const res = await patchStep({
        content_type: 'RICH_TEXT',
        step_rich_text: 'not a document',
      });
      expect(res.status).toBe(400);
      expect(messagesOf(res.body)[0]).not.toMatch(/step_rich_text|TipTap/);
    });
  });

  it('checks what students send too', async () => {
    const req = student
      .post('/api/submissions')
      .set('X-CSRF-Token', await csrf(student));
    const res = await req.field('step_id', stepId).field('content', NUL);
    expect(res.status).toBe(400);
    expect(messagesOf(res.body)[0]).toContain('cannot contain NUL characters.');
  });
});
