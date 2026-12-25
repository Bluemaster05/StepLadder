import { INestApplication } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { unzipSync, strFromU8 } from 'fflate';
import { promises as fs } from 'fs';
import path from 'path';
import { App } from 'supertest/types';
import { vi } from 'vitest';
import { createTestApp, type TestApp } from './helpers/app';
import { csrf, guest, loginAs, type Agent } from './helpers/auth';
import {
  enroll,
  seedAssignment,
  seedCourse,
  seedLookupTypes,
  seedSolution,
  seedStep,
  seedSubmission,
  seedUser,
} from './helpers/factories';
import {
  getGradingFilesDir,
  getSubmissionsDir,
  getUploadTempDir,
} from '../src/common/functions/storagePaths';
import { Course } from '../src/courses/entities/course.entity';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import { GradingRun } from '../src/grading-runs/entities/grading-run.entity';
import { GradingRunTriggerEnum } from '../src/grading-runs/enums/gradingRunTrigger.enum';
import { createQueuedRun } from '../src/grading-runs/createQueuedRun';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { Step } from '../src/steps/entities/step.entity';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { Submission } from '../src/submissions/entities/submission.entity';
import { buildZip } from '../src/test-utils/zipFixtures';
import { Role } from '../src/users/enums/role.enum';

const UNLIKELY_ID = 99999999;

describe('Files inside zips (e2e)', () => {
  let testApp: TestApp;
  let app: INestApplication<App>;
  let teacher: Agent;
  let otherTeacher: Agent;
  let ta: Agent;
  let student: Agent;
  let classmate: Agent;
  let admin: Agent;
  let courseId: number;
  let stepId: number;
  let draftStepId: number;
  let noGraderStepId: number;
  let submissionId: number;
  let textSubmissionId: number;
  let missingSubmissionId: number;
  let hiddenSubmissionId: number;

  const em = () => testApp.orm.em.fork() as EntityManager;
  const written: string[] = [];

  const store = async (dir: string, name: string, zip: Buffer) => {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, name), zip);
    written.push(path.join(dir, name));
  };

  beforeAll(async () => {
    testApp = await createTestApp();
    app = testApp.app;
    const db = em();
    const types = await seedLookupTypes(db);
    const teacherUser = await seedUser(db, Role.TEACHER);
    const otherTeacherUser = await seedUser(db, Role.TEACHER);
    const taUser = await seedUser(db, Role.STUDENT);
    const studentUser = await seedUser(db, Role.STUDENT);
    const classmateUser = await seedUser(db, Role.STUDENT);
    const adminUser = await seedUser(db, Role.PLATFORM_ADMIN);
    const course = await seedCourse(db, teacherUser);
    courseId = course.id;
    await enroll(db, course, taUser, CourseMembershipRole.TEACHING_ASSISTANT);
    await enroll(db, course, studentUser);
    await enroll(db, course, classmateUser);
    const assignment = await seedAssignment(db, course);
    const hidden = await seedAssignment(db, course, {
      visableToStudents: false,
    });

    const code = {
      gradingType: types.grading[GradingTypeEnum.AUTOGRADE],
      submissionType: types.submission[SubmissionTypeEnum.FileUpload],
    };
    const step = await seedStep(db, assignment, code);
    stepId = step.id;
    step.gradingFileName = `${step.id}_1.zip`;
    draftStepId = (
      await seedStep(db, assignment, code, {
        order: 2,
        isDraft: true,
        gradingFileName: `draft-${step.id}.zip`,
      })
    ).id;
    const textStep = await seedStep(
      db,
      assignment,
      {
        gradingType: types.grading[GradingTypeEnum.CHECKOFF],
        submissionType: types.submission[SubmissionTypeEnum.PlainText],
      },
      { order: 3 },
    );
    noGraderStepId = textStep.id;
    const hiddenStep = await seedStep(db, hidden, code);

    const solution = await seedSolution(db, studentUser, step);
    const zipName = `${step.id}_${studentUser.id}_1.zip`;
    submissionId = (await seedSubmission(db, solution, { content: zipName }))
      .id;
    missingSubmissionId = (
      await seedSubmission(db, solution, { content: '1_1_404.zip' })
    ).id;
    textSubmissionId = (
      await seedSubmission(db, await seedSolution(db, studentUser, textStep), {
        // Text that looks like a stored file must not be opened as one
        content: zipName,
      })
    ).id;
    hiddenSubmissionId = (
      await seedSubmission(
        db,
        await seedSolution(db, studentUser, hiddenStep),
        { content: zipName },
      )
    ).id;
    await db.flush();

    await store(
      getSubmissionsDir(),
      zipName,
      buildZip([
        { name: 'src/' },
        { name: 'src/index.js', data: '<script>alert(1)</script>' },
      ]),
    );
    teacher = await loginAs(app, teacherUser.email);
    otherTeacher = await loginAs(app, otherTeacherUser.email);
    ta = await loginAs(app, taUser.email);
    student = await loginAs(app, studentUser.email);
    classmate = await loginAs(app, classmateUser.email);
    admin = await loginAs(app, adminUser.email);
  });

  afterAll(async () => {
    await Promise.all(written.map((file) => fs.rm(file, { force: true })));
    await testApp.close();
  });

  describe('a submitted zip', () => {
    const tree = (agent: Agent, id = submissionId) =>
      agent.get(`/api/submissions/${id}/zip`);
    const file = (agent: Agent, wanted: string, id = submissionId) =>
      agent.get(`/api/submissions/${id}/zip/file`).query({ path: wanted });

    it('can be browsed by its student and the course staff', async () => {
      for (const agent of [student, teacher, ta, admin]) {
        const list = await tree(agent).expect(200);
        expect(list.body).toEqual({
          entries: [
            { path: 'src', type: 'dir', size: 0 },
            { path: 'src/index.js', type: 'file', size: 25 },
          ],
          incomplete: false,
        });
        const res = await file(agent, 'src/index.js').expect(200);
        // Never sent as anything a browser would run
        expect(res.headers['content-type']).toMatch(/^application\/json/);
        expect(res.body.content).toBe('<script>alert(1)</script>');
      }
    });

    it('is hidden from everyone else', async () => {
      for (const agent of [classmate, otherTeacher]) {
        await tree(agent).expect(404);
        await file(agent, 'src/index.js').expect(404);
      }
      await tree(await guest(app)).expect(401);
      await file(await guest(app), 'src/index.js').expect(401);
    });

    it('is hidden from its student while the assignment is', async () => {
      await tree(student, hiddenSubmissionId).expect(404);
      await tree(teacher, hiddenSubmissionId).expect(200);
    });

    it('never reaches files outside the zip', async () => {
      for (const wanted of [
        '../../../package.json',
        '/etc/passwd',
        'C:\\Windows\\win.ini',
        'src',
      ]) {
        await file(teacher, wanted).expect(404);
      }
    });

    it('checks the path it is given', async () => {
      const url = `/api/submissions/${submissionId}/zip/file`;
      await teacher.get(url).expect(400);
      await teacher.get(`${url}?path=a&path=b`).expect(400);
      await teacher.get(`${url}?path[x]=a`).expect(400);
      await file(teacher, 'a'.repeat(1025)).expect(400);
    });

    it('refuses submissions with no stored zip', async () => {
      await tree(teacher, textSubmissionId).expect(404);
      await tree(teacher, missingSubmissionId).expect(404);
      await tree(teacher, UNLIKELY_ID).expect(404);
    });
  });

  describe("a step's grader", () => {
    const currentName = async () => {
      const step = await em().findOneOrFail(Step, { id: stepId });
      return step.gradingFileName ?? '';
    };
    const files = (agent: Agent, id = stepId) =>
      agent.get(`/api/steps/${id}/grader/files`);
    const file = (agent: Agent, wanted: string) =>
      agent.get(`/api/steps/${stepId}/grader/file`).query({ path: wanted });
    const save = async (
      agent: Agent,
      fields: { path: string; version: string },
      content: string | Buffer = 'changed',
    ) =>
      agent
        .put(`/api/steps/${stepId}/grader/file`)
        .set('X-CSRF-Token', await csrf(agent))
        .field('path', fields.path)
        .field('version', fields.version)
        .attach('file', Buffer.from(content), 'content');

    // The upload is deleted just after the response is sent
    const expectNoTempFiles = () =>
      vi.waitFor(async () =>
        expect(await fs.readdir(getUploadTempDir())).toEqual([]),
      );

    beforeEach(async () => {
      const db = em();
      const name = `${stepId}_1.zip`;
      for (const stored of await fs
        .readdir(getGradingFilesDir())
        .catch(() => [])) {
        if (stored.startsWith(`${stepId}_`)) {
          await fs.rm(path.join(getGradingFilesDir(), stored));
        }
      }
      await store(
        getGradingFilesDir(),
        name,
        buildZip([
          { name: 'run.sh', data: 'npm test' },
          { name: 'tests/a.test.js', data: 'answers' },
        ]),
      );
      await db.nativeUpdate(Step, { id: stepId }, { gradingFileName: name });
    });

    afterAll(async () => {
      await fs.rm(path.join(getGradingFilesDir(), await currentName()), {
        force: true,
      });
    });

    it('can be browsed by the course staff', async () => {
      for (const agent of [teacher, ta]) {
        const list = await files(agent).expect(200);
        expect(list.body).toEqual({
          entries: [
            { path: 'run.sh', type: 'file', size: 8 },
            { path: 'tests/a.test.js', type: 'file', size: 7 },
          ],
          incomplete: false,
          version: `${stepId}_1.zip`,
        });
        const res = await file(agent, 'tests/a.test.js').expect(200);
        expect(res.body.content).toBe('answers');
      }
    });

    it('is never shown to students or other teachers', async () => {
      await files(student).expect(403);
      await file(student, 'tests/a.test.js').expect(403);
      await files(otherTeacher).expect(404);
      await file(otherTeacher, 'tests/a.test.js').expect(404);
      await files(await guest(app)).expect(401);
      await files(student, draftStepId).expect(404);
    });

    it('is a 404 for a step without one', async () => {
      await files(teacher, noGraderStepId).expect(404);
    });

    it("saves the teacher's change as a new upload", async () => {
      const version = await currentName();
      const res = await save(
        teacher,
        { path: 'run.sh', version },
        'npm run all',
      );
      expect(res.status).toBe(200);
      const saved = await currentName();
      expect(saved).not.toBe(version);
      expect(res.body.gradingFileName).toBe(saved);

      const zip = await fs.readFile(path.join(getGradingFilesDir(), saved));
      const unzipped = unzipSync(zip);
      expect(strFromU8(unzipped['run.sh'])).toBe('npm run all');
      expect(strFromU8(unzipped['tests/a.test.js'])).toBe('answers');
      await expect(
        fs.access(path.join(getGradingFilesDir(), version)),
      ).rejects.toThrow();
      // Neither the upload nor the rebuilt zip is left behind
      await expectNoTempFiles();
    });

    it('can only be changed by the course teacher', async () => {
      const version = await currentName();
      const change = { path: 'run.sh', version };
      expect((await save(ta, change)).status).toBe(403);
      expect((await save(student, change)).status).toBe(403);
      expect((await save(otherTeacher, change)).status).toBe(404);
      expect((await save(await guest(app), change)).status).toBe(401);
      expect(await currentName()).toBe(version);
    });

    it('can be read but not changed once the course is archived', async () => {
      const version = await currentName();
      const archive = (archivedAt: Date | null) =>
        em().nativeUpdate(Course, { id: courseId }, { archivedAt });
      await archive(new Date());
      try {
        await files(teacher).expect(200);
        const res = await save(teacher, { path: 'run.sh', version });
        expect(res.status).toBeGreaterThanOrEqual(400);
        expect(res.status).toBeLessThan(500);
        expect(res.body.message).toMatch(/archived/i);
        expect(await currentName()).toBe(version);
      } finally {
        await archive(null);
      }
    });

    it('needs a CSRF token', async () => {
      await teacher
        .put(`/api/steps/${stepId}/grader/file`)
        .field('path', 'run.sh')
        .field('version', await currentName())
        .attach('file', Buffer.from('x'), 'content')
        .expect(403);
    });

    it('refuses a change made to an older version', async () => {
      const version = await currentName();
      const change = { path: 'run.sh', version };
      expect((await save(teacher, change)).status).toBe(200);
      expect((await save(teacher, change)).status).toBe(409);
    });

    it('lets only one of two changes at once through', async () => {
      const version = await currentName();
      const results = await Promise.all([
        save(teacher, { path: 'run.sh', version }, 'one'),
        save(teacher, { path: 'run.sh', version }, 'two'),
      ]);
      const statuses = results.map((res) => res.status).sort();
      expect(statuses[0]).toBe(200);
      expect(statuses[1]).toBeGreaterThanOrEqual(404);
      expect(statuses[1]).toBeLessThan(500);
      await files(teacher).expect(200);
    });

    it('is not changed while submissions wait to be graded with it', async () => {
      const version = await currentName();
      const db = em();
      const submission = await db.findOneOrFail(
        Submission,
        { id: submissionId },
        { populate: ['solution.step'] },
      );
      const run = await createQueuedRun(
        db,
        submission,
        GradingRunTriggerEnum.SUBMISSION,
        { graderFileName: version },
      );
      await db.flush();
      const res = await save(teacher, { path: 'run.sh', version });
      expect(res.status).toBe(409);
      expect(await currentName()).toBe(version);
      await db.nativeDelete(GradingRun, { id: run.id });
    });

    it('only changes files that are in it', async () => {
      const version = await currentName();
      for (const wanted of ['new.sh', '../../evil.sh', 'tests']) {
        const res = await save(teacher, { path: wanted, version });
        expect(res.status).toBe(404);
      }
      await expectNoTempFiles();
    });

    it('refuses contents over 1 MB', async () => {
      const version = await currentName();
      const res = await save(
        teacher,
        { path: 'run.sh', version },
        Buffer.alloc(1024 * 1024 + 1, 'a'),
      );
      expect(res.status).toBe(413);
    });
  });
});
