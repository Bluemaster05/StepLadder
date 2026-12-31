import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsPositiveId,
  toStrictNumber,
} from '../../common/validation/validationDecorators';
import { GradingStatusEnum } from '../../submissions/enums/gradingStatus.enum';
import { GradingRunTriggerEnum } from '../enums/gradingRunTrigger.enum';
import { GradingRunPhaseEnum } from '../enums/gradingRunPhase.enum';
import { StudentNetworkEnum } from '../../grader-configs/enums/studentNetwork.enum';
import { NetworkAccessEnum } from '../../grader-configs/enums/networkAccess.enum';
import { ActivityStatusEnum } from '../../submissions/activityLog';
import { SubmissionTypeEnum } from '../../submission-type/enums/SubmissionType.enum';

/** Something the activity log saw, with how often. */
export class ActivityEntryDto {
  @ApiProperty({
    description: 'What happened, e.g. a program path or "connect 10.0.0.1:80"',
  })
  detail!: string;

  @ApiProperty({ description: 'The call result, e.g. "0" or "-1 ENOENT"' })
  result!: string;

  @ApiProperty()
  count!: number;
}

export class WorkspaceChangeDto {
  @ApiProperty({ description: 'Path inside the workspace' })
  path!: string;

  @ApiProperty({ enum: ['file', 'dir', 'link'] })
  type!: 'file' | 'dir' | 'link';

  @ApiProperty({ enum: ['created', 'modified', 'deleted'] })
  change!: 'created' | 'modified' | 'deleted';
}

export class ActivitySummaryDto {
  @ApiProperty({ description: 'Calls in the log' })
  totalEvents!: number;

  @ApiProperty({ description: 'Processes and threads started' })
  processesStarted!: number;

  @ApiProperty({ type: [ActivityEntryDto], description: 'Programs run' })
  programs!: ActivityEntryDto[];

  @ApiProperty({ type: [ActivityEntryDto] })
  network!: ActivityEntryDto[];

  @ApiProperty({
    type: [ActivityEntryDto],
    description: 'Deletes, renames, new folders, links',
  })
  fileOperations!: ActivityEntryDto[];

  @ApiProperty({ type: [ActivityEntryDto] })
  permissionChanges!: ActivityEntryDto[];

  @ApiProperty({
    type: [ActivityEntryDto],
    description: 'ptrace, mount, unshare, bpf and similar',
  })
  securityCalls!: ActivityEntryDto[];

  @ApiProperty({
    type: [ActivityEntryDto],
    description: 'Files opened; only when the config records file opens',
  })
  fileOpens!: ActivityEntryDto[];

  @ApiProperty({
    type: [WorkspaceChangeDto],
    description: 'Workspace files created, changed or deleted during the run',
  })
  workspaceChanges!: WorkspaceChangeDto[];

  @ApiProperty({
    type: [String],
    description: "Changed files inside the grader's own folder",
  })
  graderFilesChanged!: string[];

  @ApiProperty({
    description:
      'Some lists were cut short. The raw log may have more syscall detail; workspace changes come from snapshots, not the log, and a TRUNCATED log is incomplete itself',
  })
  incomplete!: boolean;
}

/** One row of the runs table. No logs; see GradingRunDetailDto. */
export class GradingRunListItemDto {
  @ApiProperty({ example: 42 })
  id!: number;

  @ApiProperty({ description: 'Run number within its submission', example: 2 })
  runNumber!: number;

  @ApiProperty({
    enum: GradingRunTriggerEnum,
    enumName: 'GradingRunTriggerEnum',
  })
  trigger!: GradingRunTriggerEnum;

  @ApiProperty({ enum: GradingStatusEnum, enumName: 'GradingStatusEnum' })
  status!: GradingStatusEnum;

  @ApiProperty({ type: String, format: 'date-time' })
  queuedAt!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  startedAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  finishedAt!: string | null;

  @ApiProperty({
    description: 'Time spent queued, or so far if still queued',
    type: Number,
  })
  queueWaitMs!: number;

  @ApiProperty({
    description:
      'Place in the grading queue, across every course: 1 is next. Null unless status is QUEUED.',
    example: 3,
    type: Number,
    nullable: true,
  })
  queuePosition!: number | null;

  @ApiProperty({
    description: 'Time spent grading, or so far if still running',
    type: Number,
    nullable: true,
  })
  durationMs!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  finalScore!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  exitCode!: number | null;

  @ApiProperty()
  timedOut!: boolean;

  @ApiProperty({
    enum: GradingRunPhaseEnum,
    enumName: 'GradingRunPhaseEnum',
    nullable: true,
    description: 'Which part of the run failed',
  })
  phase!: GradingRunPhaseEnum | null;

  @ApiProperty({ type: String, nullable: true })
  errorReason!: string | null;

  @ApiProperty({
    description:
      'True when this run used a grading file that has since been replaced on the step',
  })
  graderChanged!: boolean;

  @ApiProperty({
    description: "Submitted by the course's teacher or a TA",
  })
  isStaffSubmission!: boolean;

  @ApiProperty()
  submissionId!: number;

  @ApiProperty()
  studentId!: number;

  @ApiProperty()
  studentEmail!: string;

  @ApiProperty({ description: "The student's first and last name" })
  studentName!: string;

  @ApiProperty()
  courseId!: number;

  @ApiProperty()
  courseTitle!: string;

  @ApiProperty()
  assignmentId!: number;

  @ApiProperty()
  assignmentTitle!: string;

  @ApiProperty()
  stepId!: number;

  @ApiProperty()
  stepOrder!: number;

  @ApiProperty()
  stepPoints!: number;
}

export class GradingRunListResponseDto {
  @ApiProperty({ type: [GradingRunListItemDto] })
  items!: GradingRunListItemDto[];

  @ApiProperty({
    description: 'Pass as cursor to get the next page; null on the last page',
    type: Number,
    nullable: true,
  })
  nextCursor!: number | null;
}

export class GradingRunStatusCountsDto {
  @ApiProperty() queued!: number;
  @ApiProperty() running!: number;
  @ApiProperty() graded!: number;
  @ApiProperty() error!: number;
  @ApiProperty() total!: number;
}

export class FailingStepDto {
  @ApiProperty() stepId!: number;
  @ApiProperty() stepOrder!: number;
  @ApiProperty() assignmentId!: number;
  @ApiProperty() assignmentTitle!: string;
  @ApiProperty() courseId!: number;
  @ApiProperty() courseTitle!: string;
  @ApiProperty() totalRuns!: number;
  @ApiProperty() failedRuns!: number;

  @ApiProperty({
    description: 'Most common failure reason for this step',
    type: String,
    nullable: true,
  })
  topError!: string | null;
}

/** The latest run of each student's latest attempt, counted by assignment or step. */
export class GradingRunGroupDto {
  @ApiProperty() courseId!: number;
  @ApiProperty() courseTitle!: string;
  @ApiProperty() assignmentId!: number;
  @ApiProperty() assignmentTitle!: string;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Null when grouped by assignment',
  })
  stepId!: number | null;
  @ApiProperty({ type: Number, nullable: true }) stepOrder!: number | null;
  @ApiProperty({ description: 'Queued or running' }) active!: number;
  @ApiProperty() failed!: number;
  @ApiProperty({ description: 'Finished without an error' }) graded!: number;
  @ApiProperty() total!: number;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'When the newest run still going started',
  })
  runningSince!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'When a run last finished',
  })
  lastFinishedAt!: string | null;
}

export class GradingRunsSummaryDto {
  @ApiProperty({ type: GradingRunStatusCountsDto })
  counts!: GradingRunStatusCountsDto;

  @ApiProperty({ type: Number, nullable: true })
  medianQueueWaitMs!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  medianDurationMs!: number | null;

  @ApiProperty({
    type: [FailingStepDto],
    description: 'Steps with failed runs, highest failure rate first (max 5)',
  })
  failingSteps!: FailingStepDto[];
}

export class GradingHealthDto {
  @ApiProperty({
    description:
      'Worker processes connected to the grading queue, or null if Redis could not be reached',
    type: Number,
    nullable: true,
  })
  workersOnline!: number | null;

  @ApiProperty({ description: 'Queued runs in scope' })
  queued!: number;

  @ApiProperty({ description: 'Running runs in scope' })
  running!: number;

  @ApiProperty({
    description: 'When the longest-waiting queued run in scope was queued',
    type: String,
    format: 'date-time',
    nullable: true,
  })
  oldestQueuedAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  serverTime!: string;
}

export class GradingRunSiblingDto {
  @ApiProperty() id!: number;
  @ApiProperty() runNumber!: number;

  @ApiProperty({
    enum: GradingRunTriggerEnum,
    enumName: 'GradingRunTriggerEnum',
  })
  trigger!: GradingRunTriggerEnum;

  @ApiProperty({ enum: GradingStatusEnum, enumName: 'GradingStatusEnum' })
  status!: GradingStatusEnum;

  @ApiProperty({ type: String, format: 'date-time' })
  queuedAt!: string;
}

/** The grader config a run used, as it was when the run started. */
export class GraderConfigSnapshotDto {
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Id of the config (it may since have changed or been deleted)',
  })
  configId!: number | null;

  @ApiProperty() name!: string;
  @ApiProperty() isSystemDefault!: boolean;
  @ApiProperty() image!: string;

  @ApiProperty({ enum: NetworkAccessEnum, enumName: 'NetworkAccessEnum' })
  networkAccess!: NetworkAccessEnum;

  @ApiProperty({ description: 'Time limit the run had, after platform caps' })
  timeoutSeconds!: number;

  @ApiProperty({ description: 'Memory limit the run had, after platform caps' })
  memoryMb!: number;

  @ApiProperty() requestedTimeoutSeconds!: number;
  @ApiProperty() requestedMemoryMb!: number;
  @ApiProperty() inputFilePath!: string;
  @ApiProperty() outputFilePath!: string;
  @ApiProperty({ type: String, nullable: true }) reportFilePath!: string | null;
  @ApiProperty() studentDir!: string;
  @ApiProperty() graderDir!: string;
  @ApiProperty() textAnswerFileName!: string;
  @ApiProperty() command!: string;
  @ApiProperty() workingDir!: string;
  @ApiProperty() unwrapSingleFolder!: boolean;
  @ApiProperty() recordActivity!: boolean;
  @ApiProperty() recordFileOpens!: boolean;

  @ApiPropertyOptional() allowDocker?: boolean;

  @ApiPropertyOptional({ type: String, nullable: true })
  dockerImages?: string | null;

  @ApiPropertyOptional() shareSubmission?: boolean;

  @ApiPropertyOptional({
    enum: StudentNetworkEnum,
    enumName: 'StudentNetworkEnum',
  })
  studentNetwork?: StudentNetworkEnum;

  @ApiPropertyOptional() studentMemoryMb?: number;

  @ApiPropertyOptional({ type: String, nullable: true })
  setupCommand?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  buildCommand?: string | null;
}

export class GradingRunDetailDto extends GradingRunListItemDto {
  @ApiProperty({ type: String, nullable: true })
  requestedByEmail!: string | null;

  @ApiProperty({ type: String, nullable: true })
  requestedByName!: string | null;

  @ApiProperty({ type: String, nullable: true })
  jobId!: string | null;

  @ApiProperty({ type: String, nullable: true })
  workerId!: string | null;

  @ApiProperty({ type: String, nullable: true })
  image!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "The Docker image the run used: the platform image, or one built from the config's setup or build command",
  })
  imageTag!: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'The setup or grader image build behind imageTag, if any',
  })
  imageBuildId!: number | null;

  @ApiProperty({ type: String, nullable: true })
  graderFileName!: string | null;

  @ApiProperty({
    description: 'The grading file this run used can still be downloaded',
  })
  graderFileAvailable!: boolean;

  @ApiProperty({
    description: "The student's uploaded zip can be downloaded",
  })
  submissionFileAvailable!: boolean;

  @ApiProperty({
    description: 'What the student submitted, for text steps',
    type: String,
    nullable: true,
  })
  submissionText!: string | null;

  @ApiProperty({
    description: 'Score as the grader reported it, before capping',
    type: Number,
    nullable: true,
  })
  reportedScore!: number | null;

  @ApiProperty({ type: String, nullable: true })
  feedbackHtml!: string | null;

  @ApiProperty({
    description: 'Contents of out/out.json',
    type: String,
    nullable: true,
  })
  rawOutput!: string | null;

  @ApiProperty({ type: String, nullable: true })
  errorDetail!: string | null;

  @ApiProperty({ type: String, nullable: true })
  stdout!: string | null;

  @ApiProperty()
  stdoutTruncated!: boolean;

  @ApiProperty({ type: String, nullable: true })
  stderr!: string | null;

  @ApiProperty()
  stderrTruncated!: boolean;

  @ApiProperty({
    description:
      "Contents of the config's report file, if the grader wrote one",
    type: String,
    nullable: true,
  })
  report!: string | null;

  @ApiProperty()
  reportTruncated!: boolean;

  @ApiProperty({
    enum: ActivityStatusEnum,
    enumName: 'ActivityStatusEnum',
    description:
      'Whether an activity log was recorded. NOT_REQUESTED when the config does not record one, or the grader never started',
  })
  activityStatus!: ActivityStatusEnum;

  @ApiProperty({
    description: 'The saved log can be downloaded from files/activity',
  })
  activityFileAvailable!: boolean;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Size of the saved, gzipped log',
  })
  activityBytes!: number | null;

  @ApiProperty({ type: ActivitySummaryDto, nullable: true })
  activitySummary!: ActivitySummaryDto | null;

  @ApiProperty({
    type: GraderConfigSnapshotDto,
    nullable: true,
    description:
      'The grader config this run used. Only for the course teacher and platform admins; null for TAs and for runs from before configs.',
  })
  configSnapshot!: GraderConfigSnapshotDto | null;

  @ApiProperty({
    description: 'The submission ran in a container of its own',
  })
  isolated!: boolean;

  @ApiProperty({
    description:
      "Re-running is allowed: the step is autograded and the run's submission is graded or failed (not being graded)",
  })
  canRerun!: boolean;

  @ApiProperty({
    type: [GradingRunSiblingDto],
    description: 'All runs of this submission, newest first',
  })
  submissionRuns!: GradingRunSiblingDto[];
}

/** Another submission the same student made on the same step. */
export class SubmissionAttemptDto {
  @ApiProperty() id!: number;

  @ApiProperty({ description: 'Which submission this was on the step, from 1' })
  attemptNumber!: number;

  @ApiProperty({ enum: GradingStatusEnum, enumName: 'GradingStatusEnum' })
  status!: GradingStatusEnum;

  @ApiProperty({ type: Number, nullable: true })
  grade!: number | null;

  @ApiProperty({ type: String, format: 'date-time' })
  submittedAt!: string;
}

/** One submission with all of its grading runs, for teachers and TAs. */
export class SubmissionDetailDto {
  @ApiProperty() id!: number;

  @ApiProperty({ description: 'Which submission this was on the step, from 1' })
  attemptNumber!: number;

  @ApiProperty({ enum: GradingStatusEnum, enumName: 'GradingStatusEnum' })
  status!: GradingStatusEnum;

  @ApiProperty({ type: Number, nullable: true })
  grade!: number | null;

  @ApiProperty({ type: String, nullable: true })
  gradingError!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  submittedAt!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Who graded or checked it off by hand; null when autograded',
  })
  gradedByName!: string | null;

  @ApiProperty({ type: String, nullable: true })
  gradedByEmail!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The feedback the student sees now; null when there is none',
  })
  feedbackHtml!: string | null;

  @ApiProperty()
  isAutograded!: boolean;

  @ApiProperty({ enum: SubmissionTypeEnum, enumName: 'SubmissionTypeEnum' })
  submissionType!: SubmissionTypeEnum;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The answer for text steps, cut off at 64 KiB; null for other step types',
  })
  submissionText!: string | null;

  @ApiProperty({ description: 'The uploaded zip can be downloaded' })
  submissionFileAvailable!: boolean;

  @ApiProperty({
    description:
      'Re-running is allowed: the step is autograded and the submission is graded or failed',
  })
  canRerun!: boolean;

  @ApiProperty({
    description: "Submitted by the course's teacher or a TA",
  })
  isStaffSubmission!: boolean;

  @ApiProperty() studentId!: number;
  @ApiProperty() studentEmail!: string;

  @ApiProperty({ description: "The student's first and last name" })
  studentName!: string;

  @ApiProperty() courseId!: number;
  @ApiProperty() courseTitle!: string;
  @ApiProperty() assignmentId!: number;
  @ApiProperty() assignmentTitle!: string;
  @ApiProperty() stepId!: number;
  @ApiProperty() stepOrder!: number;
  @ApiProperty() stepPoints!: number;

  @ApiProperty({
    type: [GradingRunListItemDto],
    description: 'Every grading run of this submission, newest first',
  })
  runs!: GradingRunListItemDto[];

  @ApiProperty({
    type: [SubmissionAttemptDto],
    description:
      "All of the student's submissions on this step, this one included, oldest first",
  })
  attempts!: SubmissionAttemptDto[];
}

export class RerunLatestDto {
  @ApiProperty({
    description: "Step whose students' latest submissions to grade again",
    example: 2,
  })
  @Transform(toStrictNumber)
  @IsPositiveId()
  stepId!: number;
}

export class RerunSkippedDto {
  @ApiProperty() submissionId!: number;
  @ApiProperty() reason!: string;
}

export class RerunLatestResponseDto {
  @ApiProperty({ description: 'Submissions queued for grading again' })
  requeued!: number;

  @ApiProperty({ type: [RerunSkippedDto] })
  skipped!: RerunSkippedDto[];
}

export class RerunRunResponseDto {
  @ApiProperty({ description: 'The new run, now queued' })
  runId!: number;
}
