import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { SandboxModule } from './sandbox/sandbox.module';
import { DbLogger } from './logging/dbLogger';
import { LogSourceEnum } from './logging/enums/logSource.enum';

/**
 * Sandbox process for the grading playground. Runs lab jobs from their own queue, apart
 * from the grading worker so teachers trying graders never hold up student grading.
 * Needs the Docker socket, like the worker.
 */
async function bootstrap() {
  const app = await NestFactory.createApplicationContext(SandboxModule, {
    bufferLogs: true,
  });
  app.useLogger(new DbLogger(LogSourceEnum.SANDBOX));
  app.enableShutdownHooks();
  Logger.log('Sandbox started', 'Sandbox');
}

bootstrap().catch((err) => {
  Logger.error('Sandbox failed to start', err, 'Sandbox');
  process.exit(1);
});
