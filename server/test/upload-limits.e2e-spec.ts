import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { promises as fs } from 'fs';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, csrf, loginAs } from './helpers/auth';
import {
  enroll,
  LookupTypes,
  seedAssignment,
  seedCourse,
  seedLookupTypes,
  seedUser,
} from './helpers/factories';
import { Role } from '../src/users/enums/role.enum';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { getUploadTempDir } from '../src/common/functions/storagePaths';

const MB = 1024 * 1024;

// Size is all that matters before the file is kept, so the bytes don't need to be a real zip
const zipOfSize = (bytes: number) => Buffer.alloc(bytes, 1);

describe('Upload size limits (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let types: LookupTypes;

  let admin: Agent;
  let teacher: Agent;
  let student: Agent;
  let assignmentId: number;
  let stepId: number;

  const setPlatformMax = async (maxUploadMb: number) =>
    admin
      .patch('/api/grader-configs/limits')
      .set('X-CSRF-Token', await csrf(admin))
      .send({ maxUploadMb })
      .expect(200);

  const updateStep = async (id: number, body: object, status: number) =>
    teacher
      .patch(`/api/steps/${id}`)
      .set('X-CSRF-Token', await csrf(teacher))
      .send(body)
      .expect(status);

  const submitFile = async (bytes: number, status: number) =>
    student
      .post('/api/submissions')
      .set('X-CSRF-Token', await csrf(student))
      .field('step_id', stepId)
      .attach('file', zipOfSize(bytes), 'work.zip')
      .expect(status);

  const tempFiles = async () =>
    (await fs.readdir(getUploadTempDir()).catch(() => [])).filter((f) =>
      f.endsWith('.upload'),
    );

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    const em = ctx.orm.em.fork();
    types = await seedLookupTypes(em);

    const adminUser = await seedUser(em, Role.PLATFORM_ADMIN);
    const teacherUser = await seedUser(em, Role.TEACHER);
    const studentUser = await seedUser(em, Role.STUDENT);
    const course = await seedCourse(em, teacherUser);
    await enroll(em, course, studentUser);
    assignmentId = (await seedAssignment(em, course)).id;

    admin = await loginAs(app, adminUser.email);
    teacher = await loginAs(app, teacherUser.email);
    student = await loginAs(app, studentUser.email);
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe('platform maximum', () => {
    it('defaults to 500 MB and is shown to teachers', async () => {
      const res = await teacher.get('/api/grader-configs/limits').expect(200);
      expect(res.body.maxUploadMb).toBe(500);
    });

    it('can only be changed by platform admins', async () => {
      await teacher
        .patch('/api/grader-configs/limits')
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ maxUploadMb: 10 })
        .expect(403);

      await admin
        .patch('/api/grader-configs/limits')
        .set('X-CSRF-Token', await csrf(admin))
        .send({ maxUploadMb: 0 })
        .expect(400);

      const res = await setPlatformMax(400);
      expect(res.body.maxUploadMb).toBe(400);
      await setPlatformMax(500);
    });
  });

  describe("a step's limit", () => {
    it('defaults to 50 MB', async () => {
      const res = await teacher
        .post('/api/steps')
        .set('X-CSRF-Token', await csrf(teacher))
        .send({
          title: 'Upload your project',
          points: 10,
          assignment_id: assignmentId,
          grading_type_id: types.grading[GradingTypeEnum.CHECKOFF].id,
          submission_type_id:
            types.submission[SubmissionTypeEnum.FileUpload].id,
        })
        .expect(201);

      expect(res.body.maxUploadMb).toBe(50);
      stepId = res.body.id;
    });

    it('can be set when the step is created', async () => {
      const res = await teacher
        .post('/api/steps')
        .set('X-CSRF-Token', await csrf(teacher))
        .send({
          title: 'Big uploads',
          points: 10,
          assignment_id: assignmentId,
          grading_type_id: types.grading[GradingTypeEnum.CHECKOFF].id,
          submission_type_id:
            types.submission[SubmissionTypeEnum.FileUpload].id,
          max_upload_mb: 200,
        })
        .expect(201);
      expect(res.body.maxUploadMb).toBe(200);
    });

    it('can be raised up to the platform maximum, and lowered', async () => {
      const raised = await updateStep(stepId, { max_upload_mb: 500 }, 200);
      expect(raised.body.maxUploadMb).toBe(500);

      const lowered = await updateStep(stepId, { max_upload_mb: 5 }, 200);
      expect(lowered.body.maxUploadMb).toBe(5);
    });

    it('cannot go over the platform maximum', async () => {
      const res = await updateStep(stepId, { max_upload_mb: 501 }, 400);
      expect(res.body.message).toBe(
        'Upload limit can be at most 500 MB (the platform maximum)',
      );
    });

    it('must be a positive whole number', async () => {
      await updateStep(stepId, { max_upload_mb: 0 }, 400);
      await updateStep(stepId, { max_upload_mb: 1.5 }, 400);
    });
  });

  describe('student uploads', () => {
    beforeAll(async () => {
      await updateStep(stepId, { max_upload_mb: 1 }, 200);
    });

    it("rejects a file over the step's limit", async () => {
      const res = await submitFile(1.5 * MB, 413);
      expect(res.body.message).toBe(
        'This step accepts uploads of at most 1 MB',
      );
    });

    it('cuts the upload off at the platform maximum, even if the step allows more', async () => {
      await updateStep(stepId, { max_upload_mb: 2 }, 200);
      await setPlatformMax(1);

      const res = await submitFile(1.5 * MB, 413);
      expect(res.body.message).toBe('Uploads can be at most 1 MB');

      await setPlatformMax(500);
      await updateStep(stepId, { max_upload_mb: 1 }, 200);
    });

    it('also cuts off teacher grader uploads at the platform maximum', async () => {
      await setPlatformMax(1);
      const res = await teacher
        .patch(`/api/steps/${stepId}`)
        .set('X-CSRF-Token', await csrf(teacher))
        .attach('file', zipOfSize(1.5 * MB), 'grader.zip')
        .expect(413);
      expect(res.body.message).toBe('Uploads can be at most 1 MB');
      await setPlatformMax(500);
    });

    it('keeps a file within the limit', async () => {
      const res = await submitFile(0.5 * MB, 201);
      expect(res.body.content).toMatch(/\.zip$/);
    });

    it('rejects a second file field', async () => {
      await student
        .post('/api/submissions')
        .set('X-CSRF-Token', await csrf(student))
        .field('step_id', stepId)
        .attach('other', zipOfSize(10), 'other.zip')
        .expect(400);
    });

    it('leaves nothing behind in the temp folder', async () => {
      // Temp files are removed as each request finishes; give that a moment
      for (let i = 0; i < 20 && (await tempFiles()).length > 0; i++) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      expect(await tempFiles()).toEqual([]);
    });
  });
});
