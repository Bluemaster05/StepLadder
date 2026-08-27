import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import cookieParser from 'cookie-parser';
import { MikroORM } from '@mikro-orm/core';
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';
import argon2 from 'argon2';
import { GradingWorker } from '../src/submissions/grading-worker.service';

describe('UsersController (e2e)', () => {
    let app: INestApplication<App>;
    let orm: MikroORM;
    let agent: ReturnType<typeof request.agent>;
    let teacherAgent: ReturnType<typeof request.agent>;
    let userId: number;
    const email = `student.e2e.${Date.now()}@test.local`;
    const password = 'e2ePassword123';
    const teacherEmail = `teacher.e2e.${Date.now()}@test.local`;
    const teacherPassword = 'e2ePassword123';
    let teacherLoginRes: request.Response;
    let studentLoginRes: request.Response;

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
        //Manually add teacher
        const teacher = em.create(User, {
            email: teacherEmail,
            hashedPassword: await argon2.hash(teacherPassword),
            role: Role.TEACHER
        });
        em.persist(teacher);
        await em.flush();

        // Register and login a user for testing
        agent = request.agent(app.getHttpServer());
        studentLoginRes = await agent
            .post('/api/auth/register')
            .send({ email, password })
            .expect(201);

        userId = studentLoginRes.body.id;

        await agent
            .post('/api/auth/login')
            .send({ email, password })
            .expect(201);

        // Login as teacher
        teacherAgent = request.agent(app.getHttpServer());
        teacherLoginRes = await teacherAgent
            .post('/api/auth/login')
            .send({ email: teacherEmail, password: teacherPassword })
            .expect(201);
    });

    afterAll(async () => {
        await orm.close(true);
        await app.close();
    });

    it('should not allow access to other user profiles (GET /api/users/:id)', async () => {
        // Register a second user
        const secondEmail = `student2.e2e.${Date.now()}@test.local`;
        const secondPassword = 'e2ePassword123';

        const secondRegisterRes = await agent
            .post('/api/auth/register')
            .send({ email: secondEmail, password: secondPassword })
            .expect(201);

        // Try to access the first user's profile
        await agent
            .get(`/api/users/${secondRegisterRes.body.id}`)
            .expect(403);
    });

    it('should not allow unauthenticated access to user endpoints', async () => {
        const unauthAgent = request(app.getHttpServer());

        await unauthAgent
            .get('/api/users/profile')
            .expect(401);
    });

    it('should allow teachers to access user profiles (GET /api/users/:id)', async () => {
        await teacherAgent
            .get(`/api/users/${userId}`)
            .expect(200)
            .expect((res) => {
                expect(res.body).toEqual(
                    expect.objectContaining({
                        email,
                        role: 'STUDENT',
                    }),
                );
            });
    });

    it('should allow teachers to get all users (GET /api/users)', async () => {
        await teacherAgent
            .get('/api/users')
            .expect(200)
            .expect((res) => {
                expect(Array.isArray(res.body)).toBe(true);
                const user = res.body.find((u) => u.email === email);
                expect(user).toBeDefined();
                expect(user).toEqual(
                    expect.objectContaining({
                        email,
                        role: 'STUDENT',
                    }),
                );
            });
    });

    it('should allow teachers to delete users (DELETE /api/users/:id)', async () => {
        // Register a user to delete
        const deleteEmail = `delete.e2e.${Date.now()}@test.local`;
        const deletePassword = 'e2ePassword123';

        const deleteRegisterRes = await agent
            .post('/api/auth/register')
            .send({ email: deleteEmail, password: deletePassword })
            .expect(201);
        const deleteUserId = deleteRegisterRes.body.id;

        // Hit csrf token endpoint to set cookie for the delete request
        const csrfToken = await getCsrfToken(teacherAgent);

        // Delete the user as a teacher
        await teacherAgent
            .delete(`/api/users/${deleteUserId}`)
            .set('X-CSRF-Token', csrfToken)
            .expect(200);
        // Verify the user is deleted
        await teacherAgent
            .get(`/api/users/${deleteUserId}`)
            .expect(404);
    });

    it('should not allow students to delete users (DELETE /api/users/:id)', async () => {
        // Register a user to attempt to delete
        const deleteEmail = `delete2.e2e.${Date.now()}@test.local`;
        const deletePassword = 'e2ePassword123';

        const deleteRegisterRes = await agent
            .post('/api/auth/register')
            .send({ email: deleteEmail, password: deletePassword })
            .expect(201);
        const deleteUserId = deleteRegisterRes.body.id;
        // Attempt to delete the user as a student

        const csrfToken = await getCsrfToken(agent);
        await agent
            .delete(`/api/users/${deleteUserId}`)
            .set('X-CSRF-Token', csrfToken)
            .expect(403);
        // Verify the user still exists
        await teacherAgent
            .get(`/api/users/${deleteUserId}`)
            .expect(200);
    });



});
