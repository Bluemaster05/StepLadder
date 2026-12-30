import { promises as fs } from 'fs';
import path from 'path';
import { gunzipSync, gzipSync } from 'zlib';
import { extract, pack } from 'tar-stream';
import { buffer } from 'stream/consumers';
import { createTestApp, type TestApp } from './helpers/app';
import { anonymous, csrf, loginAs, type Agent } from './helpers/auth';
import {
  enroll,
  seedCourse,
  seedLookupTypes,
  seedSolution,
  seedSubmission,
  seedUser,
  type LookupTypes,
} from './helpers/factories';
import { Role } from '../src/users/enums/role.enum';
import type { User } from '../src/users/entities/user.entity';
import { Course } from '../src/courses/entities/course.entity';
import { Step } from '../src/steps/entities/step.entity';
import { Lab } from '../src/labs/entities/lab.entity';
import { GraderConfig } from '../src/grader-configs/entities/grader-config.entity';
import { GraderImageBuild } from '../src/grader-images/entities/grader-image-build.entity';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import {
  getAssignmentAttachmentsDir,
  getGradingFilesDir,
  getLabsDir,
  getUploadTempDir,
} from '../src/common/functions/storagePaths';
import type {
  TransferExportSummaryDto,
  TransferImportResultDto,
  TransferOptionsDto,
} from '../src/transfer/dto/transfer.dto';
import type { TransferManifest } from '../src/transfer/transferFormat';

const GRADER_ZIP = path.join(__dirname, 'testingZips/basic-grader.zip');
const RICH_TEXT = JSON.stringify({
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Write a loop' }] },
  ],
});

type Entries = Map<string, Buffer>;

async function unpack(archive: Buffer): Promise<Entries> {
  const entries: Entries = new Map();
  const tar = extract();
  tar.end(gunzipSync(archive));
  for await (const entry of tar) {
    entries.set(entry.header.name, await buffer(entry));
  }
  return entries;
}

async function repack(entries: Entries): Promise<Buffer> {
  const tar = pack();
  for (const [name, content] of entries) tar.entry({ name }, content);
  tar.finalize();
  return gzipSync(await buffer(tar));
}

const manifestOf = (entries: Entries) =>
  JSON.parse(
    entries.get('manifest.json')?.toString('utf8') ?? '',
  ) as TransferManifest;

describe('Moving courses and labs between servers (e2e)', () => {
  let t: TestApp;
  let types: LookupTypes;
  let teacherUser: User;
  let teacher: Agent;
  let admin: Agent;
  let student: Agent;
  let studentUser: User;
  let courseId: number;
  let labId: number;
  let configId: number;
  let assignmentId: number;
  let autogradedStepId: number;

  const post = async <T = { id: number }>(
    agent: Agent,
    url: string,
    body: object,
  ) => {
    const res = await agent
      .post(url)
      .set('X-CSRF-Token', await csrf(agent))
      .send(body)
      .expect(201);
    return res.body as T;
  };

  const download = async (agent: Agent, query: string) => {
    const res = await agent
      .get(`/api/transfer/export?${query}`)
      .buffer(true)
      .parse((stream, done) => {
        const chunks: Buffer[] = [];
        stream.on('data', (chunk: Buffer) => chunks.push(chunk));
        stream.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    return res as unknown as { body: Buffer; headers: Record<string, string> };
  };

  const upload = async (agent: Agent, archive: Buffer, status = 201) => {
    const res = await agent
      .post('/api/transfer/import')
      .set('X-CSRF-Token', await csrf(agent))
      .attach('file', archive, 'export.stepladder')
      .expect(status);
    return res.body as TransferImportResultDto & { message: string };
  };

  const newTeacher = async (label: string) => {
    const user = await seedUser(t.orm.em.fork(), Role.TEACHER, label);
    return { user, agent: await loginAs(t.app, user.email) };
  };

  /** Every stored file, to check that a failed import leaves none behind. */
  const storedFiles = async () => {
    const lists = await Promise.all(
      [
        getGradingFilesDir(),
        getAssignmentAttachmentsDir(),
        getLabsDir(),
        getUploadTempDir(),
      ].map((dir) => fs.readdir(dir, { recursive: true }).catch(() => [])),
    );
    // An upload's own temp file is deleted just after the reply is sent
    return lists
      .flat()
      .filter((name) => !name.endsWith('.upload') || name.includes(path.sep))
      .sort();
  };

  beforeAll(async () => {
    t = await createTestApp();
    const em = t.orm.em.fork();
    types = await seedLookupTypes(em);
    teacherUser = await seedUser(em, Role.TEACHER, 'transfer.teacher');
    studentUser = await seedUser(em, Role.STUDENT, 'transfer.student');
    const adminUser = await seedUser(em, Role.PLATFORM_ADMIN, 'transfer.admin');
    teacher = await loginAs(t.app, teacherUser.email);
    student = await loginAs(t.app, studentUser.email);
    admin = await loginAs(t.app, adminUser.email);

    // Built through the API, so it's what a teacher's own work looks like
    const course = await post(teacher, '/api/courses', {
      title: 'Intro to Python',
      sequence_number: 101,
      semester: 'Fall',
      year: 2026,
    });
    courseId = course.id;
    const assignment = await post(teacher, '/api/assignments', {
      title: 'Loops',
      course_id: courseId,
      due_date: '2027-01-15T12:00:00.000Z',
      open_date: '2027-01-08T12:00:00.000Z',
      beforeOpen: 'HIDE_STEPS',
      visableToStudents: true,
      isClosed: true,
      allowLateSubmissions: true,
      step_progression_mode: 'SEQUENTIAL',
      instructions: '<p>Read <b>this</b> first</p>',
      instructions_format: 'HTML',
    });
    assignmentId = assignment.id;

    const lab = await post(teacher, '/api/labs', { name: 'Loop grader' });
    labId = lab.id;
    await teacher
      .patch(`/api/labs/${labId}`)
      .set('X-CSRF-Token', await csrf(teacher))
      .send({
        settings: { command: 'bash teachers/check.sh', timeoutSeconds: 300 },
        buildCommand: 'echo build',
        totalPoints: 25,
      })
      .expect(200);
    await teacher
      .put(`/api/labs/${labId}/grader`)
      .set('X-CSRF-Token', await csrf(teacher))
      .attach('file', GRADER_ZIP)
      .expect(200);
    for (const [name, kind] of [
      ['Correct', 'ZIP'],
      ['Empty', 'TEXT'],
    ]) {
      const request = teacher
        .post(`/api/labs/${labId}/samples`)
        .set('X-CSRF-Token', await csrf(teacher))
        .field('name', name)
        .field('kind', kind)
        .field('expectedScore', 5);
      await (
        kind === 'ZIP'
          ? request.attach('file', GRADER_ZIP)
          : request.field('textContent', 'my answer')
      ).expect(201);
    }
    configId = (
      await post<{ configId: number }>(
        teacher,
        `/api/labs/${labId}/save-config`,
        { mode: 'new', name: 'Python checks' },
      )
    ).configId;

    const autograded = await teacher
      .post('/api/steps')
      .set('X-CSRF-Token', await csrf(teacher))
      .field('assignment_id', assignmentId)
      .field('title', 'Write a loop')
      .field('content_type', 'RICH_TEXT')
      .field('step_rich_text', RICH_TEXT)
      .field('grading_notes', 'Look for off-by-one errors')
      .field('grading_notes_format', 'PLAIN_TEXT')
      .field('points', 25)
      .field('max_attempts', 3)
      .field('min_score', 20)
      .field('grade_policy', 'LATEST')
      .field('resubmit_cooldown_minutes', 45)
      .field('grading_delay_minutes', 15)
      .field('completion_criterion', 'FULL_POINTS')
      .field('grading_type_id', types.grading[GradingTypeEnum.AUTOGRADE].id)
      .field(
        'submission_type_id',
        types.submission[SubmissionTypeEnum.FileUpload].id,
      )
      .field('grader_config_id', configId)
      .field('build_command', 'echo build')
      .field('max_upload_mb', 80)
      .attach('file', GRADER_ZIP)
      .expect(201);
    autogradedStepId = (autograded.body as { id: number }).id;
    await teacher
      .post('/api/steps')
      .set('X-CSRF-Token', await csrf(teacher))
      .field('assignment_id', assignmentId)
      .field('title', 'Explain it')
      .field('step_html', '<h1>Explain</h1>')
      .field('is_draft', 'true')
      .expect(201);

    await teacher
      .post(`/api/assignments/${assignmentId}/attachments`)
      .set('X-CSRF-Token', await csrf(teacher))
      .attach('file', Buffer.from('a,b\n1,2\n'), 'data.csv')
      .expect(201);
    await post(teacher, `/api/assignments/${assignmentId}/attachments/links`, {
      url: 'https://docs.python.org/3/',
      title: 'Python docs',
    });
    await teacher
      .post(
        `/api/assignments/${assignmentId}/attachments?stepId=${autogradedStepId}`,
      )
      .set('X-CSRF-Token', await csrf(teacher))
      .attach('file', Buffer.from('hint'), 'hint.txt')
      .expect(201);

    const db = t.orm.em.fork();
    await enroll(db, await db.findOneOrFail(Course, courseId), studentUser);
    const step = await db.findOneOrFail(Step, autogradedStepId);
    await seedSubmission(db, await seedSolution(db, studentUser, step), {
      content: 'the-student-answer',
    });
  });

  afterAll(() => t.close());

  it('lists what the teacher can export, and nobody else’s', async () => {
    const other = await newTeacher('transfer.lists');
    await seedCourse(t.orm.em.fork(), other.user, 'Someone else’s');
    const res = await teacher.get('/api/transfer/options').expect(200);
    const options = res.body as TransferOptionsDto;
    expect(options.courses).toEqual([
      {
        id: courseId,
        title: 'Intro to Python',
        semester: 'Fall',
        year: 2026,
        archived: false,
        assignmentCount: 1,
      },
    ]);
    expect(options.labs).toEqual([
      { id: labId, name: 'Loop grader', sampleCount: 2 },
    ]);
    expect(options.configs).toEqual([{ id: configId, name: 'Python checks' }]);
    expect(options.maxImportMb).toBeGreaterThan(0);
  });

  it('is only for teachers, and only for their own work', async () => {
    await anonymous(t.app).get('/api/transfer/options').expect(401);
    for (const agent of [student, admin]) {
      await agent.get('/api/transfer/options').expect(403);
      await agent.get(`/api/transfer/export?courseIds=${courseId}`).expect(403);
    }
    await upload(student, Buffer.from('x'), 403);
    const other = await newTeacher('transfer.nosy');
    for (const query of [
      `courseIds=${courseId}`,
      `labIds=${labId}`,
      `configIds=${configId}`,
    ]) {
      await other.agent.get(`/api/transfer/export?${query}`).expect(404);
      await other.agent
        .get(`/api/transfer/export/summary?${query}`)
        .expect(404);
    }
    await teacher.get('/api/transfer/export').expect(400);
    await teacher.get('/api/transfer/export?courseIds=abc').expect(400);
  });

  it('holds no student data', async () => {
    const { body } = await download(teacher, `courseIds=${courseId}`);
    const text = gunzipSync(body).toString('latin1');
    expect(text).toContain('Write a loop');
    expect(text).not.toContain('the-student-answer');
    expect(text).not.toContain(studentUser.email);
    expect(text).not.toContain(teacherUser.email);
  });

  it('gives another account an exact copy', async () => {
    const query = `courseIds=${courseId}&labIds=${labId}`;
    const original = await download(teacher, query);
    expect(original.headers['content-disposition']).toMatch(
      /^attachment; filename="StepLadder export \d{4}-\d\d-\d\d\.stepladder"$/,
    );

    const { user, agent } = await newTeacher('transfer.copy');
    const result = await upload(agent, original.body);
    expect(result.warnings).toEqual([]);
    expect(result.courses).toEqual([
      expect.objectContaining({
        title: 'Intro to Python',
        assignmentCount: 1,
        stepCount: 2,
      }),
    ]);
    expect(result.configs).toEqual([
      expect.objectContaining({ name: 'Python checks', reused: false }),
    ]);

    // Exporting the copy gives the same manifest and the same files
    const copy = await download(
      agent,
      `courseIds=${result.courses[0].id}&labIds=${result.labs[0].id}`,
    );
    const before = await unpack(original.body);
    const after = await unpack(copy.body);
    expect({ ...manifestOf(after), exportedAt: '' }).toEqual({
      ...manifestOf(before),
      exportedAt: '',
    });
    expect([...after.keys()]).toEqual([...before.keys()]);
    for (const [name, content] of before) {
      if (name !== 'manifest.json') expect(after.get(name)).toEqual(content);
    }
    // Two attachments, the step's and the lab's graders, and one zip sample
    expect(before.size).toBe(1 + 5);

    // It's the new teacher's, it can grade, and its images are being built
    const em = t.orm.em.fork();
    const step = await em.findOneOrFail(
      Step,
      { title: 'Write a loop', assignment: { course: result.courses[0].id } },
      { populate: ['graderConfig', 'assignment.course'] },
    );
    expect(step.assignment.course.teacher.id).toBe(user.id);
    expect(step.assignment.open_date).toEqual(
      new Date('2027-01-08T12:00:00.000Z'),
    );
    expect(step.assignment.beforeOpen).toBe('HIDE_STEPS');
    expect(step.assignment.isClosed).toBe(true);
    expect(step.assignment.allowLateSubmissions).toBe(true);
    expect(step.graderConfig?.owner?.id).toBe(user.id);
    expect(step.gradePolicy).toBe('LATEST');
    expect(step.resubmitCooldownMinutes).toBe(45);
    expect(step.gradingDelayMinutes).toBe(15);
    expect(step.gradingFileName).toMatch(
      new RegExp(`^${step.id}_\\d+-[0-9a-f]{8}\\.zip$`),
    );
    expect(
      await em.count(GraderImageBuild, { zipSha256: step.gradingFileSha256 }),
    ).toBe(1);
    await agent.get(`/api/assignments/${step.assignment.id}`).expect(200);
    await agent.get(`/api/labs/${result.labs[0].id}/grader`).expect(200);

    // The original is untouched
    const again = await download(teacher, query);
    expect(manifestOf(await unpack(again.body)).courses).toEqual(
      manifestOf(before).courses,
    );
  });

  it('reuses an identical config, and says when there are now two of a course', async () => {
    const { body } = await download(teacher, `courseIds=${courseId}`);
    const { user, agent } = await newTeacher('transfer.twice');
    await upload(agent, body);
    const second = await upload(agent, body);
    expect(second.configs).toEqual([
      expect.objectContaining({ name: 'Python checks', reused: true }),
    ]);
    expect(second.warnings).toEqual([
      expect.stringContaining(
        'A course named "Intro to Python" already exists.',
      ),
    ]);
    const em = t.orm.em.fork();
    expect(await em.count(GraderConfig, { owner: user.id })).toBe(1);
    expect(await em.count(Course, { teacher: user.id })).toBe(2);
  });

  it('exports a config by itself, and keeps an archived course archived', async () => {
    const { agent } = await newTeacher('transfer.archived');
    const course = await post(agent, '/api/courses', { title: 'Old' });
    const lab = await post(agent, '/api/labs', { name: 'L' });
    const config = await post<{ configId: number }>(
      agent,
      `/api/labs/${lab.id}/save-config`,
      { mode: 'new', name: 'Alone' },
    );
    await agent
      .post(`/api/courses/${course.id}/archive`)
      .set('X-CSRF-Token', await csrf(agent))
      .expect(200);
    const { body, headers } = await download(
      agent,
      `courseIds=${course.id}&configIds=${config.configId}`,
    );
    expect(headers['content-disposition']).toContain('filename="Old ');
    const target = await newTeacher('transfer.archived.target');
    const result = await upload(target.agent, body);
    expect(result.configs.map((c) => c.name)).toEqual(['Alone']);
    const options = (
      await target.agent.get('/api/transfer/options').expect(200)
    ).body as TransferOptionsDto;
    expect(options.courses).toEqual([
      expect.objectContaining({ title: 'Old', archived: true }),
    ]);
  });

  it('fits what it imports to this server, and says what changed', async () => {
    const entries = await unpack(
      (await download(teacher, `courseIds=${courseId}&labIds=${labId}`)).body,
    );
    const manifest = manifestOf(entries);
    manifest.configs[0].allowDocker = true;
    manifest.configs[0].dockerImages = 'postgres:17';
    manifest.labs[0].settings.image = 'cobol:1';
    // The first step moves to the app default, which was different where it came from
    manifest.courses[0].assignments[0].steps[0].config = null;
    manifest.appDefault = {
      ...manifest.labs[0].settings,
      command: 'bash teachers/other.sh',
    };
    entries.set('manifest.json', Buffer.from(JSON.stringify(manifest)));

    const setLimits = async (limits: object) =>
      admin
        .patch('/api/grader-configs/limits')
        .set('X-CSRF-Token', await csrf(admin))
        .send(limits)
        .expect(200);
    const { agent } = await newTeacher('transfer.fit');
    await setLimits({ maxGraderTimeoutSeconds: 100, maxUploadMb: 60 });
    let result: TransferImportResultDto;
    try {
      result = await upload(agent, await repack(entries));
    } finally {
      await setLimits({ maxGraderTimeoutSeconds: 600, maxUploadMb: 500 });
    }
    const warnings = result.warnings.join('\n');
    expect(warnings).toContain('Grader config "Python checks": Time limit');
    expect(warnings).toContain('"Allow Docker" was disabled');
    expect(warnings).toContain('Image "cobol:1" is not available');
    expect(warnings).toContain('Upload limit lowered from 80 MB to 60 MB');
    expect(warnings).toMatch(/1 autograded step uses the app default.*command/);
    const lab = await t.orm.em
      .fork()
      .findOneOrFail(Lab, { id: result.labs[0].id });
    expect(lab.settings.timeoutSeconds).toBe(100);
  });

  it('exports a step whose grading file is missing, as a draft', async () => {
    const { agent } = await newTeacher('transfer.missing');
    const { body } = await download(teacher, `courseIds=${courseId}`);
    const [course] = (await upload(agent, body)).courses;
    const step = await t.orm.em.fork().findOneOrFail(Step, {
      title: 'Write a loop',
      assignment: { course: course.id },
    });
    await fs.rm(path.join(getGradingFilesDir(), step.gradingFileName ?? ''));

    const query = `courseIds=${course.id}`;
    const summary = (
      await agent.get(`/api/transfer/export/summary?${query}`).expect(200)
    ).body as TransferExportSummaryDto;
    expect(summary.warnings).toEqual([
      expect.stringContaining(
        'Intro to Python / Loops / Write a loop: Grading file is missing',
      ),
    ]);
    const target = await newTeacher('transfer.missing.target');
    const result = await upload(
      target.agent,
      (await download(agent, query)).body,
    );
    expect(result.warnings).toEqual([
      expect.stringContaining('Imported as a draft'),
    ]);
    const imported = await t.orm.em.fork().findOneOrFail(Step, {
      title: 'Write a loop',
      assignment: { course: result.courses[0].id },
    });
    expect(imported.isDraft).toBe(true);
  });

  it('leaves nothing behind when any part fails', async () => {
    const { user, agent } = await newTeacher('transfer.rollback');
    const { body } = await download(
      teacher,
      `courseIds=${courseId}&labIds=${labId}`,
    );
    const files = await storedFiles();
    const nothingCreated = async () => {
      const em = t.orm.em.fork();
      expect(await em.count(Course, { teacher: user.id })).toBe(0);
      expect(await em.count(Lab, { owner: user.id })).toBe(0);
      expect(await em.count(GraderConfig, { owner: user.id })).toBe(0);
      expect(await storedFiles()).toEqual(files);
    };

    // Fails on the last lab, after the course and its files are already in place
    const entries = await unpack(body);
    const manifest = manifestOf(entries);
    manifest.labs[0].settings.studentDir = '../outside';
    entries.set('manifest.json', Buffer.from(JSON.stringify(manifest)));
    const refused = await upload(agent, await repack(entries), 400);
    expect(JSON.stringify(refused.message)).toContain('Lab \\"Loop grader\\"');
    await nothingCreated();

    await upload(agent, body.subarray(0, body.length - 100), 400);
    await upload(agent, await fs.readFile(GRADER_ZIP), 400);
    await nothingCreated();
  });

  it('keeps an untitled step untitled', async () => {
    const entries = await unpack(
      (await download(teacher, `courseIds=${courseId}`)).body,
    );
    const manifest = manifestOf(entries);
    manifest.courses[0].assignments[0].steps[1].title = null;
    entries.set('manifest.json', Buffer.from(JSON.stringify(manifest)));
    const { agent } = await newTeacher('transfer.untitled');
    const result = await upload(agent, await repack(entries));
    const again = await download(agent, `courseIds=${result.courses[0].id}`);
    const [assignment] = manifestOf(await unpack(again.body)).courses[0]
      .assignments;
    expect(assignment.steps.map((s) => s.title)).toEqual([
      'Write a loop',
      null,
    ]);
  });

  it('cleans HTML that was changed inside the file', async () => {
    const entries = await unpack(
      (await download(teacher, `courseIds=${courseId}`)).body,
    );
    const manifest = manifestOf(entries);
    manifest.courses[0].assignments[0].steps[1].content =
      '<p onclick="steal()">Hi</p><script>steal()</script>';
    entries.set('manifest.json', Buffer.from(JSON.stringify(manifest)));
    const { agent } = await newTeacher('transfer.html');
    const result = await upload(agent, await repack(entries));
    const step = await t.orm.em.fork().findOneOrFail(Step, {
      title: 'Explain it',
      assignment: { course: result.courses[0].id },
    });
    expect(step.step_html).toBe('<p>Hi</p>');
  });
});
