import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import cookieParser from 'cookie-parser';
import { MikroORM } from '@mikro-orm/core';

describe('AuthController (e2e)', () => {
  let app: INestApplication<App>;
  let orm: MikroORM;
  const password = 'e2ePassword123';

  const buildEmail = () =>
    `student.e2e.${Date.now()}.${Math.floor(Math.random() * 100000)}@test.local`;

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
  });

  afterAll(async () => {
    await orm.close(true);
    await app.close();
  });

  it('registers a student in the test database (POST /api/auth/register)', () => {
    const email = buildEmail();

    return request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password, firstName: 'Test', lastName: 'User' })
      .expect(201)
      .expect((res) => {
        expect(res.body).toEqual(
          expect.objectContaining({
            email,
            roles: ['STUDENT'],
          }),
        );
        expect(res.body.id).toEqual(expect.any(Number));
      });
  });

  it('rejects invalid register payloads (POST /api/auth/register)', () => {
    return request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        email: 'not-an-email',
        password: '123',
        firstName: 'Test',
        lastName: 'User',
      })
      .expect(400)
      .expect((res) => {
        expect(res.body.message).toEqual(
          expect.arrayContaining([
            expect.stringContaining('email must be an email'),
            expect.stringContaining(
              'password must be longer than or equal to 6 characters',
            ),
          ]),
        );
      });
  });

  it('rejects duplicate email registration (POST /api/auth/register)', async () => {
    const email = buildEmail();

    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password, firstName: 'Test', lastName: 'User' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password, firstName: 'Test', lastName: 'User' })
      .expect(409);
  });

  it('logs in with valid credentials and sets access_token and refresh_token cookies (POST /api/auth/login)', () => {
    const email = buildEmail();

    return request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password, firstName: 'Test', lastName: 'User' })
      .expect(201)
      .then(() =>
        request(app.getHttpServer())
          .post('/api/auth/login')
          .send({ email, password })
          .expect(201)
          .expect((res) => {
            expect(res.body).toEqual({ message: 'Login successful' });
            const setCookieHeader = asCookieArray(res.headers['set-cookie']);
            expect(setCookieHeader.length).toBeGreaterThan(1);
            expect(
              setCookieHeader.some((cookie) =>
                cookie.includes('access_token='),
              ),
            ).toBe(true);
            expect(
              setCookieHeader.some((cookie) =>
                cookie.includes('refresh_token='),
              ),
            ).toBe(true);
          }),
      );
  });

  it('rejects login with invalid credentials (POST /api/auth/login)', async () => {
    const email = buildEmail();

    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password, firstName: 'Test', lastName: 'User' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: 'wrong-password' })
      .expect(401);
  });

  it('refreshes token successfully with valid refresh token (POST /api/auth/refresh)', async () => {
    const email = buildEmail();
    const agent = request.agent(app.getHttpServer());

    await agent
      .post('/api/auth/register')
      .send({ email, password, firstName: 'Test', lastName: 'User' })
      .expect(201);
    await agent.post('/api/auth/login').send({ email, password }).expect(201);

    const refreshRes = await agent.post('/api/auth/refresh').expect(201);

    expect(refreshRes.body).toEqual({ message: 'Token refreshed' });
    const setCookieHeader = asCookieArray(refreshRes.headers['set-cookie']);
    expect(
      setCookieHeader.some((cookie) => cookie.includes('access_token=')),
    ).toBe(true);
    expect(
      setCookieHeader.some((cookie) => cookie.includes('refresh_token=')),
    ).toBe(true);
  });

  it('rejects refresh when no refresh token cookie is provided (POST /api/auth/refresh)', async () => {
    await request(app.getHttpServer()).post('/api/auth/refresh').expect(401);
  });

  it('rejects refresh when using an already rotated refresh token (POST /api/auth/refresh)', async () => {
    const email = buildEmail();
    const loginRes = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password, firstName: 'Test', lastName: 'User' })
      .expect(201)
      .then(() =>
        request(app.getHttpServer())
          .post('/api/auth/login')
          .send({ email, password })
          .expect(201),
      );

    const cookies = asCookieArray(loginRes.headers['set-cookie']);
    const refreshTokenCookie = cookies.find((c) =>
      c.startsWith('refresh_token='),
    );
    expect(refreshTokenCookie).toBeDefined();

    // First refresh using the original cookie should succeed
    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', [refreshTokenCookie!])
      .expect(201);

    // Second refresh using the same OLD refresh token cookie should fail (token rotation)
    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', [refreshTokenCookie!])
      .expect(401);
  });

  it('returns profile for authenticated user (GET /api/auth/profile)', async () => {
    const email = buildEmail();
    const agent = request.agent(app.getHttpServer());

    await agent
      .post('/api/auth/register')
      .send({ email, password, firstName: 'Test', lastName: 'User' })
      .expect(201);
    await agent.post('/api/auth/login').send({ email, password }).expect(201);
    const csrfToken = await getCsrfToken(agent);

    await agent
      .get('/api/auth/profile')
      .set('x-csrf-token', csrfToken)
      .expect(200)
      .expect((res) => {
        expect(res.body).toEqual(
          expect.objectContaining({
            email,
            roles: ['STUDENT'],
          }),
        );
      });
  });

  it('rejects profile when not authenticated (GET /api/auth/profile)', async () => {
    const agent = request.agent(app.getHttpServer());
    const csrfToken = await getCsrfToken(agent);

    await agent
      .get('/api/auth/profile')
      .set('x-csrf-token', csrfToken)
      .expect(401);
  });

  it('logs out authenticated user and clears cookies (POST /api/auth/logout)', async () => {
    const email = buildEmail();
    const agent = request.agent(app.getHttpServer());

    await agent
      .post('/api/auth/register')
      .send({ email, password, firstName: 'Test', lastName: 'User' })
      .expect(201);
    await agent.post('/api/auth/login').send({ email, password }).expect(201);
    const csrfToken = await getCsrfToken(agent);

    await agent
      .post('/api/auth/logout')
      .set('x-csrf-token', csrfToken)
      .expect(201)
      .expect((res) => {
        expect(res.body).toEqual({ message: 'Logged out' });
        const setCookieHeader = asCookieArray(res.headers['set-cookie']);
        expect(setCookieHeader.length).toBeGreaterThan(1);
        expect(
          setCookieHeader.some((cookie) => cookie.includes('access_token=;')),
        ).toBe(true);
        expect(
          setCookieHeader.some((cookie) => cookie.includes('refresh_token=;')),
        ).toBe(true);
      });
  });

  it('rejects logout when not authenticated (POST /api/auth/logout)', async () => {
    const agent = request.agent(app.getHttpServer());
    const csrfToken = await getCsrfToken(agent);

    await agent
      .post('/api/auth/logout')
      .set('x-csrf-token', csrfToken)
      .expect(401);
  });
});
