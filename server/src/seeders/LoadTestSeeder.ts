import type { EntityClass, RequiredEntityData } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { Seeder } from '@mikro-orm/seeder';
import * as argon2 from 'argon2';
import { promises as fs } from 'fs';
import path from 'path';
import { Assignment } from '../assignments/entities/assignment.entity';
import {
  getGradingFilesDir,
  getLabSamplesDir,
} from '../common/functions/storagePaths';
import { CourseMembership } from '../courses/entities/course-membership.entity';
import { Course } from '../courses/entities/course.entity';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { Semester } from '../courses/enums/semester.enum';
import { GraderConfig } from '../grader-configs/entities/grader-config.entity';
import {
  BUILT_IN_GRADER_CONFIG,
  type ApprovedGraderImage,
} from '../grader-configs/graderConfigDefaults';
import {
  type GraderSettings,
  normalizeGraderSettings,
} from '../grader-configs/graderConfigValues';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { LabSample } from '../labs/entities/lab-sample.entity';
import { Lab } from '../labs/entities/lab.entity';
import { LabSampleKindEnum } from '../labs/enums/labSampleKind.enum';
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
import {
  buildCaseUpload,
  buildGraderZip,
  SEED_GRADER_CONFIGS,
} from './support/fixtures';
import { SEED_PASSWORD, tiptap } from './support/SeedBuilder';
import { seedGraderCheck } from './support/seedGraderCheck';
import { zipDirectory } from './support/zip';

/**
 * Accounts, classes and working graders for the k6 load tests (see loadtest/README.md). Adds
 * to what is already seeded; run it once. Every class is the size we expect: 20 students,
 * and three classes per professor.
 *
 *   LOADTEST_COURSES=100 yarn mikro-orm seeder:run --class=LoadTestSeeder
 *
 * load00001@example.com and up are students, 20 to a class in order. loadprof001@ and up are
 * professors, with three classes each. Attempts are unlimited, so runs can be repeated.
 */
const CLASS_SIZE = 20;
const CLASSES_PER_PROFESSOR = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
const CHUNK = 500;

const NODE_24: ApprovedGraderImage = 'node:24-trixie';

/** About what a compiled-language grader costs: several seconds of CPU on two processes. */
export const COMPILE_SETTINGS = {
  ...BUILT_IN_GRADER_CONFIG,
  image: NODE_24,
  timeoutSeconds: 120,
  memoryMb: 512,
};

/** Starts a real database inside the run, as graders that allow Docker usually do. */
const DOCKER_SETTINGS = {
  ...BUILT_IN_GRADER_CONFIG,
  image: NODE_24,
  timeoutSeconds: 180,
  memoryMb: 1024,
  allowDocker: true,
  // Read here and run by Postgres, which has containers of its own
  shareSubmission: true,
  dockerImages: 'postgres:17-alpine',
};

type StepKind = 'read' | 'js' | 'python' | 'compile' | 'docker' | 'checkoff';
type GraderKind = Exclude<StepKind, 'read' | 'checkoff'>;

function isGraded(kind: StepKind): kind is GraderKind {
  return kind !== 'read' && kind !== 'checkoff';
}

export class LoadTestSeeder extends Seeder {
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
    const em = rootEm.fork();
    if (await em.findOne(User, { email: 'load00001@example.com' })) {
      console.log('The load test accounts are already there.');
      return;
    }
    const courseCount = Number(process.env.LOADTEST_COURSES ?? 100);
    const professorCount = Math.ceil(courseCount / CLASSES_PER_PROFESSOR);
    const files = path.resolve(process.env.LOADTEST_DIR ?? '../loadtest');
    const base = await seedBase(em);
    const now = new Date();
    const stamps = { createdAt: now, updatedAt: now };
    const hashedPassword = await argon2.hash(SEED_PASSWORD);

    const person = (email: string, lastName: string, role: Role) => ({
      ...stamps,
      email,
      firstName: 'Load',
      lastName,
      roles: [role],
      hashedPassword,
      emailVerifiedAt: now,
    });
    const professors = await this.insert(
      em,
      User,
      Array.from({ length: professorCount }, (_, i) => {
        const n = String(i + 1).padStart(3, '0');
        return person(`loadprof${n}@example.com`, `Prof ${n}`, Role.TEACHER);
      }),
    );
    const students = await this.insert(
      em,
      User,
      Array.from({ length: courseCount * CLASS_SIZE }, (_, i) => {
        const n = String(i + 1).padStart(5, '0');
        return person(`load${n}@example.com`, `Student ${n}`, Role.STUDENT);
      }),
    );

    // --- Graders ---
    const zips: Record<GraderKind, Buffer> = {
      js: await buildGraderZip('js-warmup'),
      python: await buildGraderZip('py-basics'),
      compile: await zipDirectory(path.join(files, 'graders', 'compile')),
      docker: await zipDirectory(path.join(files, 'graders', 'docker')),
    };
    await fs.mkdir(getGradingFilesDir(), { recursive: true });
    let fileCount = 0;
    const saveGrader = async (kind: GraderKind) => {
      fileCount += 1;
      const name = `loadtest-${kind}-${fileCount}.zip`;
      await fs.writeFile(path.join(getGradingFilesDir(), name), zips[kind]);
      return name;
    };
    const saveConfigs = (
      settings: Omit<
        RequiredEntityData<GraderConfig>,
        'owner' | 'createdAt' | 'updatedAt'
      >,
    ) =>
      this.insert(
        em,
        GraderConfig,
        professors.map((owner) => ({ ...settings, ...stamps, owner })),
      );
    const configIds = {
      python: await saveConfigs({
        ...SEED_GRADER_CONFIGS.python,
        name: 'Python',
      }),
      compile: await saveConfigs({ ...COMPILE_SETTINGS, name: 'Compile (C)' }),
      docker: await saveConfigs({
        ...DOCKER_SETTINGS,
        name: 'Docker + Postgres',
      }),
    };

    // --- Classes ---
    const courseIds = await this.insert(
      em,
      Course,
      Array.from({ length: courseCount }, (_, i) => ({
        ...stamps,
        title: `Load Test ${String(i + 1).padStart(3, '0')}`,
        teacher: professors[Math.floor(i / CLASSES_PER_PROFESSOR)],
        sequence_number: 100 + i,
        semester: Semester.Fall,
        year: 2026,
      })),
    );
    await this.insert(
      em,
      CourseMembership,
      students.map((user, i) => ({
        ...stamps,
        course: courseIds[Math.floor(i / CLASS_SIZE)],
        user,
        role: CourseMembershipRole.STUDENT,
      })),
    );

    const submissionType = (type: SubmissionTypeEnum) =>
      base.submissionTypes.get(type)!.id;
    const gradingType = (type: GradingTypeEnum) =>
      base.gradingTypes.get(type)!.id;
    const paragraph =
      'Read the instructions, write your solution, and upload it as a zip. '.repeat(
        8,
      );

    const settingsOf: Record<GraderKind, GraderSettings> = {
      js: base.defaultConfig,
      python: SEED_GRADER_CONFIGS.python,
      compile: COMPILE_SETTINGS,
      docker: DOCKER_SETTINGS,
    };
    const stepRow = async (
      professor: number,
      assignment: number,
      order: number,
      kind: StepKind,
    ) => {
      const graded = isGraded(kind);
      const gradingFileName = graded ? await saveGrader(kind) : undefined;
      return {
        ...stamps,
        title: kind,
        assignment,
        order,
        points: 10,
        contentType: StepContentTypeEnum.RICH_TEXT,
        step_rich_text: tiptap(paragraph, paragraph),
        submissionType: submissionType(
          graded
            ? SubmissionTypeEnum.FileUpload
            : kind === 'read'
              ? SubmissionTypeEnum.None
              : SubmissionTypeEnum.PlainText,
        ),
        gradingType: gradingType(
          graded
            ? GradingTypeEnum.AUTOGRADE
            : kind === 'read'
              ? GradingTypeEnum.NONE
              : GradingTypeEnum.CHECKOFF,
        ),
        completionCriterion: graded
          ? StepCompletionCriterionEnum.FULL_POINTS
          : StepCompletionCriterionEnum.MANUAL_CHECKOFF,
        gradingFileName,
        graderCheck:
          graded && gradingFileName
            ? seedGraderCheck({
                graderZip: zips[kind],
                graderFileName: gradingFileName,
                settings: settingsOf[kind],
                checkedAt: now,
              })
            : null,
        // js uses the app default
        graderConfig:
          graded && kind !== 'js' ? configIds[kind][professor] : null,
      };
    };

    for (const [c, course] of courseIds.entries()) {
      const p = Math.floor(c / CLASSES_PER_PROFESSOR);
      // The first lab is finished; the second is the one everybody is working on
      const [finished, current] = await this.insert(
        em,
        Assignment,
        ['Lab 1', 'Lab 2'].map((title, i) => ({
          ...stamps,
          title,
          course,
          due_date: new Date(now.getTime() + (i === 0 ? -14 : 30) * DAY_MS),
          allowLateSubmissions: true,
          visableToStudents: true,
          instructions: tiptap(paragraph),
          stepProgressionMode: StepProgressionModeEnum.FREE,
        })),
      );
      const [doneAuto, doneText] = await this.insert(em, Step, [
        await stepRow(p, finished, 1, 'js'),
        await stepRow(p, finished, 2, 'checkoff'),
      ]);
      await this.insert(em, Step, [
        await stepRow(p, current, 1, 'read'),
        await stepRow(p, current, 2, 'js'),
        await stepRow(p, current, 3, 'python'),
        await stepRow(p, current, 4, 'compile'),
        await stepRow(p, current, 5, 'docker'),
        await stepRow(p, current, 6, 'checkoff'),
      ]);

      // Everyone finished the first lab two weeks ago
      const at = new Date(now.getTime() - 15 * DAY_MS);
      const roster = students.slice(c * CLASS_SIZE, (c + 1) * CLASS_SIZE);
      const solutions = await this.insert(
        em,
        Solution,
        roster.flatMap((user) =>
          [doneAuto, doneText].map((step) => ({
            user,
            step,
            attempts: 1,
            isComplete: true,
          })),
        ),
      );
      await this.insert(
        em,
        Submission,
        solutions.map((solution, i) => {
          const auto = i % 2 === 0;
          return {
            solution,
            content: auto ? 'loadtest-missing.zip' : paragraph,
            grade: 10,
            feedback_html: '<p>All tests passed.</p>',
            status: GradingStatusEnum.GRADED,
            gradingQueuedAt: auto ? at : null,
            gradingStartedAt: auto ? at : null,
            gradingFinishedAt: at,
            gradedBy: auto ? null : professors[p],
            createdAt: at,
            updatedAt: at,
          };
        }),
      );
    }

    // --- A playground lab per professor ---
    const upload = await buildCaseUpload('py-basics/perfect');
    if (!('zip' in upload)) throw new Error('py-basics/perfect is not a zip');
    const labGrader = await saveGrader('python');
    const labs = await this.insert(
      em,
      Lab,
      professors.map((owner) => ({
        ...stamps,
        owner,
        name: 'Python playground',
        settings: normalizeGraderSettings(SEED_GRADER_CONFIGS.python),
        graderFileName: labGrader,
        graderOriginalName: 'grader.zip',
      })),
    );
    for (const lab of labs) {
      await fs.mkdir(getLabSamplesDir(lab), { recursive: true });
      await fs.writeFile(
        path.join(getLabSamplesDir(lab), 'sample.zip'),
        upload.zip,
      );
    }
    await this.insert(
      em,
      LabSample,
      labs.map((lab) => ({
        createdAt: now,
        lab,
        name: 'Full marks',
        kind: LabSampleKindEnum.ZIP,
        fileName: 'sample.zip',
        originalName: 'sample.zip',
      })),
    );
    console.log(
      `Added ${students.length} students, ${professors.length} professors and ${courseIds.length} courses for load tests.`,
    );
  }
}
