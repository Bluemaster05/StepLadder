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
import argon2 from 'argon2';
import { Semester } from '../src/courses/enums/semester.enum';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import { GradingWorker } from '../src/submissions/grading-worker.service';

describe('CoursesController (e2e)', () => {
    let app: INestApplication<App>;
    let orm: MikroORM;
    let agent: ReturnType<typeof request.agent>;
    let studentId: number;
    let teacherAgent: ReturnType<typeof request.agent>;
    let teacherId: number;
    let courseId: number;
    const email = `student.e2e.${Date.now()}@test.local`;
    const password = 'e2ePassword123';
    const teacherEmail = `teacher.e2e.${Date.now()}@test.local`;
    const teacherPassword = 'e2ePassword123';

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
        })
            .overrideProvider(GradingWorker)
            .useValue({
                onModuleInit: () => { },
                onModuleDestroy: () => { },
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

        // Manually add teacher
        const teacher = em.create(User, {
            email: teacherEmail,
            hashedPassword: await argon2.hash(teacherPassword),
            role: Role.TEACHER
        });

        em.persist(teacher);
        await em.flush();
        teacherId = teacher.id;

        // Register and login a student
        agent = request.agent(app.getHttpServer());
        const studentLoginRes = await agent
            .post('/api/auth/register')
            .send({ email, password })
            .expect(201);
        studentId = studentLoginRes.body.id;

        await agent
            .post('/api/auth/login')
            .send({ email, password })
            .expect(201);

        // Login as teacher
        teacherAgent = request.agent(app.getHttpServer());
        await teacherAgent
            .post('/api/auth/login')
            .send({ email: teacherEmail, password: teacherPassword })
            .expect(201);
    });

    afterAll(async () => {
        await orm.close(true);
        await app.close();
    });

    it('should create a course as teacher (POST /api/courses)', async () => {
        const csrfToken = await getCsrfToken(teacherAgent);
        const res = await teacherAgent
            .post('/api/courses')
            .set('X-CSRF-Token', csrfToken)
            .send({
                title: 'Test Course',
                sequence_number: 1,
                semester: Semester.Fall,
                year: 2024
            })
            .expect(201);

        expect(res.body).toHaveProperty('id');
        expect(res.body.title).toBe('Test Course');
        courseId = res.body.id;
    });

    it('should add student to course as teacher (POST /api/courses/:id/member)', async () => {
        const csrfToken = await getCsrfToken(teacherAgent);
        const res = await teacherAgent
            .post(`/api/courses/${courseId}/member`)
            .set('X-CSRF-Token', csrfToken)
            .send({ userId: studentId, role: CourseMembershipRole.STUDENT })
            .expect(201);

        expect(res.body).toHaveProperty('id');
    });

    it('should get course by id (GET /api/courses/:id)', async () => {
        const res = await agent
            .get(`/api/courses/${courseId}`)
            .expect(200);

        expect(res.body.id).toBe(courseId);
        expect(res.body.title).toBe('Test Course');
    });

    it('should list all courses (GET /api/courses)', async () => {
        const res = await agent
            .get('/api/courses')
            .expect(200);

        expect(Array.isArray(res.body)).toBe(true);
        expect(res.body.length).toBeGreaterThan(0);
        expect(res.body.some(c => c.id === courseId)).toBe(true);
    });

    it('should update a course as teacher (PATCH /api/courses/:id)', async () => {
        const csrfToken = await getCsrfToken(teacherAgent);
        const res = await teacherAgent
            .patch(`/api/courses/${courseId}`)
            .set('X-CSRF-Token', csrfToken)
            .send({
                title: 'Updated Course Title'
            })
            .expect(200);

        expect(res.body.title).toBe('Updated Course Title');
    });

    it('should prevent student from updating course (PATCH /api/courses/:id)', async () => {
        const csrfToken = await getCsrfToken(agent);
        await agent
            .patch(`/api/courses/${courseId}`)
            .set('X-CSRF-Token', csrfToken)
            .send({
                title: 'Student Hack'
            })
            .expect(403);
    });


    it('should get course members as teacher (GET /api/courses/:id/members)', async () => {
        const res = await teacherAgent
            .get(`/api/courses/${courseId}/member`)
            .expect(200);

        expect(Array.isArray(res.body)).toBe(true);
        expect(res.body.length).toBeGreaterThan(0);
    });

    it('should delete a course as teacher (DELETE /api/courses/:id)', async () => {
        // First create another course to delete
        let csrfToken = await getCsrfToken(teacherAgent);
        const createRes = await teacherAgent
            .post('/api/courses')
            .set('X-CSRF-Token', csrfToken)
            .send({
                title: 'Course to Delete',
                sequence_number: 2,
                semester: Semester.Summer,
                year: 2024
            })
            .expect(201);

        csrfToken = await getCsrfToken(teacherAgent);
        const deleteRes = await teacherAgent
            .delete(`/api/courses/${createRes.body.id}`)
            .set('X-CSRF-Token', csrfToken)
            .expect(200);

        expect(deleteRes.body.id).toBeDefined();
    });

    it('should return 404 for non-existent course (GET /api/courses/99999)', async () => {
        await agent
            .get('/api/courses/99999')
            .expect(404);
    });

    it('should return all courses for a teacher (GET /api/courses)', async () => {
        const res = await teacherAgent
            .get('/api/courses')
            .expect(200);
        expect(Array.isArray(res.body)).toBe(true);
        expect(res.body.length).toBeGreaterThan(0);
        expect(res.body.some(c => c.id === courseId)).toBe(true);
    });

    it('should return not found if teacher tries to access course that doesnt exist (GET /api/courses/99999)', async () => {
        await teacherAgent
            .get('/api/courses/99999')
            .expect(404);
    });

    it('should return not found if teacher tries to get course members for a course that doesnt exist (GET /api/courses/99999/members)', async () => {
        await teacherAgent
            .get('/api/courses/99999/member')
            .expect(404);
    });

    it('should return not foud if teacher tries to access a membership that doesnt exist (GET /api/courses/member/99999)', async () => {
        await teacherAgent
            .get('/api/courses/member/99999')
            .expect(404);
    });

    it('should return a member by id as a teacher (GET /api/courses/member/:id)', async () => {
        const res = await teacherAgent
            .get(`/api/courses/${courseId}/member`)
            .expect(200);
        const memberId = res.body[0].id;

        const memberRes = await teacherAgent
            .get(`/api/courses/member/${memberId}`)
            .expect(200);
        expect(memberRes.body.id).toBe(memberId);
    });

    it('should prevent a teacher from adding a member that already is in a course (POST /api/courses/:id/member)', async () => {
        const csrfToken = await getCsrfToken(teacherAgent);
        await teacherAgent
            .post(`/api/courses/${courseId}/member`)
            .set('X-CSRF-Token', csrfToken)
            .send({ userId: studentId, role: CourseMembershipRole.STUDENT })
            .expect(409);
    });

    it('should allow a teacher to change the role of a member in a course (PATCH /api/courses/:id/member)', async () => {
        const csrfToken = await getCsrfToken(teacherAgent);
        const res = await teacherAgent
            .get(`/api/courses/${courseId}/member`)
            .expect(200);
        const memberId = res.body[0].id;
        const patchRes = await teacherAgent
            .patch(`/api/courses/member/${memberId}`)
            .set('X-CSRF-Token', csrfToken)
            .send({ role: CourseMembershipRole.TEACHING_ASSISTANT })
            .expect(200);
        expect(patchRes.body.id).toBe(memberId);
        expect(patchRes.body.role).toBe(CourseMembershipRole.TEACHING_ASSISTANT);
    });
});
