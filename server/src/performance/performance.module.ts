import { Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { LoggingModule } from '../logging/logging.module';
import { SubmissionsModule } from '../submissions/submissions.module';
import { AdminPerformanceController } from './adminPerformance.controller';
import { AdminPerformanceService } from './adminPerformance.service';
import { RouteControllers } from './routeControllers.service';
import { ServerSampler } from './serverSampler.service';

/**
 * How fast the API is and how busy its server is. Request timings themselves are recorded
 * by the logging module's RequestLoggingMiddleware.
 */
@Module({
  imports: [LoggingModule, DiscoveryModule, SubmissionsModule],
  controllers: [AdminPerformanceController],
  providers: [AdminPerformanceService, RouteControllers, ServerSampler],
})
export class PerformanceModule {}
