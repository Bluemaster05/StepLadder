import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, Type } from '@nestjs/common';
import { App } from 'supertest/types';
import cookieParser from 'cookie-parser';
import { MikroORM } from '@mikro-orm/core';
import Redis from 'ioredis';
import { AppModule } from '../../src/app.module';
import { GradingQueueService } from '../../src/submissions/grading-queue.service';
import { DbLogger } from '../../src/logging/dbLogger';
import { LogSourceEnum } from '../../src/logging/enums/logSource.enum';
import { LogWriter } from '../../src/logging/logWriter.service';
import { JobRunner } from '../../src/jobs/jobRunner.service';
import { GraderImageQueueService } from '../../src/grader-images/graderImageQueue';
import { LabRunQueueService } from '../../src/labs/lab-run-queue.service';
import { liveOutputKey } from '../../src/labs/liveOutput';
import { getRedisConnection } from '../../src/submissions/redisConnection';
import { applyAgentBodyLimits } from '../../src/agent-access/bodyLimits';
import { SimilarityQueueService } from '../../src/similarity/similarity-queue.service';
import { MailService } from '../../src/mail/mail.service';
import { createValidationPipe } from '../../src/common/validation/validationExceptionFactory';

export interface TestApp {
  app: INestApplication<App>;
  orm: MikroORM;
  close: () => Promise<void>;
}

// Run ids start over with each empty database, but the output streamed by an earlier test
// file's run stays in Redis for a while under the same id
async function clearLiveOutput() {
  const redis = new Redis(getRedisConnection());
  try {
    const keys = await redis.keys(liveOutputKey(0).replace(/0$/, '*'));
    if (keys.length > 0) await redis.del(keys);
  } finally {
    redis.disconnect();
  }
}

// Boots the app the same way main.ts does and gives each test file an empty database.
// `controllers` adds test-only routes, e.g. one that throws
export async function createTestApp(
  options: { controllers?: Type[] } = {},
): Promise<TestApp> {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
    controllers: options.controllers ?? [],
  }).compile();

  const app = moduleFixture.createNestApplication<INestApplication<App>>();
  app.useLogger(new DbLogger(LogSourceEnum.API));
  app.use(cookieParser());
  applyAgentBodyLimits(app);
  app.useGlobalPipes(createValidationPipe());
  app.setGlobalPrefix('api');
  await app.init();

  const orm: MikroORM = app.get<MikroORM>(MikroORM);
  await orm.schema.refresh();
  await clearLiveOutput();
  // The refresh dropped the job rows the runner added at startup
  await app.get(JobRunner).syncJobs();

  const close = async () => {
    // No worker runs in tests, so clear any grading jobs the file queued
    await app.get(GradingQueueService).queue.obliterate({ force: true });
    await app.get(GraderImageQueueService).queue.obliterate({ force: true });
    await app.get(SimilarityQueueService).queue.obliterate({ force: true });
    await app.get(LabRunQueueService).queue.obliterate({ force: true });
    await app.get(MailService).queue.obliterate({ force: true });
    // Save pending logs while the database is still open
    await app.get(LogWriter).flush();
    await orm.close(true);
    await app.close();
  };

  return { app, orm, close };
}
