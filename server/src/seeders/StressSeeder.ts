import type { EntityClass, RequiredEntityData } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { Seeder } from '@mikro-orm/seeder';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import { AgentToolCall } from '../agent-access/entities/agent-tool-call.entity';
import {
  AssignmentAttachment,
  AttachmentKindEnum,
} from '../assignments/entities/assignment-attachment.entity';
import { Assignment } from '../assignments/entities/assignment.entity';
import { RefreshToken } from '../auth/entities/refresh-token.entity';
import { CourseInvite } from '../courses/entities/course-invite.entity';
import { CourseMembership } from '../courses/entities/course-membership.entity';
import { CourseVisit } from '../courses/entities/course-visit.entity';
import { Course } from '../courses/entities/course.entity';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { Semester } from '../courses/enums/semester.enum';
import { GraderConfig } from '../grader-configs/entities/grader-config.entity';
import {
  getPlatformSettings,
  resolveGraderConfig,
} from '../grader-configs/graderConfigStore';
import { normalizeGraderSettings } from '../grader-configs/graderConfigValues';
import { GradingRun } from '../grading-runs/entities/grading-run.entity';
import { GradingRunPhaseEnum } from '../grading-runs/enums/gradingRunPhase.enum';
import { GradingRunTriggerEnum } from '../grading-runs/enums/gradingRunTrigger.enum';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { LabRun } from '../labs/entities/lab-run.entity';
import { LabSample } from '../labs/entities/lab-sample.entity';
import { Lab } from '../labs/entities/lab.entity';
import { LabSampleKindEnum } from '../labs/enums/labSampleKind.enum';
import { AppLog } from '../logging/entities/app-log.entity';
import { RequestLog } from '../logging/entities/request-log.entity';
import { LogLevelEnum } from '../logging/enums/logLevel.enum';
import { LogSourceEnum } from '../logging/enums/logSource.enum';
import { RequestTiming } from '../performance/entities/request-timing.entity';
import { ServerSample } from '../performance/entities/server-sample.entity';
import {
  FileCategory,
  type FilesSnapshot,
  saveSnapshot,
  StorageSnapshotKind,
} from '../storage/storageSnapshot';
import { Step } from '../steps/entities/step.entity';
import { StepCompletionCriterionEnum } from '../steps/enums/stepCompletionCriterion.enum';
import { StepContentTypeEnum } from '../steps/enums/stepContentType.enum';
import { StepProgressionModeEnum } from '../steps/enums/stepProgressionMode.enum';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import { Solution } from '../submissions/entities/solution.entity';
import { Submission } from '../submissions/entities/submission.entity';
import { GradingStatusEnum } from '../submissions/enums/gradingStatus.enum';
import { User } from '../users/entities/user.entity';
import { Role } from '../users/enums/role.enum';
import { seedBase } from './scenarios/base';
import { SEED_PASSWORD, tiptap } from './support/SeedBuilder';

/**
 * Adds terms of a small university's use on top of what is already seeded, to find
 * endpoints that slow down as data grows. Rows only: uploads have no files behind them.
 *
 *   STRESS_TERMS=10 yarn mikro-orm seeder:run --class=StressSeeder
 *
 * Every term adds 500 students, 30 ordinary courses of 35 students, and 4 courses (one of
 * 200 students) for heavy@example.com, so that account is a teacher with years of courses.
 * heavyta@ is a TA in all of those and heavystudent@ a student in all of them.
 * Logs and timings are spread over the last 30 days, which is how long the app keeps them.
 */
const TERM_DAYS = 120;
const DAY_MS = 24 * 60 * 60 * 1000;
const STUDENTS_PER_TERM = 500;
const COURSES_PER_TERM = 30;
const ASSIGNMENTS = 8;
const CHUNK = 500;
// insertMany skips onCreate, so rows that don't say when they were made get these
const STAMPS = { createdAt: new Date(), updatedAt: new Date() };
const CREATED = { createdAt: STAMPS.createdAt };

const WORDS =
  'the function returned value expected list index error student answer loop array string object test case passed failed because input output check your code again before next step please review spec line number missing return statement type none class method request response server route handler timeout'.split(
    ' ',
  );

export class StressSeeder extends Seeder {
  private state = 97;

  private next() {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private int(max: number) {
    return Math.floor(this.next() * max);
  }

  private pick<T>(items: readonly T[]): T {
    return items[this.int(items.length)];
  }

  private text(chars: number): string {
    let out = '';
    while (out.length < chars) out += `${this.pick(WORDS)} `;
    return out.slice(0, chars);
  }

  private sample<T>(items: readonly T[], count: number): T[] {
    const copy = [...items];
    const n = Math.min(count, copy.length);
    for (let i = 0; i < n; i++) {
      const j = i + this.int(copy.length - i);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy.slice(0, n);
  }

  /** Rows in chunks, in insert order; gives back their ids. */
  private async insert<T extends object>(
    em: EntityManager,
    entity: EntityClass<T>,
    rows: RequiredEntityData<T>[],
  ): Promise<number[]> {
    const ids: number[] = [];
    for (let i = 0; i < rows.length; i += CHUNK) {
      const keys = await em.insertMany(entity, rows.slice(i, i + CHUNK));
      for (const key of keys) ids.push(Number(key));
    }
    return ids;
  }

  async run(rootEm: EntityManager) {
    const terms = Number(process.env.STRESS_TERMS ?? 1);
    const first = Number(process.env.STRESS_FIRST_TERM ?? 0);
    for (let term = first; term < first + terms; term++) {
      const started = Date.now();
      this.state = 97 + term * 7919;
      await this.term(rootEm.fork(), term);
      console.log(
        `Term ${term}: ${Math.round((Date.now() - started) / 1000)}s`,
      );
    }
    await this.storage(rootEm.fork());
  }

  /** What the storage page would have measured, since these rows have no files or images. */
  private async storage(em: EntityManager) {
    const users = await em.find(User, {}, { fields: ['id'] });
    const courses = await em.find(
      Course,
      {},
      { fields: ['id', 'title', 'teacher'] },
    );
    const teacherOf = new Map(courses.map((c) => [c.id, c.teacher.id]));
    const assignments = await em.find(
      Assignment,
      {},
      { fields: ['id', 'title', 'course'] },
    );
    const labs = await em.find(Lab, {}, { fields: ['id', 'name', 'owner'] });
    const count = { bytes: 1_000_000, files: 1000 };
    const files: FilesSnapshot = {
      storageRoot: '/srv/stepladder/storage',
      disk: null,
      categories: {
        [FileCategory.SUBMISSIONS]: count,
        [FileCategory.GRADING_FILES]: count,
        [FileCategory.LAB_SAMPLES]: count,
        [FileCategory.LAB_RUNS]: count,
        [FileCategory.ACTIVITY_LOGS]: count,
        [FileCategory.ATTACHMENTS]: count,
        [FileCategory.UPLOAD_TMP]: count,
        [FileCategory.OTHER]: count,
      },
      unattributedBytes: 0,
      owned: Object.fromEntries(
        [...new Set(teacherOf.values())].map((id) => [
          id,
          {
            gradingFiles: this.int(1e7),
            labSamples: 0,
            labRuns: 0,
            attachments: 0,
            studentSubmissions: this.int(1e9),
            activityLogs: 0,
          },
        ]),
      ),
      own: Object.fromEntries(
        users.map((user) => [
          user.id,
          {
            submissions: this.int(1e8),
            labSamples: 0,
            attachments: 0,
            activityLogs: 0,
            labRuns: 0,
          },
        ]),
      ),
      labs: labs.map((lab) => ({
        id: lab.id,
        name: lab.name,
        ownerId: lab.owner.id,
        samplesBytes: this.int(1e6),
        runsBytes: this.int(1e8),
        runs: 300,
        oldRuns: 290,
        oldRunsBytes: 1000,
      })),
      courses: courses.map((course) => ({
        id: course.id,
        title: course.title,
        teacherId: course.teacher.id,
        submissionsBytes: this.int(1e9),
        activityLogsBytes: 0,
        attachmentsBytes: 0,
        gradingFilesBytes: 0,
      })),
      assignments: assignments.map((assignment) => ({
        id: assignment.id,
        title: assignment.title,
        courseId: assignment.course.id,
        teacherId: teacherOf.get(assignment.course.id) ?? 0,
        bytes: this.int(1e8),
      })),
    };
    await saveSnapshot(em, StorageSnapshotKind.FILES, files, new Date());
    await saveSnapshot(
      em,
      StorageSnapshotKind.DOCKER,
      {
        rootDir: '/var/lib/docker',
        disk: null,
        layersBytes: 5e9,
        images: Array.from({ length: 60 }, (_, i) => ({
          id: `sha256:${i}`,
          tags: [`stepladder-setup:${i}`],
          sizeBytes: 5e8,
          sharedBytes: 4e8,
          containers: 0,
          createdAt: new Date().toISOString(),
        })),
        buildCache: { entries: 0, bytes: 0, reclaimableBytes: 0 },
        containers: { total: 0, stopped: 0, bytes: 0 },
        lastCleanup: null,
        lastRemoval: null,
        error: null,
      },
      new Date(),
    );
  }

  private async term(em: EntityManager, term: number) {
    const base = await seedBase(em);
    const typeId = (type: SubmissionTypeEnum) =>
      base.submissionTypes.get(type)!.id;
    const gradingId = (type: GradingTypeEnum) =>
      base.gradingTypes.get(type)!.id;
    const snapshot = resolveGraderConfig(
      base.defaultConfig,
      await getPlatformSettings(em),
    );
    const now = Date.now();
    // Term 0 is the current one; higher ones are further in the past
    const termStart = now - (term + 1) * TERM_DAYS * DAY_MS;
    const inTerm = () => new Date(termStart + this.next() * TERM_DAYS * DAY_MS);
    const hashedPassword = await argon2.hash(SEED_PASSWORD);

    // --- People ---
    const person = (
      email: string,
      first: string,
      last: string,
      role: Role,
    ) => ({
      email,
      firstName: first,
      lastName: last,
      roles: [role],
      hashedPassword,
      emailVerifiedAt: new Date(termStart),
      createdAt: new Date(termStart),
      updatedAt: new Date(termStart),
    });
    if (
      term === 0 ||
      !(await em.findOne(User, { email: 'heavy@example.com' }))
    ) {
      await this.insert(em, User, [
        person('heavy@example.com', 'Hedy', 'Heavy', Role.TEACHER),
        person('heavyta@example.com', 'Tate', 'Heavy', Role.STUDENT),
        person('heavystudent@example.com', 'Stu', 'Heavy', Role.STUDENT),
        ...Array.from({ length: 40 }, (_, i) =>
          person(
            `stressteacher${i}@example.com`,
            'Terry',
            `Teach${i}`,
            Role.TEACHER,
          ),
        ),
      ]);
    }
    const idOf = async (email: string) =>
      (await em.findOneOrFail(User, { email }, { fields: ['id'] })).id;
    const heavy = await idOf('heavy@example.com');
    const heavyTa = await idOf('heavyta@example.com');
    const heavyStudent = await idOf('heavystudent@example.com');
    const teachers = (
      await em.find(
        User,
        { email: { $like: 'stressteacher%' } },
        { fields: ['id'], orderBy: { id: 'asc' } },
      )
    ).map((u) => u.id);
    const students = await this.insert(
      em,
      User,
      Array.from({ length: STUDENTS_PER_TERM }, (_, i) =>
        person(
          `stress${term}s${i}@example.com`,
          this.pick(WORDS),
          this.pick(WORDS),
          Role.STUDENT,
        ),
      ),
    );

    // --- Grader configs, builds and labs ---
    const settings = normalizeGraderSettings(base.defaultConfig);
    const heavyConfigs = await this.insert(
      em,
      GraderConfig,
      Array.from({ length: 3 }, (_, i) => ({
        ...STAMPS,
        ...settings,
        name: `Heavy config ${term}.${i}`,
        notes: this.text(500),
        setupCommand: i === 0 ? `pip install pytest==8.${term}` : null,
        owner: heavy,
      })),
    );
    await this.labs(em, heavy, term, settings, snapshot);

    // --- Courses ---
    const courses: { id: number; teacher: number; roster: number[] }[] = [];
    const courseRow = (title: string, teacher: number) => ({
      title,
      teacher,
      sequence_number: 100 + this.int(300),
      semester: this.pick(Object.values(Semester)),
      year: new Date(termStart).getFullYear(),
      createdAt: new Date(termStart),
      updatedAt: new Date(termStart),
      // Most teachers archive old courses; heavy@ never does
      archivedAt: term >= 3 && teacher !== heavy ? new Date() : null,
    });
    const plan = [
      ...[200, 40, 40, 40].map((size, i) => ({
        row: courseRow(`Heavy ${term}.${i} (${size})`, heavy),
        size,
      })),
      ...Array.from({ length: COURSES_PER_TERM }, (_, i) => ({
        row: courseRow(`Stress ${term}.${i}`, teachers[i % teachers.length]),
        size: 35,
      })),
    ];
    const courseIds = await this.insert(
      em,
      Course,
      plan.map((p) => p.row),
    );
    const memberships: RequiredEntityData<CourseMembership>[] = [];
    plan.forEach(({ row, size }, i) => {
      const course = courseIds[i];
      const roster = this.sample(students, size - 1);
      if (row.teacher === heavy) {
        roster.push(heavyStudent);
        memberships.push({
          ...STAMPS,
          course,
          user: heavyTa,
          role: CourseMembershipRole.TEACHING_ASSISTANT,
        });
      }
      for (const user of roster) {
        memberships.push({
          ...STAMPS,
          course,
          user,
          role: CourseMembershipRole.STUDENT,
        });
      }
      courses.push({ id: course, teacher: row.teacher, roster });
    });
    await this.insert(em, CourseMembership, memberships);
    await this.insert(
      em,
      CourseVisit,
      memberships.map(({ user, course }) => ({
        user,
        course,
        visitedAt: inTerm(),
      })),
    );
    await this.insert(
      em,
      CourseInvite,
      Array.from({ length: 100 }, (_, i) => ({
        ...CREATED,
        course: courseIds[0],
        email: `invited${term}x${i}@example.com`,
        invitedBy: heavy,
      })),
    );

    // --- Assignments and steps ---
    const assignmentRows = courses.flatMap((course) =>
      Array.from({ length: ASSIGNMENTS }, (_, i) => ({
        title: `Assignment ${i + 1}`,
        course: course.id,
        due_date: new Date(
          termStart + ((i + 1) / ASSIGNMENTS) * TERM_DAYS * DAY_MS,
        ),
        visableToStudents: true,
        announcedAt: new Date(termStart),
        instructions: tiptap(this.text(1500)),
        stepProgressionMode:
          i % 3 === 0
            ? StepProgressionModeEnum.SEQUENTIAL
            : StepProgressionModeEnum.FREE,
        createdAt: new Date(termStart),
        updatedAt: new Date(termStart),
      })),
    );
    const assignmentIds = await this.insert(em, Assignment, assignmentRows);
    const kinds = [
      [SubmissionTypeEnum.FileUpload, GradingTypeEnum.AUTOGRADE],
      [SubmissionTypeEnum.RichText, GradingTypeEnum.CHECKOFF],
      [SubmissionTypeEnum.FileUpload, GradingTypeEnum.AUTOGRADE],
      [SubmissionTypeEnum.PlainText, GradingTypeEnum.CHECKOFF],
    ] as const;
    const stepRows = assignmentIds.flatMap((assignment, a) =>
      kinds.map(([submission, grading], i) => {
        const auto = grading === GradingTypeEnum.AUTOGRADE;
        const ownedByHeavy =
          courses[Math.floor(a / ASSIGNMENTS)].teacher === heavy;
        return {
          ...STAMPS,
          title: `Step ${i + 1}`,
          assignment,
          order: i + 1,
          points: 10,
          contentType: StepContentTypeEnum.RICH_TEXT,
          step_rich_text: tiptap(this.text(2000)),
          gradingNotes: tiptap(this.text(600)),
          submissionType: typeId(submission),
          gradingType: gradingId(grading),
          completionCriterion: auto
            ? StepCompletionCriterionEnum.FULL_POINTS
            : StepCompletionCriterionEnum.MANUAL_CHECKOFF,
          gradingFileName: auto
            ? `stress-grader-${term}-${a}-${i}.zip`
            : undefined,
          gradingFileSha256: auto ? `${term}${a}${i}`.padStart(64, 'a') : null,
          graderConfig: auto && ownedByHeavy ? this.pick(heavyConfigs) : null,
        };
      }),
    );
    const stepIds = await this.insert(em, Step, stepRows);
    await this.insert(
      em,
      AssignmentAttachment,
      assignmentIds.flatMap((assignment) =>
        Array.from({ length: 4 }, (_, i) => ({
          ...CREATED,
          assignment,
          kind: AttachmentKindEnum.LINK,
          fileName: `Reading ${i + 1}`,
          url: 'https://example.com/reading',
        })),
      ),
    );

    // --- Student work, a course at a time to keep memory flat ---
    for (const [c, course] of courses.entries()) {
      const from = c * ASSIGNMENTS * kinds.length;
      await this.work(
        em.fork(),
        course,
        stepIds.slice(from, from + ASSIGNMENTS * kinds.length),
        term,
        inTerm,
        snapshot,
      );
    }
    await this.activity(em.fork(), [...students, heavyStudent, heavyTa]);
  }

  private async work(
    em: EntityManager,
    course: { teacher: number; roster: number[] },
    steps: number[],
    term: number,
    inTerm: () => Date,
    configSnapshot: RequiredEntityData<GradingRun>['configSnapshot'],
  ) {
    const plans: {
      row: RequiredEntityData<Solution>;
      auto: boolean;
      attempts: number;
      step: number;
    }[] = [];
    for (const user of course.roster) {
      steps.forEach((step, i) => {
        if (this.next() > 0.85) return;
        const attempts = 1 + this.int(3);
        plans.push({
          auto: i % 2 === 0,
          attempts,
          step,
          row: {
            user,
            step,
            attempts,
            isComplete: this.next() < 0.75,
          },
        });
      });
    }
    const solutionIds = await this.insert(
      em,
      Solution,
      plans.map((p) => p.row),
    );

    const submissions: RequiredEntityData<Submission>[] = [];
    const autos: boolean[] = [];
    const stepOf: number[] = [];
    const times: Date[] = [];
    plans.forEach(({ attempts, auto, step }, i) => {
      for (let n = 0; n < attempts; n++) {
        const at = inTerm();
        // The current term still has work waiting, some of it in the grading queue
        const waiting = !auto && this.next() < (term === 0 ? 0.25 : 0.02);
        const queued = auto && term === 0 && this.next() < 0.005;
        const failed = auto && !queued && this.next() < 0.05;
        submissions.push({
          solution: solutionIds[i],
          content: auto
            ? `stress-${term}-${solutionIds[i]}-${n}.zip`
            : i % 2
              ? tiptap(this.text(1500))
              : this.text(800),
          grade: waiting || queued || failed ? null : 4 + this.int(7),
          feedback_html:
            waiting || queued ? '' : `<p>${this.text(auto ? 900 : 300)}</p>`,
          status: waiting
            ? GradingStatusEnum.AWAITING_REVIEW
            : queued
              ? GradingStatusEnum.QUEUED
              : failed
                ? GradingStatusEnum.ERROR
                : GradingStatusEnum.GRADED,
          gradingError: failed ? 'Grader exited with code 1' : null,
          gradingQueuedAt: auto ? at : null,
          gradingStartedAt: auto && !queued ? at : null,
          gradingFinishedAt: waiting || queued ? null : at,
          gradedBy: auto || waiting ? null : course.teacher,
          createdAt: at,
          updatedAt: at,
        });
        autos.push(auto);
        stepOf.push(step);
        times.push(at);
      }
    });
    const submissionIds = await this.insert(em, Submission, submissions);

    const runs: RequiredEntityData<GradingRun>[] = [];
    submissions.forEach((submission, i) => {
      if (!autos[i]) return;
      const status = submission.status;
      const queued = status === GradingStatusEnum.QUEUED;
      const failed = status === GradingStatusEnum.ERROR;
      const queuedAt = times[i];
      runs.push({
        submission: submissionIds[i],
        step: stepOf[i],
        runNumber: 1,
        trigger: GradingRunTriggerEnum.SUBMISSION,
        status,
        queuedAt,
        startedAt: queued ? null : new Date(queuedAt.getTime() + 2000),
        finishedAt: queued ? null : new Date(queuedAt.getTime() + 9000),
        graderFileName: 'stress-grader.zip',
        image: 'node:22',
        workerId: 'stress',
        exitCode: queued ? null : failed ? 1 : 0,
        finalScore: submission.grade ?? null,
        reportedScore: submission.grade ?? null,
        feedbackHtml: submission.feedback_html,
        rawOutput: queued ? null : this.text(900),
        phase: failed ? GradingRunPhaseEnum.RUN : null,
        errorReason: failed ? 'Grader exited with code 1' : null,
        stdout: queued ? null : this.text(2500),
        stderr: failed ? this.text(1200) : null,
        configSnapshot,
      });
    });
    await this.insert(em, GradingRun, runs);
  }

  private async labs(
    em: EntityManager,
    owner: number,
    term: number,
    settings: ReturnType<typeof normalizeGraderSettings>,
    configSnapshot: RequiredEntityData<LabRun>['configSnapshot'],
  ) {
    const labIds = await this.insert(
      em,
      Lab,
      Array.from({ length: 5 }, (_, i) => ({
        ...STAMPS,
        owner,
        name: `Lab ${term}.${i}`,
        settings,
      })),
    );
    for (const lab of labIds) {
      const samples = await this.insert(
        em,
        LabSample,
        Array.from({ length: 10 }, (_, i) => ({
          ...CREATED,
          lab,
          name: `Sample ${i}`,
          kind: LabSampleKindEnum.TEXT,
          textContent: this.text(4000),
          expectedScore: 80,
          sortOrder: i,
        })),
      );
      await this.insert(
        em,
        LabRun,
        Array.from({ length: 300 }, (_, i) => {
          const queuedAt = new Date(Date.now() - this.next() * 60 * DAY_MS);
          return {
            lab,
            sample: samples[i % samples.length],
            status: GradingStatusEnum.GRADED,
            queuedAt,
            startedAt: queuedAt,
            finishedAt: new Date(queuedAt.getTime() + 5000),
            score: this.int(100),
            exitCode: 0,
            feedbackHtml: this.text(1000),
            stdout: this.text(20_000),
            rawOutput: this.text(2000),
            configSnapshot,
            // Only the first run of each lab; the files themselves are added by hand
            checkpoints:
              i === 0
                ? (['before', 'after'] as const).map((name) => ({
                    name,
                    bytes: 1,
                    truncated: false,
                  }))
                : null,
          };
        }),
      );
      await this.insert(
        em,
        AgentToolCall,
        Array.from({ length: 500 }, () => ({
          owner,
          lab,
          tokenName: 'Laptop',
          tool: 'run_lab',
          args: { labId: lab, note: this.text(400) },
          ok: true,
          result: this.text(1500),
          durationMs: this.int(900),
          createdAt: new Date(Date.now() - this.next() * 30 * DAY_MS),
        })),
      );
    }
  }

  /** What use leaves behind whatever the courses are: sessions, logs and timings. */
  private async activity(em: EntityManager, users: number[]) {
    const recent = () => new Date(Date.now() - this.next() * 30 * DAY_MS);
    // One row per half hour a browser is open, and nothing deletes them
    await this.insert(
      em,
      RefreshToken,
      Array.from({ length: 40_000 }, () => {
        const createdAt = recent();
        return {
          user: this.pick(users),
          tokenHash: (randomUUID() + randomUUID()).replaceAll('-', ''),
          expiresAt: new Date(createdAt.getTime() + 7 * DAY_MS),
          isRevoked: this.next() < 0.9,
          createdAt,
        };
      }),
    );
    const routes = [
      '/api/courses',
      '/api/assignments',
      '/api/assignments/:id',
      '/api/steps',
      '/api/steps/progress/:assignmentId',
      '/api/submissions/status',
      '/api/grader-queue',
      '/api/auth/refresh',
      '/api/auth/profile',
    ];
    await this.insert(
      em,
      RequestTiming,
      Array.from({ length: 100_000 }, () => ({
        createdAt: recent(),
        method: 'GET',
        route: this.pick(routes),
        statusCode: this.next() < 0.01 ? 500 : 200,
        durationMs: this.int(200),
        dbMs: this.int(100),
        queryCount: this.int(12),
        flagged: false,
      })),
    );
    const requestIds: string[] = [];
    await this.insert(
      em,
      RequestLog,
      Array.from({ length: 20_000 }, () => {
        const requestId = randomUUID();
        requestIds.push(requestId);
        const route = this.pick(routes);
        return {
          requestId,
          createdAt: recent(),
          method: 'GET',
          path: route,
          route,
          statusCode: this.pick([200, 200, 200, 404, 500]),
          durationMs: this.int(3000),
          dbMs: this.int(100),
          queryCount: this.int(12),
          user: this.pick(users),
          userEmail: `stress${this.int(5000)}@example.com`,
          requestHeaders: { accept: 'application/json', note: this.text(300) },
          responseBody: this.text(800),
          errorCount: this.int(2),
        };
      }),
    );
    await this.insert(
      em,
      AppLog,
      Array.from({ length: 20_000 }, (_, i) => ({
        createdAt: recent(),
        level: this.pick(Object.values(LogLevelEnum)),
        source: this.pick(Object.values(LogSourceEnum)),
        context: 'StressContext',
        message: this.text(200),
        stack: i % 5 === 0 ? this.text(2000) : null,
        requestId: requestIds[i],
        processId: 'stress',
      })),
    );
    await this.insert(
      em,
      ServerSample,
      Array.from({ length: 4300 }, () => ({
        createdAt: recent(),
        processId: 'stress',
        cpuPercent: this.int(100),
        memoryPercent: this.int(100),
        eventLoopDelayMs: this.next() * 20,
        dbPingMs: this.next() * 5,
        gradingRunning: this.int(3),
        gradingQueued: this.int(30),
      })),
    );
  }
}
