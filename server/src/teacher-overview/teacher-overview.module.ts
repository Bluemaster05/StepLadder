import { Module } from '@nestjs/common';
import { AssignmentsModule } from '../assignments/assignments.module';
import { CoursesModule } from '../courses/courses.module';
import { GraderConfigsModule } from '../grader-configs/grader-configs.module';
import { GraderQueueModule } from '../grader-queue/grader-queue.module';
import { GradingRunsModule } from '../grading-runs/grading-runs.module';
import { TeacherOverviewController } from './teacher-overview.controller';
import { TeacherOverviewService } from './teacher-overview.service';

@Module({
  imports: [
    AssignmentsModule,
    CoursesModule,
    GraderConfigsModule,
    GraderQueueModule,
    GradingRunsModule,
  ],
  controllers: [TeacherOverviewController],
  providers: [TeacherOverviewService],
})
export class TeacherOverviewModule {}
