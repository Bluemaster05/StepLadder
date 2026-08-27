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

describe('AssignmentsController (e2e)', () => {
    let app: INestApplication<App>;
    let orm: MikroORM;
    let agent: ReturnType<typeof request.agent>;
    let studentId: number;
    let teacherAgent: ReturnType<typeof request.agent>;
    let courseId: number;
    let assignmentId: number;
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

        // Create a course for testing
        const course = em.create(Course, {
            title: 'Test Course',
            sequence_number: 1,
            semester: Semester.Fall,
            year: 2024
        });

        em.persist(teacher);
        em.persist(course);
        await em.flush();
        courseId = course.id;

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

    it('should create an assignment as teacher (POST /api/assignments)', async () => {
        const csrfToken = await getCsrfToken(teacherAgent);
        const res = await teacherAgent
            .post('/api/assignments')
            .set('X-CSRF-Token', csrfToken)
            .send({
                title: 'Test Assignment',
                course_id: courseId,
                visableToStudents: true
            })
            .expect(201);

        expect(res.body).toHaveProperty('id');
        expect(res.body.title).toBe('Test Assignment');
        assignmentId = res.body.id;
    });

    it('should get assignment by id (GET /api/assignments/:id)', async () => {
        // Add student to course
        const csrfToken = await getCsrfToken(teacherAgent);
        await teacherAgent
            .post(`/api/courses/${courseId}/member`)
            .set('X-CSRF-Token', csrfToken)
            .send({ userId: studentId, role: CourseMembershipRole.STUDENT })
            .expect(201);

        const res = await agent
            .get(`/api/assignments/${assignmentId}`)
            .expect(200);

        expect(res.body.id).toBe(assignmentId);
        expect(res.body.title).toBe('Test Assignment');
    });

    it('should list assignments for a course (GET /api/assignments?course_id=:id)', async () => {
        const res = await agent
            .get(`/api/assignments?courseId=${courseId}`)
            .expect(200);
        expect(Array.isArray(res.body)).toBe(true);
        expect(res.body.length).toBeGreaterThan(0);
        expect(res.body.some(a => a.id === assignmentId)).toBe(true);
    });

    it('should update an assignment as teacher (PATCH /api/assignments/:id)', async () => {
        const csrfToken = await getCsrfToken(teacherAgent);
        const res = await teacherAgent
            .patch(`/api/assignments/${assignmentId}`)
            .set('X-CSRF-Token', csrfToken)
            .send({
                title: 'Updated Assignment Title'
            })
            .expect(200);

        expect(res.body.title).toBe('Updated Assignment Title');
    });

    it('should prevent student from updating assignment (PATCH /api/assignments/:id)', async () => {
        const csrfToken = await getCsrfToken(agent);
        await agent
            .patch(`/api/assignments/${assignmentId}`)
            .set('X-CSRF-Token', csrfToken)
            .send({
                title: 'Student Hack'
            })
            .expect(403);
    });

    it('should delete an assignment as teacher (DELETE /api/assignments/:id)', async () => {
        // First create another assignment to delete
        let csrfToken = await getCsrfToken(teacherAgent);
        const createRes = await teacherAgent
            .post('/api/assignments')
            .set('X-CSRF-Token', csrfToken)
            .send({
                title: 'Assignment to Delete',
                course_id: courseId,
                due_date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
            })
        csrfToken = await getCsrfToken(teacherAgent);
        const deleteRes = await teacherAgent
            .delete(`/api/assignments/${createRes.body.id}`)
            .set('X-CSRF-Token', csrfToken)
            .expect(200);

        expect(deleteRes.body.id).toBeDefined();
    });

    it('should return 404 for non-existent assignment (GET /api/assignments/99999)', async () => {
        await agent
            .get('/api/assignments/99999')
            .expect(404);
    });

});
