import { Module } from '@nestjs/common';
import { AssignmentsModule } from '../assignments/assignments.module';
import { CoursesModule } from '../courses/courses.module';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { AnalyticsDataService } from './analyticsData.service';

@Module({
  imports: [AssignmentsModule, CoursesModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsService, AnalyticsDataService],
})
export class AnalyticsModule {}
