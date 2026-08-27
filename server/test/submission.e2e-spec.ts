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
import { GradingType } from '../src/grading-type/entities/grading-type.entity';
import { SubmissionType } from '../src/submission-type/entities/submission-type.entity';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { CourseMembership } from '../src/courses/entities/course-membership.entity';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import { Semester } from '../src/courses/enums/semester.enum';
import { GradingWorker } from '../src/submissions/grading-worker.service';
import argon2 from 'argon2';
import path from 'path';

describe('SubmissionsController (e2e)', () => {
    let app: INestApplication<App>;
    let orm: MikroORM;
    let agent: ReturnType<typeof request.agent>;
    let teacherAgent: ReturnType<typeof request.agent>;
    let studentId: number;
    let stepId: number;
    let stepTextId: number;
    let stepNoneId: number;
    let submissionId: number;

    const email = `student.e2e.${Date.now()}@test.local`;
    const password = 'e2ePassword123';
    const teacherEmail = `teacher.e2e.${Date.now()}@test.local`;
    const teacherPassword = 'e2ePassword123';

    const getCsrfToken = async (agent: ReturnType<typeof request.agent>) => {
        const csrfRes = await agent.get('/api/auth/csrf-token').expect(200);
        expect(csrfRes.body.token).toEqual(expect.any(String));
        return csrfRes.body.token as string;
    };

    beforeAll(async () => {
        const moduleFixture: TestingModule = await Test.createTestingModule({
            imports: [AppModule],
        })
        .overrideProvider(GradingWorker)
        .useValue({
            onModuleInit: () => {},
            onModuleDestroy: () => {},
            applyGrade: jest.fn()
        })
        .compile();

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
        await orm.schema.refreshDatabase();

        const em = orm.em.fork();

        const teacher = em.create(User, {
            email: teacherEmail,
            hashedPassword: await argon2.hash(teacherPassword),
            role: Role.TEACHER,
        });

        const course = em.create(Course, {
            title: 'Test Course',
            sequence_number: 1,
            semester: Semester.Fall,
            year: 2024,
        });

        const autogradeType = em.create(GradingType, { type: GradingTypeEnum.AUTOGRADE });
        const checkoffType = em.create(GradingType, { type: GradingTypeEnum.CHECKOFF });
        const noneType = em.create(GradingType, { type: GradingTypeEnum.NONE });
        const fileSubmissionType = em.create(SubmissionType, { type: SubmissionTypeEnum.FILE });
        const textSubmissionType = em.create(SubmissionType, { type: SubmissionTypeEnum.TEXT });
        const noneSubmissionType = em.create(SubmissionType, { type: SubmissionTypeEnum.NONE });

        em.persist([teacher, course, autogradeType, checkoffType, noneType, fileSubmissionType, textSubmissionType, noneSubmissionType]);
        await em.flush();

        const assignment = em.create(Assignment, {
            title: 'Test Assignment',
            course,
            visableToStudents: true,
        });
        em.persist(assignment);
        await em.flush();


        // Register and login student
        agent = request.agent(app.getHttpServer());
        const studentRes = await agent
            .post('/api/auth/register')
            .send({ email, password })
            .expect(201);
        studentId = studentRes.body.id;

        await agent.post('/api/auth/login').send({ email, password }).expect(201);

        // Login teacher
        teacherAgent = request.agent(app.getHttpServer());
        await teacherAgent
            .post('/api/auth/login')
            .send({ email: teacherEmail, password: teacherPassword })
            .expect(201);

        // Enroll student in course
        const csrfToken = await getCsrfToken(teacherAgent);
        await teacherAgent
            .post(`/api/courses/${course.id}/member`)
            .set('X-CSRF-Token', csrfToken)
            .send({ userId: studentId, role: CourseMembershipRole.STUDENT })
            .expect(201);

        // Create steps via API
        const fileStepRes = await teacherAgent
            .post('/api/steps')
            .set('X-CSRF-Token', csrfToken)
            .field('assignment_id', assignment.id)
            .field('title', 'File Step')
            .field('points', '100')
            .field('max_attempts', '5')
            .field('order', '1')
            .field('grading_type_id', autogradeType.id)
            .field('submission_type_id', fileSubmissionType.id)
            .attach('file', path.join(__dirname, 'testingZips/basic-grader.zip'))
            .expect(201);
        stepId = fileStepRes.body.id;

        const textStepRes = await teacherAgent
            .post('/api/steps')
            .set('X-CSRF-Token', await getCsrfToken(teacherAgent))
            .field('assignment_id', assignment.id)
            .field('title', 'Text Step')
            .field('points', '50')
            .field('max_attempts', '3')
            .field('order', '2')
            .field('grading_type_id', checkoffType.id)
            .field('submission_type_id', textSubmissionType.id)
            .expect(201);
        stepTextId = textStepRes.body.id;

        const noneStepRes = await teacherAgent
            .post('/api/steps')
            .set('X-CSRF-Token', await getCsrfToken(teacherAgent))
            .field('assignment_id', assignment.id)
            .field('title', 'None Step')
            .field('points', '0')
            .field('max_attempts', '1')
            .field('order', '3')
            .field('grading_type_id', noneType.id)
            .field('submission_type_id', noneSubmissionType.id)
            .expect(201);
        stepNoneId = noneStepRes.body.id;
    });

    afterAll(async () => {
        await orm.close(true);
        await app.close();
    });

    it('should create a text submission as student (POST /api/submissions)', async () => {
        const csrfToken = await getCsrfToken(agent);
        const res = await agent
            .post('/api/submissions')
            .set('X-CSRF-Token', csrfToken)
            .field('step_id', stepTextId)
            .field('content', 'This is my text submission')
            .expect(201);

        expect(res.body).toHaveProperty('id');
        expect(res.body.content).toBe('This is my text submission');
        submissionId = res.body.id;
    });

    it('should create a file submission as student (POST /api/submissions)', async () => {
        const csrfToken = await getCsrfToken(agent);
        const res = await agent
            .post('/api/submissions')
            .set('X-CSRF-Token', csrfToken)
            .field('step_id', stepId)
            .attach('file', path.join(__dirname, 'testingZips/submission.zip'))
            .expect(201);

        expect(res.body).toHaveProperty('id');
    });

    it('should reject submission for a step with grading type NONE (POST /api/submissions)', async () => {
        const csrfToken = await getCsrfToken(agent);
        
        await agent
            .post('/api/submissions')
            .set('X-CSRF-Token', csrfToken)
            .field('step_id', stepNoneId)
            .field('content', 'should fail')
            .expect(409);
    });

    it('should get a submission by id (GET /api/submissions/:id)', async () => {
        const res = await agent
            .get(`/api/submissions/${submissionId}`)
            .expect(200);

        expect(res.body.id).toBe(submissionId);
    });

    it('should return 404 for non-existent submission (GET /api/submissions/99999)', async () => {
        await agent.get('/api/submissions/99999').expect(404);
    });

    it('should get all submissions (GET /api/submissions)', async () => {
        const res = await agent.get('/api/submissions').expect(200);
        expect(Array.isArray(res.body)).toBe(true);
        expect(res.body.length).toBeGreaterThan(0);
    });

    it('should reject submission when max attempts reached (POST /api/submissions)', async () => {
        // Create a step with max_attempts = 1 via API
        const csrfToken = await getCsrfToken(teacherAgent);
        const em = orm.em.fork();
        const assignment = await em.findOne(Assignment, { title: 'Test Assignment' });

        const limitedStepRes = await teacherAgent
            .post('/api/steps')
            .set('X-CSRF-Token', csrfToken)
            .field('assignment_id', assignment!.id)
            .field('title', 'Limited Step')
            .field('points', '10')
            .field('max_attempts', '0')
            .field('order', '5')
            .field('grading_type_id', (await em.findOne(GradingType, { type: GradingTypeEnum.CHECKOFF }))!.id)
            .field('submission_type_id', (await em.findOne(SubmissionType, { type: SubmissionTypeEnum.TEXT }))!.id)
            .expect(201);

        const limitedStepId = limitedStepRes.body.id;

        // First should be rejected
        await agent
            .post('/api/submissions')
            .set('X-CSRF-Token', await getCsrfToken(agent))
            .field('step_id', limitedStepId)
            .field('content', 'second attempt')
            .expect(409);
    });

    it('should allow teacher to grade a submission (PATCH /api/submissions/:id)', async () => {
        const csrfToken = await getCsrfToken(teacherAgent);
        const res = await teacherAgent
            .patch(`/api/submissions/${submissionId}`)
            .set('X-CSRF-Token', csrfToken)
            .send({ grade: 45, feedback_html: '<p>Good job</p>' })
            .expect(200);

        expect(res.body.grade).toBe(45);
    });

    it('should prevent student from grading a submission (PATCH /api/submissions/:id)', async () => {
        const csrfToken = await getCsrfToken(agent);
        await agent
            .patch(`/api/submissions/${submissionId}`)
            .set('X-CSRF-Token', csrfToken)
            .send({ grade: 100 })
            .expect(403);
    });

    it('should allow teacher to delete a submission (DELETE /api/submissions/:id)', async () => {
        const csrfToken = await getCsrfToken(teacherAgent);
        await teacherAgent
            .delete(`/api/submissions/${submissionId}`)
            .set('X-CSRF-Token', csrfToken)
            .expect(200);

        await agent.get(`/api/submissions/${submissionId}`).expect(404);
    });

    it('should prevent student from deleting a submission (DELETE /api/submissions/:id)', async () => {
        // Create a fresh submission to try to delete
        const csrfToken = await getCsrfToken(agent);
        const createRes = await agent
            .post('/api/submissions')
            .set('X-CSRF-Token', csrfToken)
            .field('step_id', stepTextId)
            .field('content', 'submission to try to delete')
            .expect(201);

        await agent
            .delete(`/api/submissions/${createRes.body.id}`)
            .set('X-CSRF-Token', csrfToken)
            .expect(403);
    });
});