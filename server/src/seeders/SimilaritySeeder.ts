import { EntityManager } from '@mikro-orm/postgresql';
import { Seeder } from '@mikro-orm/seeder';
import { promises as fs } from 'fs';
import path from 'path';
import { deflateRawSync } from 'zlib';
import { Assignment } from '../assignments/entities/assignment.entity';
import { getSubmissionsDir } from '../common/functions/storagePaths';
import { CourseMembership } from '../courses/entities/course-membership.entity';
import { Course } from '../courses/entities/course.entity';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { Semester } from '../courses/enums/semester.enum';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import {
  DISGUISED,
  HONEST,
  STARTER,
} from '../similarity/engine/__fixtures__/todoApi';
import { Step } from '../steps/entities/step.entity';
import { StepCompletionCriterionEnum } from '../steps/enums/stepCompletionCriterion.enum';
import { StepContentTypeEnum } from '../steps/enums/stepContentType.enum';
import { StepProgressionModeEnum } from '../steps/enums/stepProgressionMode.enum';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import { Solution } from '../submissions/entities/solution.entity';
import { Submission } from '../submissions/entities/submission.entity';
import { GradingStatusEnum } from '../submissions/enums/gradingStatus.enum';
import { disguise, essay, program } from '../test-utils/similarityCorpus';
import { User } from '../users/entities/user.entity';
import { Role } from '../users/enums/role.enum';
import { type BaseData, seedBase } from './scenarios/base';
import { tiptap } from './support/SeedBuilder';
import { createZip } from './support/zip';

const STUDENTS = 250;
const FILE_PREFIX = 'seed-9';
const MB = 1024 * 1024;
const FIRST_NAMES =
  'Ada Ben Cleo Dev Elle Finn Gia Hugo Iris Jude Kira Liam Maya Nico Opal Pia Quinn Remy Sana Theo Uma Vera Wren Xena Yuri'.split(
    ' ',
  );
const LAST_NAMES =
  'Abbott Banerjee Castro Dubois Eriksen Flores Garcia Haddad Ito Jensen'.split(
    ' ',
  );

type Upload = Record<string, string | Buffer>;
/** What one student hands in: files for a zip, a whole file, or a written answer. */
type Work = { zip: Upload } | { raw: Buffer; name: string } | { text: string };

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const js = (source: string): Work => ({ zip: { 'app/server.js': source } });

/** A zip whose directory says 10 bytes for a file that unpacks to 300 MB. */
function zipBomb(): Buffer {
  const packed = deflateRawSync(Buffer.alloc(300 * MB, 'a'));
  const zip = createZip([{ name: 'bomb.js', data: packed }]);
  // createZip deflates again, so build around the stored name and patch the sizes
  const local = Buffer.from(zip.subarray(0, 37));
  const directoryStart = zip.readUInt32LE(zip.length - 6);
  const central = Buffer.from(zip.subarray(directoryStart, zip.length - 22));
  const end = Buffer.from(zip.subarray(zip.length - 22));
  for (const [header, at] of [
    [local, 18],
    [central, 20],
  ] as const) {
    header.writeUInt32LE(packed.length, at);
    header.writeUInt32LE(10, at + 4);
  }
  end.writeUInt32LE(37 + packed.length, 16);
  return Buffer.concat([local, packed, central, end]);
}

interface Scenario {
  assignment: string;
  step: string;
  type: SubmissionTypeEnum;
  work: () => Work[];
}

/** Every shape of class the checks have to cope with; docs/Similarity.md lists what to expect. */
const SCENARIOS: Scenario[] = [
  {
    assignment: 'Todo API',
    step: 'Finish the routes',
    type: SubmissionTypeEnum.FileUpload,
    // Eight independent solutions, a disguised copy, and two exact ones
    work: () =>
      [...HONEST, DISGUISED, HONEST[4], HONEST[4]].map((own) => ({
        zip: {
          'todo-api/server.js': `${STARTER}\n${own}`,
          'todo-api/lib/env.js': program(77, 60),
          'todo-api/package.json': '{ "name": "todo-api" }',
        },
      })),
  },
  {
    assignment: 'Todo API',
    step: 'Explain your design',
    type: SubmissionTypeEnum.RichText,
    work: () =>
      range(30).map((i) => ({
        text: tiptap(
          essay(i === 7 ? 3 : i + 1, 120),
          essay(i === 7 ? 53 : i + 51, 90),
        ),
      })),
  },
  {
    assignment: 'Todo API',
    step: 'Architecture diagram',
    type: SubmissionTypeEnum.File,
    work: () =>
      range(20).map((i) => ({
        // Students 4 and 11 upload the same PDF
        raw: Buffer.from(`%PDF-1.7\0 diagram ${i === 11 ? 4 : i}`),
        name: `diagram-${i}.pdf`,
      })),
  },
  {
    assignment: 'Shared starter code',
    step: '300 lines of starter code, three rings',
    type: SubmissionTypeEnum.FileUpload,
    work: () => {
      const starter = program(900_001, 300);
      return range(STUDENTS).map((i) => {
        // Rings of 12, 5 and 2; everyone else on their own
        const seed = i < 12 ? 1 : i < 17 ? 2 : i < 19 ? 3 : i + 100;
        const source = starter + program(seed, 100);
        return js(i % 3 === 1 ? disguise(source, i) : source);
      });
    },
  },
  {
    assignment: 'Shared starter code',
    step: 'Starter code left as it was',
    type: SubmissionTypeEnum.FileUpload,
    work: () => {
      const starter = program(900_002, 200);
      return range(40).map((i) =>
        js(i < 25 ? starter : starter + program(i, 80)),
      );
    },
  },
  {
    assignment: 'Large class',
    step: 'All different',
    type: SubmissionTypeEnum.FileUpload,
    work: () => range(STUDENTS).map((i) => js(program(i + 5000, 150))),
  },
  {
    assignment: 'Large class',
    step: 'One solution went around (40% of the class)',
    type: SubmissionTypeEnum.FileUpload,
    work: () =>
      range(STUDENTS).map((i) => js(program(i < 100 ? 6000 : i + 6000, 150))),
  },
  {
    assignment: 'Large class',
    step: 'Everyone overlaps with the next',
    type: SubmissionTypeEnum.FileUpload,
    work: () => {
      const parts = range(70).map((i) => program(i + 7000, 40));
      return range(60).map((i) => js(parts.slice(i, i + 8).join('\n')));
    },
  },
  {
    assignment: 'Very large projects',
    step: '8,000 lines in 40 files, one ring of 3',
    type: SubmissionTypeEnum.FileUpload,
    work: () =>
      range(80).map((i) => {
        const base = i < 3 ? 1 : i + 1;
        return {
          zip: Object.fromEntries([
            ...range(40).map((f) => [
              `src/module${f}.js`,
              program(base * 1000 + f, 200),
            ]),
            // Installed packages are left out, however many there are
            ...range(100).map((f) => [
              `node_modules/lib${f}/index.js`,
              program(f + 1, 100),
            ]),
          ]) as Upload,
        };
      }),
  },
  {
    assignment: 'Very large projects',
    step: 'Over every limit',
    type: SubmissionTypeEnum.FileUpload,
    work: () =>
      range(12).map((i) => ({
        zip: Object.fromEntries([
          // 5 MB of text is read; this is 12 MB, and a 3 MB file on top
          ...range(24).map((f) => [
            `big${String(f).padStart(2, '0')}.js`,
            program((i < 2 ? 1 : i) * 100_000 + f, 16_000),
          ]),
          ['data.js', 'x'.repeat(3 * MB)],
        ]) as Upload,
      })),
  },
  {
    assignment: 'Edge cases',
    step: 'Damaged, empty and hostile uploads',
    type: SubmissionTypeEnum.FileUpload,
    work: () => [
      { raw: Buffer.from('this is not a zip'), name: 'a.zip' },
      { raw: Buffer.alloc(0), name: 'b.zip' },
      { raw: createZip([]), name: 'c.zip' },
      { raw: createZip([]), name: 'd.zip' },
      { raw: zipBomb(), name: 'bomb.zip' },
      {
        raw: createZip([
          { name: 'a.js', data: Buffer.from(program(1, 50)) },
        ]).subarray(0, 300),
        name: 'cut-short.zip',
      },
      { zip: { 'image.png': Buffer.from([1, 0, 2, 0]) } },
      {
        zip: Object.fromEntries(
          range(5000).map((f) => [`f/${f}.js`, `let a = ${f};`]),
        ),
      },
      { zip: { 'one-line.js': 'x=[' + '1,'.repeat(400_000) + '];' } },
      { zip: { '../../escape.js': program(2, 60) } },
      js(program(3, 60)),
      js(program(3, 60)),
    ],
  },
  {
    assignment: 'Edge cases',
    step: 'One-word answers',
    type: SubmissionTypeEnum.PlainText,
    work: () => range(60).map((i) => ({ text: i % 3 === 0 ? '42' : 'O(n)' })),
  },
];

/**
 * Adds a "Similarity Lab" course to a seeded database (small or larger), with one step per
 * class shape, to try similarity checks on and to time them:
 *
 *   yarn mikro-orm seeder:run --class=SimilaritySeeder
 *
 * The teacher is dakota@example.com and the TA ta@example.com. Nothing is compared yet: with
 * the worker running, press "Check now" on an assignment's similarity page.
 */
export class SimilaritySeeder extends Seeder {
  private fileCount = 0;

  async run(em: EntityManager) {
    const teacher = await em.findOneOrFail(User, {
      email: 'dakota@example.com',
    });
    const ta = await em.findOneOrFail(User, { email: 'ta@example.com' });
    const base = await seedBase(em);
    const course = em.create(Course, {
      title: 'Similarity Lab',
      sequence_number: 999,
      semester: Semester.Fall,
      year: 2026,
      teacher,
    });
    em.create(CourseMembership, {
      course,
      user: ta,
      role: CourseMembershipRole.TEACHING_ASSISTANT,
    });
    const students = range(STUDENTS).map((i) => {
      const user = em.create(User, {
        email: `similar${String(i + 1).padStart(3, '0')}@example.com`,
        firstName: FIRST_NAMES[i % FIRST_NAMES.length],
        lastName: LAST_NAMES[Math.floor(i / FIRST_NAMES.length)],
        hashedPassword: teacher.hashedPassword,
        roles: [Role.STUDENT],
        emailVerifiedAt: new Date(),
      });
      em.create(CourseMembership, {
        course,
        user,
        role: CourseMembershipRole.STUDENT,
      });
      return user;
    });
    await em.flush();
    await fs.mkdir(getSubmissionsDir(), { recursive: true });

    const assignments = new Map<string, Assignment>();
    for (const [order, scenario] of SCENARIOS.entries()) {
      const started = Date.now();
      let assignment = assignments.get(scenario.assignment);
      if (!assignment) {
        assignment = em.create(Assignment, {
          title: scenario.assignment,
          course,
          visableToStudents: true,
          announcedAt: new Date(),
          stepProgressionMode: StepProgressionModeEnum.FREE,
        });
        assignments.set(scenario.assignment, assignment);
      }
      const step = this.step(em, assignment, scenario, order + 1, base);
      await em.flush();
      const count = await this.submissions(em, step, scenario, students);
      console.log(
        `Step ${step.id}: ${scenario.assignment} / ${scenario.step} (${count} submissions, ${Date.now() - started} ms)`,
      );
    }
  }

  private step(
    em: EntityManager,
    assignment: Assignment,
    { step, type }: Scenario,
    order: number,
    { submissionTypes, gradingTypes }: BaseData,
  ): Step {
    return em.create(Step, {
      title: step,
      assignment,
      order,
      points: 10,
      contentType: StepContentTypeEnum.HTML,
      step_html: `<p>${step}</p>`,
      submissionType: submissionTypes.get(type)!,
      gradingType: gradingTypes.get(GradingTypeEnum.CHECKOFF)!,
      completionCriterion: StepCompletionCriterionEnum.MANUAL_CHECKOFF,
    });
  }

  private async submissions(
    em: EntityManager,
    step: Step,
    scenario: Scenario,
    students: User[],
  ): Promise<number> {
    const work = scenario.work();
    for (const [i, item] of work.entries()) {
      const content = await this.store(item);
      // Copies come in later than what they were copied from
      const createdAt = new Date(Date.now() - (work.length - i) * 7 * 60_000);
      const solution = em.create(Solution, {
        user: students[i],
        step,
        attempts: 1,
        isComplete: false,
      });
      em.create(Submission, {
        solution,
        content,
        feedback_html: '',
        status: GradingStatusEnum.AWAITING_REVIEW,
        createdAt,
        updatedAt: createdAt,
      });
    }
    await em.flush();
    return work.length;
  }

  /** What the submission's content is: the answer itself, or the stored file's name. */
  private async store(work: Work): Promise<string> {
    if ('text' in work) return work.text;
    this.fileCount++;
    const number = `${FILE_PREFIX}${String(this.fileCount).padStart(5, '0')}`;
    const isZip = 'zip' in work || work.name.endsWith('.zip');
    const name = isZip
      ? `${number}-similarity.zip`
      : `9_9_${this.fileCount}__${work.name}`;
    const data =
      'zip' in work
        ? createZip(
            Object.entries(work.zip).map(([file, text]) => ({
              name: file,
              data: Buffer.from(text),
            })),
          )
        : work.raw;
    await fs.writeFile(path.join(getSubmissionsDir(), name), data);
    return name;
  }
}
