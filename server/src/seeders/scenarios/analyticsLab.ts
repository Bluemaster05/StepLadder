import { Assignment } from '../../assignments/entities/assignment.entity';
import { Semester } from '../../courses/enums/semester.enum';
import { GradingTypeEnum } from '../../grading-type/enums/gradingType.enum';
import { Step } from '../../steps/entities/step.entity';
import { StepCompletionCriterionEnum } from '../../steps/enums/stepCompletionCriterion.enum';
import { StepProgressionModeEnum } from '../../steps/enums/stepProgressionMode.enum';
import { SubmissionTypeEnum } from '../../submission-type/enums/SubmissionType.enum';
import { User } from '../../users/entities/user.entity';
import { Role } from '../../users/enums/role.enum';
import { type Random, random } from '../support/random';
import { SeedBuilder } from '../support/SeedBuilder';

const CLASS_SIZE = 44;
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
/** Only one text grader exists, so every step uses it; the seeded grades don't come from it. */
const GRADER = 'text-answer';

interface LabStep {
  title: string;
  points: number;
  /** 0 is a coin flip per check for an average student; higher is harder. */
  difficulty: number;
  /** Typical minutes per attempt. */
  minutes: number;
  /** What the grader checks. None for a step students only read. */
  checks: string[];
  /** Share of attempts whose grading fails. */
  errorRate?: number;
}

interface Lab {
  title: string;
  dueInDays: number;
  mode: StepProgressionModeEnum;
  /** Whether the time on each step was tracked, or has to be estimated. */
  tracked: boolean;
  steps: LabStep[];
}

const LABS: Lab[] = [
  {
    title: 'Shell Basics',
    dueInDays: -24,
    mode: StepProgressionModeEnum.FREE,
    tracked: false,
    steps: [
      {
        title: 'Read the overview',
        points: 5,
        difficulty: 0,
        minutes: 6,
        checks: [],
      },
      {
        title: 'Moving around',
        points: 10,
        difficulty: -3,
        minutes: 8,
        checks: [
          'pwd prints the working directory',
          'cd .. moves up one level',
          'ls -la lists hidden files',
        ],
      },
      {
        title: 'Permissions',
        points: 15,
        difficulty: -0.6,
        minutes: 18,
        checks: [
          'chmod 640 gives the group read access',
          'The script is executable by its owner',
          'umask leaves new files private',
          'Symbolic mode u+x is used once',
        ],
      },
      {
        title: 'Pipes and redirection',
        points: 20,
        difficulty: -0.9,
        minutes: 22,
        checks: [
          'Errors are redirected to errors.log',
          'The pipeline counts unique lines',
          'Output is appended, not overwritten',
          'sort runs before uniq',
          'No temporary files are left behind',
        ],
      },
    ],
  },
  {
    title: 'Text Processing',
    dueInDays: -5,
    mode: StepProgressionModeEnum.FREE,
    tracked: true,
    steps: [
      {
        title: 'Read the brief',
        points: 5,
        difficulty: 0,
        minutes: 7,
        checks: [],
      },
      {
        title: 'Search with grep',
        points: 10,
        difficulty: -3.4,
        minutes: 9,
        checks: [
          'Matches are case-insensitive',
          'Line numbers are printed',
          'Only .log files are searched',
        ],
      },
      {
        title: 'Regular expressions',
        points: 15,
        difficulty: 0.7,
        minutes: 34,
        checks: [
          'Email addresses with a plus sign match',
          'Dates in the wrong order are rejected',
          'The pattern is anchored at both ends',
          'Quoted commas are left alone',
          'Capture groups are named',
        ],
      },
      {
        title: 'Edit streams with sed',
        points: 20,
        difficulty: -0.8,
        minutes: 19,
        checks: [
          'Trailing spaces are removed',
          'Every match on a line is replaced',
          'The original file is unchanged',
          'Blank lines are deleted',
        ],
        errorRate: 0.09,
      },
      {
        title: 'Reports with awk',
        points: 25,
        difficulty: -0.5,
        minutes: 24,
        checks: [
          'Totals are grouped by department',
          'The header row is skipped',
          'Averages have two decimals',
          'Empty departments are listed',
          'Columns line up',
        ],
      },
      {
        title: 'Reflection quiz',
        points: 5,
        difficulty: -4.5,
        minutes: 4,
        checks: ['The answer names one trade-off', 'The answer cites the lab'],
      },
    ],
  },
  {
    title: 'Automation Project',
    dueInDays: 2,
    mode: StepProgressionModeEnum.SEQUENTIAL,
    tracked: true,
    steps: [
      {
        title: 'Plan the script',
        points: 5,
        difficulty: 0,
        minutes: 10,
        checks: [],
      },
      {
        title: 'Parse the arguments',
        points: 15,
        difficulty: -1.6,
        minutes: 16,
        checks: [
          '--help prints the usage',
          'Unknown options exit with 2',
          'A missing file exits with 1',
        ],
      },
      {
        title: 'Back up a folder',
        points: 20,
        difficulty: 0.3,
        minutes: 30,
        checks: [
          'File names with spaces are copied',
          'Symlinks are kept as links',
          'A second run copies only changes',
          'The archive name has the date',
        ],
      },
      {
        title: 'Rotate old backups',
        points: 20,
        difficulty: -0.4,
        minutes: 25,
        checks: [
          'Seven daily backups are kept',
          'The oldest backup is deleted first',
          'A dry run deletes nothing',
        ],
      },
      {
        title: 'Schedule it',
        points: 10,
        difficulty: -1.8,
        minutes: 12,
        checks: ['The cron line runs at 02:00', 'Output goes to the log'],
      },
    ],
  },
];

interface Learner {
  user: User;
  /** Standard deviations from the average. */
  ability: number;
  /** 0 to 1: how early they start, and how unlikely they are to give up. */
  drive: number;
}

/** From the medium profile: a class whose work follows from ability, effort and difficulty. */
export async function seedAnalyticsLab(b: SeedBuilder) {
  const rng = random(8128);
  const course = b.course({
    title: 'Scripting Lab',
    teacher: b.user('dakota@example.com', Role.TEACHER, Role.PLATFORM_ADMIN),
    sequence: 210,
    semester: Semester.Fall,
    year: 2026,
  });
  const learners = Array.from({ length: CLASS_SIZE }, (_, i): Learner => {
    const ability = rng.normal();
    return {
      user: b.user(`lab${String(i + 1).padStart(3, '0')}@example.com`),
      ability,
      drive: Math.min(
        1,
        Math.max(0, 0.55 + ability * 0.12 + rng.normal() * 0.2),
      ),
    };
  });
  b.enroll(
    course,
    learners.map((l) => l.user),
  );

  for (const lab of LABS) {
    const assignment = b.assignment(course, {
      title: lab.title,
      dueInDays: lab.dueInDays,
      mode: lab.mode,
    });
    const steps: Step[] = [];
    for (const input of lab.steps) {
      steps.push(await addStep(b, assignment, input));
    }
    for (const learner of learners) {
      await workThrough(b, rng, lab, steps, learner);
    }
  }
}

async function addStep(b: SeedBuilder, assignment: Assignment, input: LabStep) {
  const isRead = input.checks.length === 0;
  const step = await b.step(assignment, {
    points: input.points,
    html: `<p>${input.title}.</p>`,
    submission: isRead ? SubmissionTypeEnum.None : SubmissionTypeEnum.PlainText,
    grading: isRead ? GradingTypeEnum.NONE : GradingTypeEnum.AUTOGRADE,
    criterion: StepCompletionCriterionEnum.MANUAL_CHECKOFF,
    minScore: isRead ? undefined : Math.ceil(input.points * 0.6),
    grader: isRead ? undefined : GRADER,
  });
  step.title = input.title;
  return step;
}

/** The start of a sitting: mostly evenings, sometimes the afternoon. */
function sittingOn(rng: Random, day: number): number {
  const start = new Date(day);
  const hour = rng.chance(0.7)
    ? 19.5 + rng.normal() * 1.6
    : 14 + rng.normal() * 2;
  start.setHours(0, 0, 0, 0);
  return start.getTime() + Math.min(23, Math.max(8, hour)) * HOUR_MS;
}

async function workThrough(
  b: SeedBuilder,
  rng: Random,
  lab: Lab,
  steps: Step[],
  { user, ability, drive }: Learner,
) {
  const now = b.now.getTime();
  const isOpen = lab.dueInDays > 0;
  if (rng.chance(isOpen ? 0.14 : 0.04)) return;

  const due = now + lab.dueInDays * DAY_MS;
  const lead = 0.4 + drive * 7 * rng.between(0.5, 1.3);
  let clock = sittingOn(rng, due - lead * DAY_MS);

  for (const [index, step] of steps.entries()) {
    const input = lab.steps[index];
    if (index > 0 && rng.chance(0.3)) {
      // Leaves it for another day, or for the last one
      clock = sittingOn(
        rng,
        Math.max(clock + DAY_MS, Math.min(due - DAY_MS / 2, clock + DAY_MS)),
      );
    }
    if (clock > now) return;
    const openedAt = clock;
    const pace = Math.exp(rng.normal() * 0.4 - ability * 0.18);
    let active = 0;
    let best = 0;

    if (input.checks.length === 0) {
      active = input.minutes * pace;
      clock += active * MINUTE_MS;
      if (clock > now) return;
      b.markDone(user, step, new Date(clock));
      if (lab.tracked) {
        b.trackTime(user, step, {
          activeMinutes: active,
          reviewMinutes: rng.chance(0.45) ? rng.between(2, 9) : 0,
          openedAt: new Date(openedAt),
          lastActiveAt: new Date(clock),
        });
      }
      continue;
    }

    const passing = input.points * 0.6;
    for (let attempt = 0; attempt < 9; attempt++) {
      const minutes =
        input.minutes * pace * (attempt === 0 ? 1 : rng.between(0.15, 0.6));
      clock += minutes * rng.between(1, 1.35) * MINUTE_MS;
      if (clock > now) break;
      active += minutes;
      if (rng.chance(input.errorRate ?? 0)) {
        await b.gradedAttempt(user, step, {
          at: new Date(clock),
          error: 'Grading timed out after 20 seconds',
        });
        continue;
      }
      const chance =
        1 /
        (1 +
          Math.exp(
            -(ability * 1.15 - input.difficulty - 0.55 + attempt * 0.28),
          ));
      // Later checks are harder, so a class tends to miss the same ones
      const passed = input.checks.map((_, i) =>
        rng.chance(chance ** (0.4 + (i / input.checks.length) * 1.1)),
      );
      const grade = Math.round(
        (input.points * passed.filter(Boolean).length) / passed.length,
      );
      best = Math.max(best, grade);
      await b.gradedAttempt(user, step, {
        at: new Date(clock),
        grade,
        feedback: `<p>Passed ${passed.filter(Boolean).length} of ${passed.length} checks.</p><ul>${input.checks
          .map((check, i) => `<li>${passed[i] ? '✅' : '❌'} ${check}</li>`)
          .join('')}</ul>`,
      });
      if (grade === input.points) break;
      // Good enough is enough for some, and some give up
      if (best >= passing && rng.chance(0.9 - drive * 0.45)) break;
      if (best < passing && attempt > 1 && rng.chance(0.42 - drive * 0.35))
        break;
    }
    if (lab.tracked && active > 0) {
      b.trackTime(user, step, {
        activeMinutes: active,
        reviewMinutes:
          best >= passing && rng.chance(0.12) ? rng.between(1, 12) : 0,
        openedAt: new Date(openedAt),
        lastActiveAt: new Date(Math.min(clock, now)),
      });
    }
    if (clock > now) return;
    if (best < passing) {
      if (lab.mode === StepProgressionModeEnum.SEQUENTIAL) return;
      if (rng.chance(0.4 - drive * 0.3)) return;
    }
  }
}
