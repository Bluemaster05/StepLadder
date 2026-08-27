import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import cookieParser from 'cookie-parser';
import { MikroORM } from '@mikro-orm/core';
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';
import { SubmissionType } from '../src/submission-type/entities/submission-type.entity';
import argon2 from 'argon2';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { GradingWorker } from '../src/submissions/grading-worker.service';

describe('SubmissionTypeController (e2e)', () => {
    let app: INestApplication<App>;
    let orm: MikroORM;
    let agent: ReturnType<typeof request.agent>;
    let teacherAgent: ReturnType<typeof request.agent>;
    let submissionTypeId: number;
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

        // Create submission types
        const submissionType1 = em.create(SubmissionType, {
            type: SubmissionTypeEnum.FILE,
        });

        const submissionType2 = em.create(SubmissionType, {
            type: SubmissionTypeEnum.TEXT,
        });

        const submissionType3 = em.create(SubmissionType, {
            type: SubmissionTypeEnum.NONE,
        });

        em.persist(submissionType1);
        em.persist(submissionType2);
        em.persist(submissionType3);
        await em.flush();

        submissionTypeId = submissionType1.id;

        // Register and login a student
        agent = request.agent(app.getHttpServer());
        const studentLoginRes = await agent
            .post('/api/auth/register')
            .send({ email, password })
            .expect(201);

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

    it('should get all submission types (GET /api/submission-type)', async () => {
        const res = await agent
            .get('/api/submission-type')
            .expect(200);

        expect(Array.isArray(res.body)).toBe(true);
        expect(res.body.length).toBe(3);
        expect(res.body.some(st => st.type === SubmissionTypeEnum.FILE)).toBe(true);
        expect(res.body.some(st => st.type === SubmissionTypeEnum.TEXT)).toBe(true);
        expect(res.body.some(st => st.type === SubmissionTypeEnum.NONE)).toBe(true);
    });

    it('should get a specific submission type (GET /api/submission-type/:id)', async () => {
        const res = await agent
            .get(`/api/submission-type/${submissionTypeId}`)
            .expect(200);

        expect(res.body.id).toBe(submissionTypeId);
        expect(res.body.type).toBe(SubmissionTypeEnum.FILE);
    });

    it('should return 404 for non-existent submission type (GET /api/submission-type/99999)', async () => {
        await agent
            .get('/api/submission-type/99999')
            .expect(404);
    });

    it('should return all submission types for a teacher (GET /api/submission-type)', async () => {
        const res = await teacherAgent
            .get('/api/submission-type')
            .expect(200);

        expect(Array.isArray(res.body)).toBe(true);
        expect(res.body.length).toBe(3);
    });
});
