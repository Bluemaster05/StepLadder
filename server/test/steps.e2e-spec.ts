import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import cookieParser from 'cookie-parser';
import { MikroORM } from '@mikro-orm/core';
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';
import { Course } from '../src/courses/entities/course.entity';
import { Assignment } from '../src/assignments/entities/assignment.entity';
import { Step } from '../src/steps/entities/step.entity';
import argon2 from 'argon2';
import { Semester } from '../src/courses/enums/semester.enum';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import { GradingType } from '../src/grading-type/entities/grading-type.entity';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { SubmissionType } from '../src/submission-type/entities/submission-type.entity';
import path from 'path';
import { StepProgressionModeEnum } from '../src/steps/enums/stepProgressionMode.enum';

describe('StepsController (e2e)', () => {
  let app: INestApplication<App>;
  let orm: MikroORM;
  let agent: ReturnType<typeof request.agent>;
  let studentId: number;
  let teacherAgent: ReturnType<typeof request.agent>;
  let courseId: number;
  let assignmentId: number;
  let stepId: number;
  const email = `student.e2e.${Date.now()}@test.local`;
  const password = 'e2ePassword123';
  const teacherEmail = `teacher.e2e.${Date.now()}@test.local`;
  const teacherPassword = 'e2ePassword123';
  const gradingTypeIds: number[] = [];
  const submissionTypeIds: number[] = [];

  const asCookieArray = (value: unknown): string[] => {
    if (Array.isArray(value)) {
      return value as string[];
    }
    return [];
  };

  const getCsrfToken = async (agent: ReturnType<typeof request.agent>) => {
    const csrfRes = await agent.get('/api/auth/csrf-token').expect(200);
    expect(csrfRes.body.token).toEqual(expect.any(String));
    return csrfRes.body.token as string;
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.setGlobalPrefix('api');
    await app.init();

    orm = app.get(MikroORM);
    await orm.schema.refresh();

    const em = orm.em.fork();

    // Manually add teacher
    const teacher = em.create(User, {
      email: teacherEmail,
      firstName: 'Test',
      lastName: 'User',
      hashedPassword: await argon2.hash(teacherPassword),
      roles: [Role.TEACHER],
    });

    // Create a course for testing
    const course = em.create(Course, {
      title: 'Test Course',
      sequence_number: 1,
      semester: Semester.Fall,
      year: 2024,
      teacher,
    });

    // Create grading type for steps
    const gradingType1 = em.create(GradingType, {
      type: GradingTypeEnum.AUTOGRADE,
    });
    const gradingType2 = em.create(GradingType, {
      type: GradingTypeEnum.CHECKOFF,
    });
    const gradingType3 = em.create(GradingType, {
      type: GradingTypeEnum.NONE,
    });
    const submissionType1 = em.create(SubmissionType, {
      type: SubmissionTypeEnum.None,
    });
    const submissionType2 = em.create(SubmissionType, {
      type: SubmissionTypeEnum.FileUpload,
    });
    const submissionType3 = em.create(SubmissionType, {
      type: SubmissionTypeEnum.PlainText,
    });

    em.persist(teacher);
    em.persist(course);
    em.persist(gradingType1);
    em.persist(gradingType2);
    em.persist(gradingType3);
    em.persist(submissionType1);
    em.persist(submissionType2);
    em.persist(submissionType3);
    await em.flush();
    courseId = course.id;

    gradingTypeIds.push(gradingType1.id, gradingType2.id, gradingType3.id);
    submissionTypeIds.push(
      submissionType1.id,
      submissionType2.id,
      submissionType3.id,
    );

    // Create an assignment in the course
    const assignment = em.create(Assignment, {
      title: 'Test Assignment',
      course: course,
      visableToStudents: true,
      stepProgressionMode: StepProgressionModeEnum.FREE,
    });

    em.persist(assignment);
    await em.flush();
    assignmentId = assignment.id;

    const autograde = await em.findOne(GradingType, { id: gradingType1.id });
    const submissionType = await em.findOne(SubmissionType, {
      id: submissionType2.id,
    });
    if (!autograde) {
      throw new Error('Autograde grading type not found');
    }
    if (!submissionType) {
      throw new Error('File submission type not found');
    }

    await em.flush();

    // Register and login a student
    agent = request.agent(app.getHttpServer());
    const studentLoginRes = await agent
      .post('/api/auth/register')
      .send({ email, password, firstName: 'Test', lastName: 'User' })
      .expect(201);
    studentId = studentLoginRes.body.id;

    await agent.post('/api/auth/login').send({ email, password }).expect(201);

    // Login as teacher
    teacherAgent = request.agent(app.getHttpServer());
    await teacherAgent
      .post('/api/auth/login')
      .send({ email: teacherEmail, password: teacherPassword })
      .expect(201);

    // Add student to course
    const csrfToken = await getCsrfToken(teacherAgent);
    await teacherAgent
      .post(`/api/courses/${courseId}/member`)
      .set('X-CSRF-Token', csrfToken)
      .send({ userId: studentId, role: CourseMembershipRole.STUDENT })
      .expect(201);
  });

  afterAll(async () => {
    await orm.close(true);
    await app.close();
  });

  it('should create a step as teacher (POST /api/steps)', async () => {
    // Create a step in the assignment
    const csrfToken = await getCsrfToken(teacherAgent);
    const stepResponse = await teacherAgent
      .post('/api/steps')
      .set('X-CSRF-Token', csrfToken)
      .field('title', 'Test Step')
      .field('points', 10)
      .field('max_attempts', 3)
      .field('order', 1)
      .field('submission_type_id', submissionTypeIds[1]) // FILE
      .field('grading_type_id', gradingTypeIds[0]) // AUTOGRADE
      .field('assignment_id', assignmentId)
      .attach('file', path.join(__dirname, 'testingZips/basic-grader.zip'))
      .expect(201);

    // Add assertions for the created step
    expect(stepResponse.body).toHaveProperty('id');
    expect(stepResponse.body.points).toBe(10);
    expect(stepResponse.body.max_attempts).toBe(3);
    expect(stepResponse.body.order).toBe(1);
    stepId = stepResponse.body.id;
  });

  it('should stop a teacher from creating a autograded step without a file (POST /api/steps)', async () => {
    const csrfToken = await getCsrfToken(teacherAgent);
    await teacherAgent
      .post('/api/steps')
      .set('X-CSRF-Token', csrfToken)
      .field('title', 'Test Step 2')
      .field('points', 10)
      .field('max_attempts', 3)
      .field('order', 1)
      .field('submission_type_id', submissionTypeIds[1]) // FILE
      .field('grading_type_id', gradingTypeIds[0]) // AUTOGRADE
      .field('assignment_id', assignmentId)
      .expect(409);
  });

  it('should stop a teacher from creating a non-autograded step with a file (POST /api/steps)', async () => {
    const csrfToken = await getCsrfToken(teacherAgent);
    await teacherAgent
      .post('/api/steps')
      .set('X-CSRF-Token', csrfToken)
      .field('title', 'Test Step 3')
      .field('points', 10)
      .field('max_attempts', 3)
      .field('order', 1)
      .field('submission_type_id', submissionTypeIds[1]) // FILE
      .field('grading_type_id', gradingTypeIds[1]) // MANUAL
      .field('assignment_id', assignmentId)
      .attach('file', path.join(__dirname, 'testingZips/basic-grader.zip'))
      .expect(409);
  });

  it('should let teacher get all steps in an assignement (GET /api/steps?assignment_id=)', async () => {
    const res = await teacherAgent
      .get(`/api/steps?assignmentId=${assignmentId}`)
      .expect(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBe(1);
    expect(res.body[0].id).toBe(stepId);
  });

  it('should let teacher get a step by id (GET /api/steps/:id)', async () => {
    const res = await teacherAgent.get(`/api/steps/${stepId}`).expect(200);
    expect(res.body.id).toBe(stepId);
  });

  it('should let teacher update a step (PUT /api/steps/:id)', async () => {
    const csrfToken = await getCsrfToken(teacherAgent);
    const res = await teacherAgent
      .patch(`/api/steps/${stepId}`)
      .set('X-CSRF-Token', csrfToken)
      .field('max_attempts', 5)
      .expect(200);
    expect(res.body.max_attempts).toBe(5);
  });

  it('should let teacher update a step with more types (PUT /api/steps/:id)', async () => {
    const csrfToken = await getCsrfToken(teacherAgent);
    const res = await teacherAgent
      .patch(`/api/steps/${stepId}`)
      .set('X-CSRF-Token', csrfToken)
      .field('max_attempts', 10)
      .field('submission_type_id', submissionTypeIds[1])
      .field('grading_type_id', gradingTypeIds[2])
      .field('assignment_id', assignmentId)
      .expect(200);
    expect(res.body.max_attempts).toBe(10);
  });

  it('should let teacher update a step with a file (PUT /api/steps/:id)', async () => {
    const csrfToken = await getCsrfToken(teacherAgent);
    const res = await teacherAgent
      .patch(`/api/steps/${stepId}`)
      .set('X-CSRF-Token', csrfToken)
      // Only autograde steps take a file, and the test above switched this one to NONE
      .field('grading_type_id', gradingTypeIds[0])
      .attach('file', path.join(__dirname, 'testingZips/basic-grader.zip'))
      .expect(200);
    expect(res.body.max_attempts).toBe(10);
    expect(res.body.gradingFileName).toBeDefined();
  });

  it('should prevent teacher from updating a step to be autograded without a file (PUT /api/steps/:id)', async () => {
    // first make a new step that is not autograded
    const csrfToken = await getCsrfToken(teacherAgent);
    const stepResponse = await teacherAgent
      .post('/api/steps')
      .set('X-CSRF-Token', csrfToken)
      .field('title', 'Test Step 4')
      .field('points', 10)
      .field('max_attempts', 3)
      .field('order', 1)
      .field('submission_type_id', submissionTypeIds[1]) // FILE
      .field('grading_type_id', gradingTypeIds[2]) // NONE
      .field('assignment_id', assignmentId)
      .expect(201);
    const newStepId = stepResponse.body.id;

    // then try to update it to be autograded without a file
    await teacherAgent
      .patch(`/api/steps/${newStepId}`)
      .set('X-CSRF-Token', csrfToken)
      .field('grading_type_id', gradingTypeIds[0]) // AUTOGRADE
      .expect(409);
  });

  it('should prevent teacher from updating a step to be nonautograded with a file (PUT /api/steps/:id)', async () => {
    // first make a new step that is not autograded
    const csrfToken = await getCsrfToken(teacherAgent);
    const stepResponse = await teacherAgent
      .post('/api/steps')
      .set('X-CSRF-Token', csrfToken)
      .field('title', 'Test Step 5')
      .field('points', 10)
      .field('max_attempts', 3)
      .field('order', 1)
      .field('submission_type_id', submissionTypeIds[1]) // FILE
      .field('grading_type_id', gradingTypeIds[2]) // NONE
      .field('assignment_id', assignmentId)
      .expect(201);
    const newStepId = stepResponse.body.id;

    // then try to update it to be nonautograded with a file
    await teacherAgent
      .patch(`/api/steps/${newStepId}`)
      .set('X-CSRF-Token', csrfToken)
      .field('grading_type_id', gradingTypeIds[1])
      .attach('file', path.join(__dirname, 'testingZips/basic-grader.zip'))
      .expect(409);
  });

  it('should let teacher delete a step (DELETE /api/steps/:id)', async () => {
    const csrfToken = await getCsrfToken(teacherAgent);
    await teacherAgent
      .delete(`/api/steps/${stepId}`)
      .set('X-CSRF-Token', csrfToken)
      .expect(200);
    // Verify the step is deleted
    await teacherAgent.get(`/api/steps/${stepId}`).expect(404);
  });

  it('should allow a student to get steps for an assignment if they are in the course (GET /api/steps?assignment_id=)', async () => {
    const res = await agent
      .get(`/api/steps?assignmentId=${assignmentId}`)
      .expect(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('should allow a student to get a step by id if they are in the course (GET /api/steps/:id)', async () => {
    // First create a step as a teacher
    const csrfToken = await getCsrfToken(teacherAgent);
    const stepResponse = await teacherAgent
      .post('/api/steps')
      .set('X-CSRF-Token', csrfToken)
      .field('title', 'Test Step for Student Access')
      .field('points', 10)
      .field('max_attempts', 3)
      .field('order', 1)
      .field('submission_type_id', submissionTypeIds[1]) // FILE
      .field('grading_type_id', gradingTypeIds[0]) // AUTOGRADE
      .field('assignment_id', assignmentId)
      .attach('file', path.join(__dirname, 'testingZips/basic-grader.zip'))
      .expect(201);
    const stepId = stepResponse.body.id;

    const res = await agent.get(`/api/steps/${stepId}`).expect(200);
    expect(res.body.id).toBe(stepId);
  });

  describe('step content', () => {
    const richText = JSON.stringify({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: '<b>&' }] },
      ],
    });

    async function createManualStep(
      fields: Record<string, string>,
      status: number,
    ) {
      const csrfToken = await getCsrfToken(teacherAgent);
      const req = teacherAgent
        .post('/api/steps')
        .set('X-CSRF-Token', csrfToken)
        .field('title', 'Content Step')
        .field('submission_type_id', submissionTypeIds[1])
        .field('grading_type_id', gradingTypeIds[1]) // MANUAL
        .field('assignment_id', assignmentId);
      for (const [name, value] of Object.entries(fields))
        req.field(name, value);
      return req.expect(status);
    }

    it('strips scripts from an HTML step page but keeps its styles', async () => {
      const res = await createManualStep(
        {
          content_type: 'HTML',
          step_html:
            '<!DOCTYPE html><html><head><style>p{color:red}</style><script>steal()</script></head>' +
            '<body><p onclick="steal()">Hi</p><a href="javascript:steal()">x</a></body></html>',
        },
        201,
      );

      expect(res.body.contentType).toBe('HTML');
      expect(res.body.step_html).toBe(
        '<!DOCTYPE html>\n<html><head><style>p{color:red}</style></head>' +
          '<body><p>Hi</p><a>x</a></body></html>',
      );
    });

    it('keeps rich text in its own field, unchanged', async () => {
      const res = await createManualStep(
        {
          content_type: 'RICH_TEXT',
          step_rich_text: richText,
        },
        201,
      );

      expect(res.body.contentType).toBe('RICH_TEXT');
      expect(res.body.step_rich_text).toBe(richText);
      expect(res.body.step_html ?? null).toBeNull();
    });

    it('sanitizes HTML sent in an update', async () => {
      const created = await createManualStep({ content_type: 'HTML' }, 201);
      const csrfToken = await getCsrfToken(teacherAgent);
      const res = await teacherAgent
        .patch(`/api/steps/${created.body.id}`)
        .set('X-CSRF-Token', csrfToken)
        .field('step_html', '<p>New</p><iframe src="https://evil"></iframe>')
        .expect(200);
      expect(res.body.step_html).toBe('<p>New</p>');
    });

    it('rejects rich text that is not a TipTap document', async () => {
      await createManualStep(
        {
          content_type: 'RICH_TEXT',
          step_rich_text: '<p>not json</p>',
        },
        400,
      );
    });

    it('treats a step sent with only step_html as an HTML step', async () => {
      const res = await createManualStep({ step_html: '<p>Hi</p>' }, 201);
      expect(res.body.contentType).toBe('HTML');
      expect(res.body.step_html).toBe('<p>Hi</p>');
    });

    it('rejects a field that does not match content_type', async () => {
      await createManualStep(
        { content_type: 'HTML', step_rich_text: richText },
        400,
      );
      await createManualStep(
        { content_type: 'RICH_TEXT', step_html: '<p>Hi</p>' },
        400,
      );
    });

    it('clears the old field when a step changes content type', async () => {
      const created = await createManualStep(
        { content_type: 'HTML', step_html: '<p>Old</p>' },
        201,
      );
      const csrfToken = await getCsrfToken(teacherAgent);
      const res = await teacherAgent
        .patch(`/api/steps/${created.body.id}`)
        .set('X-CSRF-Token', csrfToken)
        .field('content_type', 'RICH_TEXT')
        .field('step_rich_text', richText)
        .expect(200);
      expect(res.body.contentType).toBe('RICH_TEXT');
      expect(res.body.step_rich_text).toBe(richText);
      expect(res.body.step_html ?? null).toBeNull();
    });

    it('stores empty rich text as no instructions', async () => {
      const res = await createManualStep(
        { content_type: 'RICH_TEXT', step_rich_text: '' },
        201,
      );
      expect(res.body.step_rich_text ?? null).toBeNull();
    });
  });
});
