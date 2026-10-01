import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { App } from 'supertest/types';
import cookieParser from 'cookie-parser';
import { MikroORM } from '@mikro-orm/core';
import { AppModule } from '../../src/app.module';
import { GradingQueueService } from '../../src/submissions/grading-queue.service';

export interface TestApp {
  app: INestApplication<App>;
  orm: MikroORM;
  close: () => Promise<void>;
}

// Boots the app the same way main.ts does and gives each test file an empty database
export async function createTestApp(): Promise<TestApp> {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleFixture.createNestApplication<INestApplication<App>>();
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

  const orm: MikroORM = app.get<MikroORM>(MikroORM);
  await orm.schema.refresh();

  const close = async () => {
    // No worker runs in tests, so clear any grading jobs the file queued
    await app.get(GradingQueueService).queue.obliterate({ force: true });
    await orm.close(true);
    await app.close();
  };

  return { app, orm, close };
}
