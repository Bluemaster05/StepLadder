import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { UsersModule } from './users/users.module';
import { CoursesModule } from './courses/courses.module';
import { AssignmentsModule } from './assignments/assignments.module';
import { StepsModule } from './steps/steps.module';
import { SubmissionTypeModule } from './submission-type/submission-type.module';
import { GradingTypeModule } from './grading-type/grading-type.module';
import { SubmissionsModule } from './submissions/submissions.module';
import { AuthModule } from './auth/auth.module';
import { GradingRunsModule } from './grading-runs/grading-runs.module';
import { GradeOverridesModule } from './grade-overrides/grade-overrides.module';
import { StudentOverridesModule } from './student-overrides/student-overrides.module';
import { GradeExportModule } from './grade-export/grade-export.module';
import { GraderQueueModule } from './grader-queue/grader-queue.module';
import { GraderConfigsModule } from './grader-configs/grader-configs.module';
import { GraderImagesModule } from './grader-images/grader-images.module';
import mikroOrmConfig from './mikro-orm.config';
import { doubleCsrfProtection } from './csrf.config';
import { APP_GUARD } from '@nestjs/core';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { RolesGuard } from './auth/roles.guard';
import { CourseAccessService } from './auth/course-access.service';
import { LoggingModule } from './logging/logging.module';
import { RequestLoggingMiddleware } from './logging/requestLogging.middleware';
import { PerformanceModule } from './performance/performance.module';
import { JobsModule } from './jobs/jobs.module';
import { LabsModule } from './labs/labs.module';
import { StorageModule } from './storage/storage.module';
import { AgentAccessModule } from './agent-access/agent-access.module';
import { HealthController } from './health/health.controller';
import { AppShellModule } from './app-shell/app-shell.module';
import { TeacherOverviewModule } from './teacher-overview/teacher-overview.module';
import { NotificationsModule } from './notifications/notifications.module';
import { TransferModule } from './transfer/transfer.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { UserFeedbackModule } from './user-feedback/user-feedback.module';
import { SimilarityModule } from './similarity/similarity.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MikroOrmModule.forRoot(mikroOrmConfig),
    ScheduleModule.forRoot(),
    UsersModule,
    CoursesModule,
    AssignmentsModule,
    StepsModule,
    SubmissionTypeModule,
    GradingTypeModule,
    SubmissionsModule,
    GradingRunsModule,
    GradeOverridesModule,
    StudentOverridesModule,
    GradeExportModule,
    GraderQueueModule,
    GraderConfigsModule,
    GraderImagesModule,
    AuthModule,
    LoggingModule,
    PerformanceModule,
    JobsModule,
    LabsModule,
    StorageModule,
    AgentAccessModule,
    NotificationsModule,
    TransferModule,
    UserFeedbackModule,
    SimilarityModule,
    AnalyticsModule,
    TeacherOverviewModule,
    AppShellModule,
  ],
  controllers: [AppController, HealthController],
  providers: [
    AppService,
    CourseAccessService,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // First, so requests the CSRF check or auth reject are still logged
    consumer.apply(RequestLoggingMiddleware).forRoutes('{*path}');
    consumer
      .apply(doubleCsrfProtection)
      .exclude(
        'auth/login',
        'auth/register',
        'auth/csrf-token',
        'auth/refresh',
        // Public links from emails: the token in the body is the proof
        'auth/verify-email',
        'auth/forgot-password',
        'auth/reset-password',
        'auth/email-change/confirm',
        // Agents send a bearer token or a one-time link, never cookies
        'mcp',
        'agent-uploads/:code',
      )
      .forRoutes('{*path}');
  }
}
