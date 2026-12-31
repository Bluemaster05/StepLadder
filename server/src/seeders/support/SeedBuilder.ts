import { EntityManager } from '@mikro-orm/core';
import { promises as fs } from 'fs';
import path from 'path';
import * as argon2 from 'argon2';
import { StepActivity } from '../../analytics/entities/step-activity.entity';
import { User } from '../../users/entities/user.entity';
import { seedName } from './seedNames';
import { Role } from '../../users/enums/role.enum';
import { Course } from '../../courses/entities/course.entity';
import { CourseMembership } from '../../courses/entities/course-membership.entity';
import { CourseInvite } from '../../courses/entities/course-invite.entity';
import { normalizeEmail } from '../../common/functions/normalizeEmail';
import { CourseMembershipRole } from '../../courses/enums/course-membership-role.enum';
import { Notification } from '../../notifications/entities/notification.entity';
import type { NotificationType } from '../../notifications/notificationTypes';
import { Semester } from '../../courses/enums/semester.enum';
import { BeforeOpenEnum } from '../../assignments/enums/beforeOpen.enum';
import { Assignment } from '../../assignments/entities/assignment.entity';
import { Step } from '../../steps/entities/step.entity';
import { StepCompletionCriterionEnum } from '../../steps/enums/stepCompletionCriterion.enum';
import { StepContentTypeEnum } from '../../steps/enums/stepContentType.enum';
import { meetsStepRequirement } from '../../steps/step-completion.rule';
import { StepProgressionModeEnum } from '../../steps/enums/stepProgressionMode.enum';
import { SubmissionType } from '../../submission-type/entities/submission-type.entity';
import { SubmissionTypeEnum } from '../../submission-type/enums/SubmissionType.enum';
import { GradingType } from '../../grading-type/entities/grading-type.entity';
import { GradingTypeEnum } from '../../grading-type/enums/gradingType.enum';
import { Solution } from '../../submissions/entities/solution.entity';
import { Submission } from '../../submissions/entities/submission.entity';
import { GradingStatusEnum } from '../../submissions/enums/gradingStatus.enum';
import { GradingRun } from '../../grading-runs/entities/grading-run.entity';
import { GradingRunTriggerEnum } from '../../grading-runs/enums/gradingRunTrigger.enum';
import { GraderConfig } from '../../grader-configs/entities/grader-config.entity';
import {
  getPlatformSettings,
  resolveGraderConfig,
} from '../../grader-configs/graderConfigStore';
import {
  getActivityLogsDir,
  getGradingFilesDir,
  getSubmissionsDir,
} from '../../common/functions/storagePaths';
import {
  buildCaseUpload,
  buildGraderZip,
  GRADERS,
  RECORDED_ACTIVITY_DIR,
  rawOutputFor,
  recordingKey,
  RECORDINGS,
  scoreFor,
  SEED_GRADER_CONFIGS,
  type CaseId,
  type GraderId,
  type RecordedResults,
  type RecordedRun,
  type SeedConfigKey,
} from './fixtures';
import { seedGraderCheck } from './seedGraderCheck';
import { seedBase } from '../scenarios/base';

/** Every seeded account uses this password. */
export const SEED_PASSWORD = 'password';
/** Seeded files in storage start with this, so a re-seed can clear the old ones. */
const FILE_PREFIX = 'seed-';
const DAY_MS = 24 * 60 * 60 * 1000;

export interface CourseInput {
  title: string;
  teacher: User;
  sequence?: number;
  semester?: Semester;
  year?: number;
}

export interface AssignmentInput {
  title: string;
  /** Days from now; negative is in the past. Omit for no due date. */
  dueInDays?: number;
  /** Still takes work after the due date. */
  allowLate?: boolean;
  visible?: boolean;
  /** Days from now that it opens to students. Omit to open it straight away. */
  opensInDays?: number;
  /** What students see until then; the whole assignment is hidden unless set. */
  beforeOpen?: BeforeOpenEnum;
  mode?: StepProgressionModeEnum;
}

export interface StepInput {
  points: number;
  html: string;
  /** Rich-text (TipTap) instructions instead of HTML. */
  richText?: boolean;
  submission: SubmissionTypeEnum;
  grading: GradingTypeEnum;
  criterion?: StepCompletionCriterionEnum;
  maxAttempts?: number | null;
  unlockedAttempts?: number;
  minScore?: number;
  maxUploadMb?: number;
  /** Autograded steps: the grader students are graded with now. */
  grader?: GraderId;
  /** Autograded steps that should look like the teacher never uploaded a grader. */
  noGraderFile?: boolean;
}

interface StepMeta {
  grader?: GraderId;
  graderFileName?: string;
  config?: GraderConfig;
}

export interface AutoAttemptOptions {
  daysAgo: number;
  /** The grader this attempt ran with, when it differs from the step's current one. */
  grader?: GraderId;
  /** After the first run, a teacher re-ran grading with the step's current grader. */
  regradedBy?: User;
  regradeDaysAgo?: number;
}

export interface ManualAttemptOptions {
  daysAgo: number;
  /** A text answer, or a case whose zip is uploaded. */
  text?: string;
  file?: CaseId;
  /** Omit to leave it awaiting review. */
  grade?: number;
  feedback?: string;
  gradedBy?: User;
  gradedDaysAgo?: number;
}

export interface NotificationInput {
  title: string;
  body?: string;
  course: Course;
  daysAgo: number;
  isRead?: boolean;
  dueAt?: Date;
  /** Called once the course and assignment have ids */
  link: () => string;
}

/** A tiny TipTap document: one paragraph per string. */
export function tiptap(...paragraphs: string[]): string {
  return JSON.stringify({
    type: 'doc',
    content: paragraphs.map((text) => ({
      type: 'paragraph',
      content: [{ type: 'text', text }],
    })),
  });
}

/**
 * Creates seed entities and the files behind them. Grading results come from
 * seed-data/recorded/ (see fixtures.ts), so seeding needs no worker or Docker.
 */
export class SeedBuilder {
  readonly now = new Date();
  private passwordHash!: string;
  private readonly users = new Map<string, User>();
  private submissionTypes!: Map<SubmissionTypeEnum, SubmissionType>;
  private gradingTypes!: Map<GradingTypeEnum, GradingType>;
  private readonly configs = new Map<string, GraderConfig>();
  private defaultConfig!: GraderConfig;
  private readonly stepMeta = new Map<Step, StepMeta>();
  private readonly stepCounts = new Map<Assignment, number>();
  private readonly courseSteps = new Map<Course, Step[]>();
  private readonly solutions = new Map<string, Solution>();
  private readonly solutionSubmissions = new Map<Solution, Submission[]>();
  private readonly graderFiles = new Map<GraderId, Buffer>();
  private readonly uploads = new Map<
    CaseId,
    { zip: Buffer } | { text: string }
  >();
  private fileCounter = 0;
  private readonly notifications: {
    user: User;
    type: NotificationType;
    input: NotificationInput;
  }[] = [];

  constructor(
    readonly em: EntityManager,
    private readonly recorded: RecordedResults,
  ) {}

  async init() {
    this.passwordHash = await argon2.hash(SEED_PASSWORD);
    const base = await seedBase(this.em);
    this.submissionTypes = base.submissionTypes;
    this.gradingTypes = base.gradingTypes;
    this.defaultConfig = base.defaultConfig;
    await this.clearSeedFiles();
  }

  /** Old seed files would otherwise pile up, as the database they belonged to is gone. */
  private async clearSeedFiles() {
    for (const dir of [
      getGradingFilesDir(),
      getSubmissionsDir(),
      getActivityLogsDir(),
    ]) {
      await fs.mkdir(dir, { recursive: true });
      for (const name of await fs.readdir(dir)) {
        if (name.startsWith(FILE_PREFIX)) {
          await fs.rm(path.join(dir, name), { force: true });
        }
      }
    }
  }

  daysAgo(days: number): Date {
    return new Date(this.now.getTime() - days * DAY_MS);
  }

  // --- People and courses --------------------------------------------------------

  user(email: string, ...roles: Role[]): User {
    const existing = this.users.get(email);
    if (existing) return existing;
    const user = this.em.create(User, {
      email,
      ...seedName(email),
      roles: roles.length > 0 ? roles : [Role.STUDENT],
      hashedPassword: this.passwordHash,
      // Seed accounts are made up, so there is no inbox to verify them from
      emailVerifiedAt: this.now,
    });
    this.users.set(email, user);
    return user;
  }

  students(...emails: string[]): User[] {
    return emails.map((email) => this.user(email));
  }

  course(input: CourseInput): Course {
    return this.em.create(Course, {
      title: input.title,
      teacher: input.teacher,
      sequence_number: input.sequence,
      semester: input.semester,
      year: input.year,
    });
  }

  enroll(
    course: Course,
    users: User[],
    role: CourseMembershipRole = CourseMembershipRole.STUDENT,
  ) {
    for (const user of users) {
      this.em.create(CourseMembership, { course, user, role });
    }
  }

  /** Emails invited to a course with no account yet; signing up with one joins the course. */
  invite(course: Course, emails: string[], invitedBy: User) {
    for (const email of emails) {
      this.em.create(CourseInvite, {
        course,
        email: normalizeEmail(email),
        invitedBy,
      });
    }
  }

  /** A teacher's own copy of one of the seed grader configs. */
  graderConfig(owner: User, key: Exclude<SeedConfigKey, 'default'>) {
    const cacheKey = `${owner.email}:${key}`;
    let config = this.configs.get(cacheKey);
    if (!config) {
      config = this.em.create(GraderConfig, {
        ...SEED_GRADER_CONFIGS[key],
        owner,
      });
      this.configs.set(cacheKey, config);
    }
    return config;
  }

  assignment(course: Course, input: AssignmentInput): Assignment {
    return this.em.create(Assignment, {
      title: input.title,
      course,
      due_date:
        input.dueInDays === undefined
          ? undefined
          : this.daysAgo(-input.dueInDays),
      open_date:
        input.opensInDays === undefined
          ? undefined
          : this.daysAgo(-input.opensInDays),
      beforeOpen: input.beforeOpen ?? BeforeOpenEnum.HIDE_ASSIGNMENT,
      visableToStudents: input.visible ?? true,
      // As if students were already told about it, unless it is still to open
      announcedAt:
        input.visible === false || (input.opensInDays ?? 0) > 0
          ? null
          : this.now,
      allowLateSubmissions: input.allowLate ?? false,
      stepProgressionMode: input.mode ?? StepProgressionModeEnum.FREE,
    });
  }

  async step(assignment: Assignment, input: StepInput): Promise<Step> {
    const order = (this.stepCounts.get(assignment) ?? 0) + 1;
    this.stepCounts.set(assignment, order);
    const meta: StepMeta = { grader: input.grader };
    if (input.grader) {
      const configKey = GRADERS[input.grader].config;
      if (configKey !== 'default') {
        meta.config = this.graderConfig(assignment.course.teacher, configKey);
      }
      if (!input.noGraderFile) {
        meta.graderFileName = await this.saveGraderFile(input.grader);
      }
    }
    const step = this.em.create(Step, {
      assignment,
      order,
      points: input.points,
      ...(input.richText
        ? { step_rich_text: tiptap(input.html) }
        : { step_html: input.html }),
      contentType: input.richText
        ? StepContentTypeEnum.RICH_TEXT
        : StepContentTypeEnum.HTML,
      submissionType: this.submissionTypes.get(input.submission)!,
      gradingType: this.gradingTypes.get(input.grading)!,
      completionCriterion:
        input.criterion ?? StepCompletionCriterionEnum.MANUAL_CHECKOFF,
      max_attempts: input.maxAttempts ?? null,
      min_score: input.minScore ?? null,
      ...(input.unlockedAttempts !== undefined && {
        unlockedAttempts: input.unlockedAttempts,
      }),
      ...(input.maxUploadMb !== undefined && {
        maxUploadMb: input.maxUploadMb,
      }),
      gradingFileName: meta.graderFileName,
      graderConfig: meta.config ?? null,
      buildCommand: input.grader
        ? (GRADERS[input.grader].buildCommand ?? null)
        : null,
    });
    if (input.grader && GRADERS[input.grader].isolated && meta.graderFileName) {
      step.graderCheck = seedGraderCheck({
        graderZip: await this.graderZip(input.grader),
        graderFileName: meta.graderFileName,
        buildCommand: step.buildCommand,
        settings: meta.config ?? this.defaultConfig,
        checkedAt: this.now,
      });
    }
    this.stepMeta.set(step, meta);
    const courseSteps = this.courseSteps.get(assignment.course) ?? [];
    courseSteps.push(step);
    this.courseSteps.set(assignment.course, courseSteps);
    return step;
  }

  /** Steps created for a course, in creation order (assignment by assignment). */
  stepsOf(course: Course): Step[] {
    return this.courseSteps.get(course) ?? [];
  }

  // --- Files ---------------------------------------------------------------------

  private nextFileName(label: string): string {
    this.fileCounter += 1;
    const n = String(this.fileCounter).padStart(4, '0');
    return `${FILE_PREFIX}${n}-${label.replace(/[^a-z0-9]+/gi, '-')}`;
  }

  private async graderZip(grader: GraderId): Promise<Buffer> {
    let zip = this.graderFiles.get(grader);
    if (!zip) {
      zip = await buildGraderZip(grader);
      this.graderFiles.set(grader, zip);
    }
    return zip;
  }

  /** One file per step, like real uploads, so replacing one step's grader leaves others alone. */
  private async saveGraderFile(grader: GraderId): Promise<string> {
    const zip = await this.graderZip(grader);
    const name = `${this.nextFileName(grader)}.zip`;
    await fs.writeFile(path.join(getGradingFilesDir(), name), zip);
    return name;
  }

  private async upload(caseId: CaseId) {
    let upload = this.uploads.get(caseId);
    if (!upload) {
      upload = await buildCaseUpload(caseId);
      this.uploads.set(caseId, upload);
    }
    return upload;
  }

  /** The submission's content: a stored zip's file name, or the text itself. */
  private async submissionContent(caseId: CaseId, owner: User) {
    const upload = await this.upload(caseId);
    if ('text' in upload) return upload.text;
    const name = `${this.nextFileName(`${owner.email.split('@')[0]}-${caseId}`)}.zip`;
    await fs.writeFile(path.join(getSubmissionsDir(), name), upload.zip);
    return name;
  }

  // --- Student work ----------------------------------------------------------------

  private solution(student: User, step: Step): Solution {
    const key = `${student.email}#${this.stepKey(step)}`;
    let solution = this.solutions.get(key);
    if (!solution) {
      solution = this.em.create(Solution, {
        user: student,
        step,
        attempts: 0,
        isComplete: false,
      });
      this.solutions.set(key, solution);
      this.solutionSubmissions.set(solution, []);
    }
    return solution;
  }

  private readonly stepKeys = new Map<Step, number>();
  private stepKey(step: Step): number {
    let key = this.stepKeys.get(step);
    if (key === undefined) {
      key = this.stepKeys.size + 1;
      this.stepKeys.set(step, key);
    }
    return key;
  }

  private addSubmission(solution: Solution, submission: Submission) {
    solution.attempts += 1;
    this.solutionSubmissions.get(solution)!.push(submission);
  }

  recordedRun(grader: GraderId, caseId: CaseId): RecordedRun {
    const run = this.recorded[recordingKey(grader, caseId)];
    if (!run) {
      throw new Error(
        `No recorded result for ${recordingKey(grader, caseId)}. Add it to RECORDINGS in fixtures.ts and run "yarn seed:record".`,
      );
    }
    return run;
  }

  /** Cases with a recorded result for this grader (used to simulate filler students). */
  casesFor(grader: GraderId): CaseId[] {
    return RECORDINGS.filter((r) => r.grader === grader).map((r) => r.case);
  }

  /** The step's grader, if it is autograded and has a grader file. */
  stepGrader(step: Step): GraderId | undefined {
    const meta = this.stepMeta.get(step);
    return meta?.graderFileName ? meta.grader : undefined;
  }

  /** Whether a student can be given this case for this step and reach full points. */
  isFullScore(step: Step, caseId: CaseId): boolean {
    const grader = this.stepGrader(step);
    if (!grader) return false;
    const score = scoreFor(this.recordedRun(grader, caseId), step.points);
    return score !== null && score >= step.points;
  }

  /** An autograded submission whose result replays a recorded grading run. */
  async autoAttempt(
    student: User,
    step: Step,
    caseId: CaseId,
    options: AutoAttemptOptions,
  ): Promise<Submission> {
    const meta = this.stepMeta.get(step);
    if (!meta?.grader || !meta.graderFileName) {
      throw new Error(
        `Step ${step.order} of "${step.assignment.title}" is not autograded with a grader file`,
      );
    }
    const solution = this.solution(student, step);
    const content = await this.submissionContent(caseId, student);
    const queuedAt = this.daysAgo(options.daysAgo);
    const submission = this.em.create(Submission, {
      solution,
      content,
      feedback_html: '',
      // Replaced by the run's outcome below
      status: GradingStatusEnum.QUEUED,
      createdAt: queuedAt,
      updatedAt: queuedAt,
    });
    this.addSubmission(solution, submission);

    const firstGrader = options.grader ?? meta.grader;
    // A grader the step no longer uses gets its own (older) file, as after a re-upload
    const firstFile =
      firstGrader === meta.grader
        ? meta.graderFileName
        : await this.saveGraderFile(firstGrader);
    await this.applyRun(submission, step, {
      runNumber: 1,
      trigger: GradingRunTriggerEnum.SUBMISSION,
      recorded: this.recordedRun(firstGrader, caseId),
      graderFileName: firstFile,
      queuedAt,
    });

    if (options.regradedBy) {
      await this.applyRun(submission, step, {
        runNumber: 2,
        trigger: GradingRunTriggerEnum.REGRADE,
        recorded: this.recordedRun(meta.grader, caseId),
        graderFileName: meta.graderFileName,
        queuedAt: this.daysAgo(options.regradeDaysAgo ?? options.daysAgo / 2),
        requestedBy: options.regradedBy,
      });
    }
    return submission;
  }

  private async applyRun(
    submission: Submission,
    step: Step,
    input: {
      runNumber: number;
      trigger: GradingRunTriggerEnum;
      recorded: RecordedRun;
      graderFileName: string;
      queuedAt: Date;
      requestedBy?: User;
    },
  ) {
    const { recorded } = input;
    const config = this.stepMeta.get(step)?.config ?? this.defaultConfig;
    const startedAt = new Date(input.queuedAt.getTime() + 2_000);
    const finishedAt = new Date(startedAt.getTime() + recorded.durationMs);
    const reported = scoreFor(recorded, step.points);
    const finalScore =
      reported === null ? null : Math.min(reported, step.points);
    const status =
      finalScore === null ? GradingStatusEnum.ERROR : GradingStatusEnum.GRADED;

    let activityFileName: string | null = null;
    if (recorded.activity?.fileName) {
      activityFileName = `${this.nextFileName('run')}.log.gz`;
      await fs.copyFile(
        path.join(RECORDED_ACTIVITY_DIR, recorded.activity.fileName),
        path.join(getActivityLogsDir(), activityFileName),
      );
    }

    this.em.create(GradingRun, {
      submission,
      step,
      runNumber: input.runNumber,
      trigger: input.trigger,
      requestedBy: input.requestedBy ?? null,
      status,
      jobId: null,
      queuedAt: input.queuedAt,
      startedAt,
      finishedAt,
      graderFileName: input.graderFileName,
      image: config.image,
      workerId: 'seed',
      isolated: GRADERS[recorded.grader].isolated ?? false,
      exitCode: recorded.exitCode,
      timedOut: recorded.timedOut,
      reportedScore: reported,
      finalScore,
      feedbackHtml: recorded.result?.feedbackHtml ?? null,
      rawOutput: rawOutputFor(recorded, step.points),
      phase: recorded.phase,
      errorReason: recorded.errorReason,
      errorDetail: recorded.errorDetail,
      stdout: recorded.stdout,
      stdoutTruncated: recorded.stdoutTruncated,
      stderr: recorded.stderr,
      stderrTruncated: recorded.stderrTruncated,
      // Filled in after the flush, once the config has an id
      configSnapshot: null,
      report: recorded.report,
      reportTruncated: recorded.reportTruncated,
      ...(recorded.activity && {
        activityStatus: recorded.activity.status,
        activityFileName,
        activityBytes: recorded.activity.bytes,
        activitySummary: recorded.activity.summary,
      }),
    });

    // The submission mirrors its latest run
    Object.assign(submission, {
      status,
      grade: finalScore,
      feedback_html: recorded.result?.feedbackHtml ?? '',
      gradingError: recorded.errorReason,
      gradingQueuedAt: input.queuedAt,
      gradingStartedAt: startedAt,
      gradingFinishedAt: finishedAt,
    });
  }

  /** A submission a teacher or TA grades by hand (or checks off). */
  async manualAttempt(
    student: User,
    step: Step,
    options: ManualAttemptOptions,
  ): Promise<Submission> {
    const solution = this.solution(student, step);
    const createdAt = this.daysAgo(options.daysAgo);
    const content = options.file
      ? await this.submissionContent(options.file, student)
      : (options.text ?? '');
    const graded = options.grade !== undefined;
    const submission = this.em.create(Submission, {
      solution,
      content,
      grade: graded ? options.grade : null,
      feedback_html: options.feedback ?? '',
      status: graded
        ? GradingStatusEnum.GRADED
        : GradingStatusEnum.AWAITING_REVIEW,
      gradedBy: graded ? (options.gradedBy ?? null) : null,
      gradingFinishedAt: graded
        ? this.daysAgo(options.gradedDaysAgo ?? options.daysAgo)
        : null,
      createdAt,
      updatedAt: createdAt,
    });
    this.addSubmission(solution, submission);
    return submission;
  }

  /** A step with nothing to submit, marked done the way the app does it. */
  markRead(student: User, step: Step, daysAgo: number) {
    const solution = this.solution(student, step);
    const createdAt = this.daysAgo(daysAgo);
    const submission = this.em.create(Submission, {
      solution,
      content: 'Completed',
      grade: step.points,
      feedback_html: '<p>Completed</p>',
      status: GradingStatusEnum.GRADED,
      createdAt,
      updatedAt: createdAt,
    });
    this.addSubmission(solution, submission);
    solution.isComplete = true;
  }

  /** A step with nothing to submit, marked done with the "mark as done" button. */
  markDone(student: User, step: Step, at: Date) {
    const solution = this.solution(student, step);
    solution.attempts = 1;
    solution.isComplete = true;
    solution.completedAt = at;
  }

  /** An autograded text attempt with a made-up result, and no grading run behind it. */
  async gradedAttempt(
    student: User,
    step: Step,
    options: { at: Date; grade?: number; feedback?: string; error?: string },
  ) {
    const solution = this.solution(student, step);
    const { at, error } = options;
    const finishedAt = new Date(at.getTime() + 9_000);
    const submission = this.em.create(Submission, {
      solution,
      content: await this.submissionContent('text-answer/correct', student),
      grade: options.grade ?? null,
      feedback_html: options.feedback ?? '',
      status: error ? GradingStatusEnum.ERROR : GradingStatusEnum.GRADED,
      gradingError: error ?? null,
      gradingQueuedAt: at,
      gradingStartedAt: new Date(at.getTime() + 2_000),
      gradingFinishedAt: finishedAt,
      createdAt: at,
      updatedAt: finishedAt,
    });
    this.addSubmission(solution, submission);
  }

  /** The time a student spent on a step, as their browser would have reported it. */
  trackTime(
    student: User,
    step: Step,
    time: {
      activeMinutes: number;
      reviewMinutes: number;
      openedAt: Date;
      lastActiveAt: Date;
    },
  ) {
    this.em.create(StepActivity, {
      user: student,
      step,
      activeSeconds: Math.round(time.activeMinutes * 60),
      reviewSeconds: Math.round(time.reviewMinutes * 60),
      firstOpenedAt: time.openedAt,
      lastActiveAt: time.lastActiveAt,
    });
  }

  notification(user: User, type: NotificationType, input: NotificationInput) {
    this.notifications.push({ user, type, input });
  }

  // --- Finishing -------------------------------------------------------------------

  /** Same rule as StepCompletionService, applied once everything is created. */
  private evaluateCompletion() {
    for (const [solution, submissions] of this.solutionSubmissions) {
      const step = solution.step;
      if (step.gradingType.type === GradingTypeEnum.NONE) continue;
      const grades = submissions
        .map((s) => s.grade)
        .filter((g): g is number => g !== null && g !== undefined);
      solution.isComplete = meetsStepRequirement(
        step,
        solution.attempts,
        grades,
      );
    }
  }

  async flush() {
    this.evaluateCompletion();
    await this.em.flush();

    // Oldest first, as the list is in the order of their ids
    for (const { user, type, input } of this.notifications.sort(
      (a, b) => b.input.daysAgo - a.input.daysAgo,
    )) {
      const { daysAgo, isRead, link, ...content } = input;
      this.em.create(Notification, {
        ...content,
        user,
        type,
        link: link(),
        createdAt: this.daysAgo(daysAgo),
        readAt: isRead ? this.now : null,
      });
    }

    // Configs have ids now: give each run the snapshot a live run would have saved
    const limits = await getPlatformSettings(this.em);
    const runs = await this.em.find(
      GradingRun,
      { workerId: 'seed', configSnapshot: null },
      { populate: ['submission.solution.step.graderConfig'] },
    );
    for (const run of runs) {
      const config =
        run.submission.solution.step.graderConfig ?? this.defaultConfig;
      run.configSnapshot = resolveGraderConfig(config, limits);
    }
    await this.em.flush();
  }

  summary() {
    return {
      users: this.users.size,
      solutions: this.solutions.size,
      files: this.fileCounter,
    };
  }
}
