import 'dotenv/config';
import { defineConfig } from '@mikro-orm/postgresql';
import { ReflectMetadataProvider } from '@mikro-orm/decorators/legacy';

import { User } from './users/entities/user.entity';
import { Course } from './courses/entities/course.entity';
import { CourseMembership } from './courses/entities/course-membership.entity';
import { CourseInvite } from './courses/entities/course-invite.entity';
import { CourseVisit } from './courses/entities/course-visit.entity';
import { CourseMute } from './notifications/entities/course-mute.entity';
import { Assignment } from './assignments/entities/assignment.entity';
import { AssignmentAttachment } from './assignments/entities/assignment-attachment.entity';
import { AssignmentGradeOverride } from './grade-overrides/entities/assignment-grade-override.entity';
import { AssignmentDueDateOverride } from './student-overrides/entities/assignment-due-date-override.entity';
import { Step } from './steps/entities/step.entity';
import { SubmissionType } from './submission-type/entities/submission-type.entity';
import { GradingType } from './grading-type/entities/grading-type.entity';
import { Submission } from './submissions/entities/submission.entity';
import { Solution } from './submissions/entities/solution.entity';
import { RefreshToken } from './auth/entities/refresh-token.entity';
import { GradingRun } from './grading-runs/entities/grading-run.entity';
import { GraderConfig } from './grader-configs/entities/grader-config.entity';
import { PlatformSettings } from './grader-configs/entities/platform-settings.entity';
import { AppLog } from './logging/entities/app-log.entity';
import { RequestLog } from './logging/entities/request-log.entity';
import { EndpointLimit } from './performance/entities/endpoint-limit.entity';
import { RequestTiming } from './performance/entities/request-timing.entity';
import { ServerSample } from './performance/entities/server-sample.entity';
import { QueryTimingLogger } from './performance/queryTimingLogger';
import { PlatformJob } from './jobs/entities/platform-job.entity';
import { JobRun } from './jobs/entities/job-run.entity';
import { GraderImageBuild } from './grader-images/entities/grader-image-build.entity';
import { Lab } from './labs/entities/lab.entity';
import { LabSample } from './labs/entities/lab-sample.entity';
import { LabRun } from './labs/entities/lab-run.entity';
import { SandboxSession } from './labs/entities/sandbox-session.entity';
import { ApiToken } from './agent-access/entities/api-token.entity';
import { AgentToolCall } from './agent-access/entities/agent-tool-call.entity';
import { StorageSnapshot } from './storage/entities/storage-snapshot.entity';
import { EmailToken } from './auth/entities/email-token.entity';
import { MailSettings } from './mail/entities/mail-settings.entity';
import { SignUpDomain } from './sign-up/entities/sign-up-domain.entity';
import { NotificationPreference } from './notifications/entities/notification-preference.entity';
import { Notification } from './notifications/entities/notification.entity';
import { NotificationSent } from './notifications/entities/notification-sent.entity';
import { StepActivity } from './analytics/entities/step-activity.entity';
import { UserFeedback } from './user-feedback/entities/user-feedback.entity';
import { SubmissionFingerprint } from './similarity/entities/submission-fingerprint.entity';
import { SimilarityStepState } from './similarity/entities/similarity-step-state.entity';
import { SimilarityFlag } from './similarity/entities/similarity-flag.entity';

export default defineConfig({
  metadataProvider: ReflectMetadataProvider,
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  dbName: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  entities: [
    User,
    Course,
    CourseMembership,
    CourseInvite,
    CourseVisit,
    CourseMute,
    Assignment,
    AssignmentAttachment,
    AssignmentGradeOverride,
    AssignmentDueDateOverride,
    Step,
    SubmissionType,
    GradingType,
    Submission,
    Solution,
    RefreshToken,
    GradingRun,
    GraderConfig,
    PlatformSettings,
    AppLog,
    RequestLog,
    RequestTiming,
    EndpointLimit,
    ServerSample,
    PlatformJob,
    JobRun,
    GraderImageBuild,
    Lab,
    LabSample,
    LabRun,
    SandboxSession,
    ApiToken,
    AgentToolCall,
    StorageSnapshot,
    EmailToken,
    MailSettings,
    SignUpDomain,
    NotificationPreference,
    Notification,
    NotificationSent,
    UserFeedback,
    SubmissionFingerprint,
    SimilarityStepState,
    SimilarityFlag,
    StepActivity,
  ],
  migrations: {
    // Compiled migrations for `node dist/...`, sources when the CLI runs through ts-node
    path: 'dist/src/migrations',
    pathTs: 'src/migrations',
  },
  seeder: {
    path: 'dist/src/seeders',
    pathTs: 'src/seeders',
  },
  // Logs every query, so only in development
  debug: process.env.NODE_ENV === 'develop',
  // Adds up each request's database time, whether or not queries are logged
  loggerFactory: QueryTimingLogger.create,
});
