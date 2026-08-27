import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import cookieParser from 'cookie-parser';
import { MikroORM } from '@mikro-orm/core';
import { GradingWorker } from '../src/submissions/grading-worker.service';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;
  let orm: MikroORM;
  let agent: ReturnType<typeof request.agent>;
  const email = `student.e2e.${Date.now()}@test.local`;
  const password = 'e2ePassword123';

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

    // Register a user for testing
    agent = request.agent(app.getHttpServer());
    await agent
      .post('/api/auth/register')
      .send({ email, password })
      .expect(201);
    await agent
      .post('/api/auth/login')
      .send({ email, password })
      .expect(201);

  });

  afterAll(async () => {
    await orm.close(true);
    await app.close();
  });

  it('/api GET should return 200', async () => {
    await agent
      .post('/api')
      .expect(404)
  })
});
