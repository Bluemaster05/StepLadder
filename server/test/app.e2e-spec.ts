import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import cookieParser from 'cookie-parser';
import { MikroORM } from '@mikro-orm/core';
import { csrf } from './helpers/auth';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;
  let orm: MikroORM;
  let agent: ReturnType<typeof request.agent>;
  const email = `student.e2e.${Date.now()}@test.local`;
  const password = 'e2ePassword123';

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

    // Register a user for testing
    agent = request.agent(app.getHttpServer());
    await agent
      .post('/api/auth/register')
      .send({ email, password, firstName: 'Test', lastName: 'User' })
      .expect(201);
    await agent.post('/api/auth/login').send({ email, password }).expect(201);
  });

  afterAll(async () => {
    await orm.close(true);
    await app.close();
  });

  it('answers GET /api', async () => {
    await agent.get('/api').expect(200);
  });

  it('404s for a route that does not exist', async () => {
    const token = await csrf(agent);
    await agent.post('/api').set('X-CSRF-Token', token).expect(404);
  });

  it('checks for a CSRF token on the bare prefix too', async () => {
    await agent.post('/api').expect(403);
  });
});
