import { Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { LogStorageModule } from './logStorage.module';
import { AdminLogsController } from './adminLogs.controller';
import { AdminLogsService } from './adminLogs.service';
import { LoggingSettingsService } from './loggingSettings.service';
import { AllExceptionsFilter } from './allExceptions.filter';
import { ResponseCaptureInterceptor } from './responseCapture.interceptor';
import { RequestLoggingMiddleware } from './requestLogging.middleware';

/**
 * The API's logging: the request log, error capture for failed requests, and the
 * platform admin endpoints for reading logs. AppModule applies RequestLoggingMiddleware,
 * so it runs before the other middleware.
 */
@Module({
  imports: [LogStorageModule],
  controllers: [AdminLogsController],
  providers: [
    AdminLogsService,
    LoggingSettingsService,
    RequestLoggingMiddleware,
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseCaptureInterceptor },
  ],
  exports: [LogStorageModule, LoggingSettingsService],
})
export class LoggingModule {}
