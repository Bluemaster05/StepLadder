import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, csrf, loginAs } from './helpers/auth';
import {
  enroll,
  seedAssignment,
  seedCourse,
  seedLookupTypes,
  seedStep,
  seedUser,
  type LookupTypes,
} from './helpers/factories';
import { Role } from '../src/users/enums/role.enum';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { ContentFormatEnum } from '../src/common/content/contentFormat';
import { Assignment } from '../src/assignments/entities/assignment.entity';
import { Course } from '../src/courses/entities/course.entity';

const DOC = JSON.stringify({
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Read this' }] },
  ],
});

interface AttachmentBody {
  id: number;
  stepId: number | null;
  kind: string;
  fileName: string;
  url: string | null;
}

describe('Assignment instructions, grading notes and step attachments (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let types: LookupTypes;
  let course: Course;

  let teacher: Agent;
  let ta: Agent;
  let student: Agent;

  let assignment: Assignment;
  let publishedStepId: number;
  let draftStepId: number;

  // Each agent's CSRF token, fetched once after login. Requests are built synchronously:
  // a supertest request is thenable, so awaiting one would send it before `.expect()`
  const tokens = new Map<Agent, string>();
  const send = (
    agent: Agent,
    method: 'post' | 'patch' | 'delete',
    url: string,
  ) => agent[method](url).set('X-CSRF-Token', tokens.get(agent) ?? '');

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    const em = ctx.orm.em.fork();
    types = await seedLookupTypes(em);

    const teacherUser = await seedUser(em, Role.TEACHER);
    const taUser = await seedUser(em, Role.STUDENT, 'ta');
    const studentUser = await seedUser(em, Role.STUDENT);
    course = await seedCourse(em, teacherUser);
    await enroll(em, course, taUser, CourseMembershipRole.TEACHING_ASSISTANT);
    await enroll(em, course, studentUser);

    assignment = await seedAssignment(em, course);
    const stepTypes = {
      gradingType: types.grading[GradingTypeEnum.CHECKOFF],
      submissionType: types.submission[SubmissionTypeEnum.RichText],
    };
    publishedStepId = (
      await seedStep(em, assignment, stepTypes, {
        order: 1,
        gradingNotes: 'Check the edge cases',
        gradingNotesFormat: ContentFormatEnum.PLAIN_TEXT,
      })
    ).id;
    draftStepId = (
      await seedStep(em, assignment, stepTypes, { order: 2, isDraft: true })
    ).id;

    teacher = await loginAs(app, teacherUser.email);
    ta = await loginAs(app, taUser.email);
    student = await loginAs(app, studentUser.email);
    for (const agent of [teacher, ta, student]) {
      tokens.set(agent, await csrf(agent));
    }
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe('assignment instructions', () => {
    it('saves rich text on create and shows it to students', async () => {
      const res = await send(teacher, 'post', '/api/assignments')
        .send({
          title: 'With overview',
          course_id: course.id,
          visableToStudents: true,
          instructions: DOC,
        })
        .expect(201);
      expect(res.body).toMatchObject({
        instructions: DOC,
        instructionsFormat: ContentFormatEnum.RICH_TEXT,
      });

      const seen = await student
        .get(`/api/assignments/${res.body.id}`)
        .expect(200);
      expect(seen.body.instructions).toBe(DOC);
    });

    it('sanitizes HTML instructions', async () => {
      const res = await send(
        teacher,
        'patch',
        `/api/assignments/${assignment.id}`,
      )
        .send({
          instructions_format: ContentFormatEnum.HTML,
          instructions: '<h2>Overview</h2><script>alert(1)</script>',
        })
        .expect(200);
      expect(res.body.instructionsFormat).toBe(ContentFormatEnum.HTML);
      expect(res.body.instructions).toContain('<h2>Overview</h2>');
      expect(res.body.instructions).not.toContain('script');
    });

    it('keeps plain text as written and clears it with an empty string', async () => {
      const plain = await send(
        teacher,
        'patch',
        `/api/assignments/${assignment.id}`,
      )
        .send({
          instructions_format: ContentFormatEnum.PLAIN_TEXT,
          instructions: 'Use List<Integer> & arrays',
        })
        .expect(200);
      expect(plain.body.instructions).toBe('Use List<Integer> & arrays');

      const cleared = await send(
        teacher,
        'patch',
        `/api/assignments/${assignment.id}`,
      )
        .send({ instructions: '' })
        .expect(200);
      expect(cleared.body.instructions).toBeNull();
    });

    it('rejects rich text that is not a TipTap doc and unknown formats', async () => {
      await send(teacher, 'patch', `/api/assignments/${assignment.id}`)
        .send({
          instructions_format: ContentFormatEnum.RICH_TEXT,
          instructions: 'not json',
        })
        .expect(400);
      await send(teacher, 'patch', `/api/assignments/${assignment.id}`)
        .send({ instructions_format: 'MARKDOWN' })
        .expect(400);
    });
  });

  describe('step grading notes', () => {
    it('are sent to the teacher and TAs', async () => {
      for (const agent of [teacher, ta]) {
        const list = await agent
          .get(`/api/steps?assignmentId=${assignment.id}`)
          .expect(200);
        const step = (
          list.body as {
            id: number;
            gradingNotes?: string;
            gradingNotesFormat?: string;
          }[]
        ).find((s) => s.id === publishedStepId);
        expect(step).toMatchObject({
          gradingNotes: 'Check the edge cases',
          gradingNotesFormat: ContentFormatEnum.PLAIN_TEXT,
        });

        const one = await agent
          .get(`/api/steps/${publishedStepId}`)
          .expect(200);
        expect(one.body.gradingNotes).toBe('Check the edge cases');
        // The step's relations still come through
        expect(one.body.gradingType).toMatchObject({ type: 'CHECKOFF' });
      }
    });

    it('are never sent to students', async () => {
      const list = await student
        .get(`/api/steps?assignmentId=${assignment.id}`)
        .expect(200);
      expect(list.body).toHaveLength(1);
      expect(list.body[0]).not.toHaveProperty('gradingNotes');
      expect(list.body[0]).not.toHaveProperty('gradingNotesFormat');

      const one = await student
        .get(`/api/steps/${publishedStepId}`)
        .expect(200);
      expect(one.body).not.toHaveProperty('gradingNotes');
    });

    it('are saved on create and update, HTML sanitized', async () => {
      const created = await send(teacher, 'post', '/api/steps')
        .field('assignment_id', String(assignment.id))
        .field('is_draft', 'true')
        .field('grading_notes_format', ContentFormatEnum.RICH_TEXT)
        .field('grading_notes', DOC)
        .expect(201);
      expect(created.body).toMatchObject({
        isDraft: true,
        gradingNotes: DOC,
        gradingNotesFormat: ContentFormatEnum.RICH_TEXT,
      });

      const updated = await send(
        teacher,
        'patch',
        `/api/steps/${created.body.id}`,
      )
        .field('grading_notes_format', ContentFormatEnum.HTML)
        .field(
          'grading_notes',
          '<p>Look at <b>naming</b></p><img src=x onerror=alert(1)>',
        )
        .expect(200);
      expect(updated.body.gradingNotesFormat).toBe(ContentFormatEnum.HTML);
      expect(updated.body.gradingNotes).toContain('<b>naming</b>');
      expect(updated.body.gradingNotes).not.toContain('onerror');

      // Other edits leave the notes alone
      const renamed = await send(
        teacher,
        'patch',
        `/api/steps/${created.body.id}`,
      )
        .field('title', 'Renamed')
        .expect(200);
      expect(renamed.body.gradingNotes).toBe(updated.body.gradingNotes);
    });

    it('reject rich text that is not a TipTap doc', async () => {
      await send(teacher, 'patch', `/api/steps/${publishedStepId}`)
        .field('grading_notes_format', ContentFormatEnum.RICH_TEXT)
        .field('grading_notes', 'just words')
        .expect(400);
    });
  });

  describe('links and step attachments', () => {
    const attachmentsUrl = () =>
      `/api/assignments/${assignment.id}/attachments`;

    it('attaches a link to the assignment', async () => {
      const res = await send(teacher, 'post', `${attachmentsUrl()}/links`)
        .send({ url: 'https://example.com/spec', title: 'The spec' })
        .expect(201);
      expect(res.body).toMatchObject({
        kind: 'LINK',
        stepId: null,
        fileName: 'The spec',
        url: 'https://example.com/spec',
        mimeType: null,
        sizeBytes: null,
        isInline: false,
      });
    });

    it('titles a link with its address when no title is given', async () => {
      const res = await send(teacher, 'post', `${attachmentsUrl()}/links`)
        .send({ url: 'https://example.com/docs' })
        .expect(201);
      expect(res.body.fileName).toBe('example.com/docs');
    });

    it('only accepts http and https links', async () => {
      for (const url of [
        'javascript:alert(1)',
        'ftp://example.com/file',
        'example.com',
        'not a url',
      ]) {
        await send(teacher, 'post', `${attachmentsUrl()}/links`)
          .send({ url })
          .expect(400);
      }
    });

    it('has no file to download for a link', async () => {
      const res = await send(teacher, 'post', `${attachmentsUrl()}/links`)
        .send({ url: 'https://example.com/no-file' })
        .expect(201);
      await teacher.get(`${attachmentsUrl()}/${res.body.id}/file`).expect(404);
    });

    it.each(['Résumé – notes.pdf', '課題 1 ✓.txt'])(
      'keeps the name a file was uploaded with (%s)',
      async (name) => {
        const added = await send(teacher, 'post', attachmentsUrl())
          .attach('file', Buffer.from('hello'), name)
          .expect(201);
        expect(added.body.fileName).toBe(name);
        const file = await teacher
          .get(`${attachmentsUrl()}/${added.body.id}/file`)
          .expect(200);
        expect(file.headers['content-disposition']).toContain(
          `filename*=UTF-8''${encodeURIComponent(name)}`,
        );
      },
    );

    it("hides a draft step's attachments from students only", async () => {
      const onPublished = await send(
        teacher,
        'post',
        `${attachmentsUrl()}?stepId=${publishedStepId}`,
      )
        .attach('file', Buffer.from('hello'), 'notes.txt')
        .expect(201);
      expect(onPublished.body).toMatchObject({
        stepId: publishedStepId,
        kind: 'FILE',
      });
      const onDraft = await send(
        teacher,
        'post',
        `${attachmentsUrl()}/links?stepId=${draftStepId}`,
      )
        .send({ url: 'https://example.com/draft' })
        .expect(201);
      expect(onDraft.body.stepId).toBe(draftStepId);

      const stepIdsSeenBy = async (agent: Agent) =>
        (
          (await agent.get(attachmentsUrl()).expect(200))
            .body as AttachmentBody[]
        ).map((a) => a.stepId);

      expect(await stepIdsSeenBy(teacher)).toContain(draftStepId);
      expect(await stepIdsSeenBy(ta)).toContain(draftStepId);
      const studentSees = await stepIdsSeenBy(student);
      expect(studentSees).toContain(publishedStepId);
      expect(studentSees).not.toContain(draftStepId);

      const file = await student
        .get(`${attachmentsUrl()}/${onPublished.body.id}/file`)
        .expect(200);
      expect(file.text ?? file.body.toString()).toBe('hello');
      await student
        .get(`${attachmentsUrl()}/${onDraft.body.id}/file`)
        .expect(404);
    });

    it("won't attach to a step of another assignment", async () => {
      const em = ctx.orm.em.fork();
      const other = await seedAssignment(em, course, { title: 'Other' });
      const otherStep = await seedStep(em, other, {
        gradingType: types.grading[GradingTypeEnum.CHECKOFF],
        submissionType: types.submission[SubmissionTypeEnum.RichText],
      });
      await send(
        teacher,
        'post',
        `${attachmentsUrl()}/links?stepId=${otherStep.id}`,
      )
        .send({ url: 'https://example.com' })
        .expect(404);
    });

    it('only lets the teacher add links', async () => {
      for (const agent of [ta, student]) {
        await send(agent, 'post', `${attachmentsUrl()}/links`)
          .send({ url: 'https://example.com' })
          .expect(403);
      }
    });

    it("removes a step's attachments with the step", async () => {
      const em = ctx.orm.em.fork();
      const step = await seedStep(
        em,
        assignment,
        {
          gradingType: types.grading[GradingTypeEnum.CHECKOFF],
          submissionType: types.submission[SubmissionTypeEnum.RichText],
        },
        { order: 9 },
      );
      const added = await send(
        teacher,
        'post',
        `${attachmentsUrl()}?stepId=${step.id}`,
      )
        .attach('file', Buffer.from('bye'), 'gone.txt')
        .expect(201);

      await send(teacher, 'delete', `/api/steps/${step.id}`).expect(200);
      const left = (await teacher.get(attachmentsUrl()).expect(200))
        .body as AttachmentBody[];
      expect(left.map((a) => a.id)).not.toContain(added.body.id);
    });
  });
});
