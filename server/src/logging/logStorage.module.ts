import { Module } from '@nestjs/common';
import { LogWriter } from './logWriter.service';

/** Saves logs to the database. Used by both the API and the grading worker. */
@Module({
  providers: [LogWriter],
  exports: [LogWriter],
})
export class LogStorageModule {}
