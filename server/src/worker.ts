import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { GradingWorkerModule } from './grading-worker.module';

/**
 * Grading worker process. Runs autograde jobs from the Redis queue that the API fills,
 * separately from the API so grading can't slow it down or take it down, and so only
 * this process needs access to the Docker socket.
 */
async function bootstrap() {
  const app = await NestFactory.createApplicationContext(GradingWorkerModule);
  // On SIGTERM/SIGINT, let the job in progress finish and close DB/Redis connections
  app.enableShutdownHooks();
  Logger.log('Grading worker started', 'GradingWorker');
}

bootstrap().catch((err) => {
  Logger.error('Grading worker failed to start', err, 'GradingWorker');
  process.exit(1);
});
