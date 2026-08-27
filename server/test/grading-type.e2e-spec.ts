import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import cookieParser from 'cookie-parser';
import { MikroORM } from '@mikro-orm/core';
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';
import { GradingType } from '../src/grading-type/entities/grading-type.entity';
import argon2 from 'argon2';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { GradingWorker } from '../src/submissions/grading-worker.service';

describe('GradingTypeController (e2e)', () => {
    let app: INestApplication<App>;
    let orm: MikroORM;
    let agent: ReturnType<typeof request.agent>;
    let teacherAgent: ReturnType<typeof request.agent>;
    let gradingTypeId: number;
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

        // Create grading types
        const gradingType1 = em.create(GradingType, {
            type: GradingTypeEnum.AUTOGRADE,
        });

        const gradingType2 = em.create(GradingType, {
            type: GradingTypeEnum.CHECKOFF,
        });

        const gradingType3 = em.create(GradingType, {
            type: GradingTypeEnum.NONE,
        });

        em.persist(gradingType1);
        em.persist(gradingType2);
        em.persist(gradingType3);
        await em.flush();

        gradingTypeId = gradingType1.id;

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

    it('should get all grading types (GET /api/grading-type)', async () => {
        const res = await agent
            .get('/api/grading-type')
            .expect(200);

        expect(Array.isArray(res.body)).toBe(true);
        expect(res.body.length).toBe(3);
        expect(res.body.some(gt => gt.type === GradingTypeEnum.AUTOGRADE)).toBe(true);
        expect(res.body.some(gt => gt.type === GradingTypeEnum.CHECKOFF)).toBe(true);
        expect(res.body.some(gt => gt.type === GradingTypeEnum.NONE)).toBe(true);
    });

    it('should get a specific grading type (GET /api/grading-type/:id)', async () => {
        const res = await agent
            .get(`/api/grading-type/${gradingTypeId}`)
            .expect(200);

        expect(res.body.id).toBe(gradingTypeId);
        expect(res.body.type).toBe(GradingTypeEnum.AUTOGRADE);
    });

    it('should return 404 for non-existent grading type (GET /api/grading-type/99999)', async () => {
        await agent
            .get('/api/grading-type/99999')
            .expect(404);
    });

    it('should return all grading types for a teacher (GET /api/grading-type)', async () => {
        const res = await teacherAgent
            .get('/api/grading-type')
            .expect(200);

        expect(Array.isArray(res.body)).toBe(true);
        expect(res.body.length).toBe(3);
    });
});
