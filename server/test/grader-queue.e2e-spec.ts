import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, anonymous, loginAs } from './helpers/auth';
import {
  enroll,
  LookupTypes,
  seedAssignment,
  seedCourse,
  seedLookupTypes,
  seedSolution,
  seedStep,
  seedSubmission,
  seedUser,
} from './helpers/factories';
import { Assignment } from '../src/assignments/entities/assignment.entity';
import { Course } from '../src/courses/entities/course.entity';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import { GradingType } from '../src/grading-type/entities/grading-type.entity';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { GradingRun } from '../src/grading-runs/entities/grading-run.entity';
import { GradingRunTriggerEnum } from '../src/grading-runs/enums/gradingRunTrigger.enum';
import { CourseMembership } from '../src/courses/entities/course-membership.entity';
import { Step } from '../src/steps/entities/step.entity';
import { SubmissionType } from '../src/submission-type/entities/submission-type.entity';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { Solution } from '../src/submissions/entities/solution.entity';
import { GradingStatusEnum } from '../src/submissions/enums/gradingStatus.enum';
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';

interface Row {
  solutionId: number;
  stepId: number;
  studentId: number;
  studentName: string;
  isStaffSubmission: boolean;
  attemptCount: number;
  latest: {
    id: number;
    grade: number | null;
    status: string;
    createdAt: string;
  };
}
interface Page {
  items: Row[];
  nextCursor: string | null;
  totals: { needsGrading: number; graded: number };
}

// The lists that replaced loading every submission and account: the grading queue and its
// counts, progress summaries, grading run groups and the student search
describe('Paged staff lists (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let types: LookupTypes;
  let teacher: Agent;
  let ta: Agent;
  let student: Agent;
  let otherTeacher: Agent;

  let course: Course;
  let archived: Course;
  let students: User[];
  let removed: User;
  let steps: Step[];
  let draftStep: Step;
  let assignmentId: number;
  let archivedAssignmentId: number;
  let retried: Solution;

  const get = async <T>(agent: Agent, url: string): Promise<T> =>
    (await agent.get(url).expect(200)).body as T;
  const page = (agent: Agent, query = '') =>
    get<Page>(agent, `/api/grader-queue${query}`);

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    const em = ctx.orm.em.fork();
    types = await seedLookupTypes(em);
    const manual = {
      gradingType: types.grading[GradingTypeEnum.CHECKOFF],
      submissionType: types.submission[SubmissionTypeEnum.PlainText],
    };

    const teacherUser = await seedUser(em, Role.TEACHER);
    const otherUser = await seedUser(em, Role.TEACHER, 'other');
    const taUser = await seedUser(em, Role.STUDENT, 'ta');
    removed = await seedUser(em, Role.STUDENT, 'removed');
    students = [];
    for (const [firstName, lastName] of [
      ['Ada', 'Adams'],
      ['Ben', 'Baker'],
      ['Cal', 'Clark'],
      ['Dee', 'Davis'],
      ['Eli', '100% Real'],
    ]) {
      students.push(
        await seedUser(em, Role.STUDENT, firstName.toLowerCase(), {
          firstName,
          lastName,
        }),
      );
    }

    course = await seedCourse(em, teacherUser, 'Queue Course');
    archived = await seedCourse(em, teacherUser, 'Old Course');
    archived.archivedAt = new Date();
    await seedCourse(em, otherUser, 'Other Course');
    await enroll(em, course, taUser, CourseMembershipRole.TEACHING_ASSISTANT);
    for (const user of students) await enroll(em, course, user);
    await enroll(em, archived, students[0]);

    const assignment = await seedAssignment(em, course);
    assignmentId = assignment.id;
    steps = [
      await seedStep(em, assignment, manual, { order: 1, title: 'First' }),
      await seedStep(em, assignment, manual, { order: 2, title: 'Second' }),
    ];
    draftStep = await seedStep(em, assignment, manual, {
      order: 3,
      isDraft: true,
    });

    // Everyone is waiting on step 1. Ada was graded, then tried again
    for (const user of students) {
      const solution = await seedSolution(em, user, steps[0], { attempts: 1 });
      if (user === students[0]) {
        retried = solution;
        await seedSubmission(em, solution, {
          content: 'first try',
          grade: 4,
          status: GradingStatusEnum.GRADED,
          feedback_html: '<p>Close</p>',
        });
      }
      await seedSubmission(em, solution, { content: `by ${user.firstName}` });
    }
    // Ben finished step 2
    await seedSubmission(
      em,
      await seedSolution(em, students[1], steps[1], { attempts: 1 }),
      { grade: 10, status: GradingStatusEnum.GRADED },
    );
    // Someone who left the course, and work in an archived course
    await seedSubmission(em, await seedSolution(em, removed, steps[0]));
    const oldAssignment = await seedAssignment(em, archived);
    archivedAssignmentId = oldAssignment.id;
    await seedSubmission(
      em,
      await seedSolution(
        em,
        students[0],
        await seedStep(em, oldAssignment, manual),
      ),
    );
    await em.flush();

    teacher = await loginAs(app, teacherUser.email);
    otherTeacher = await loginAs(app, otherUser.email);
    ta = await loginAs(app, taUser.email);
    student = await loginAs(app, students[0].email);
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe('GET /api/grader-queue', () => {
    it('lists one row per student and step whose latest attempt has no grade', async () => {
      const { items, totals } = await page(teacher);
      expect(totals).toEqual({ needsGrading: 5, graded: 1 });
      expect(new Set(items.map((row) => row.studentId))).toEqual(
        new Set(students.map((user) => user.id)),
      );
      const ada = items.find((row) => row.solutionId === retried.id);
      expect(ada?.attemptCount).toBe(2);
      expect(ada?.latest.grade).toBeNull();
      expect(JSON.stringify(items)).not.toContain('by Ada');
    });

    it('marks work a teacher or TA handed in to try a step', async () => {
      const em = ctx.orm.em.fork();
      const { user } = await em.findOneOrFail(CourseMembership, {
        course: course.id,
        role: CourseMembershipRole.TEACHING_ASSISTANT,
      });
      const tryout = await seedSolution(
        em,
        em.getReference(User, user.id),
        em.getReference(Step, steps[1].id),
      );
      const submission = await seedSubmission(em, tryout);
      try {
        const { items } = await page(teacher);
        expect(
          items.filter((row) => row.isStaffSubmission).map((r) => r.studentId),
        ).toEqual([user.id]);
      } finally {
        await em.remove([submission, tryout]).flush();
      }
    });

    it.each(['recent', 'waiting', 'assignment', 'step'])(
      'pages through every row once when sorted by %s',
      async (sort) => {
        const seen: number[] = [];
        let cursor: string | null = null;
        do {
          const { items, nextCursor }: Page = await page(
            teacher,
            `?sort=${sort}&limit=2${cursor ? `&cursor=${cursor}` : ''}`,
          );
          seen.push(...items.map((row) => row.solutionId));
          cursor = nextCursor;
        } while (cursor);
        expect(seen).toHaveLength(5);
        expect(new Set(seen).size).toBe(5);
      },
    );

    it('puts the oldest submission first when sorted by waiting', async () => {
      const newest = await page(teacher);
      const waiting = await page(teacher, '?sort=waiting');
      expect(waiting.items.map((row) => row.latest.id)).toEqual(
        newest.items.map((row) => row.latest.id).reverse(),
      );
      const times = waiting.items.map((row) =>
        Date.parse(row.latest.createdAt),
      );
      expect(times).toEqual([...times].sort((a, b) => a - b));
    });

    it('orders a step by student name', async () => {
      const { items } = await page(teacher, '?sort=step');
      expect(items.map((row) => row.studentName.split(' ')[0])).toEqual([
        'Ada',
        'Ben',
        'Cal',
        'Dee',
        'Eli',
      ]);
    });

    it('filters by state, step and search, counting both tabs', async () => {
      const graded = await page(teacher, '?state=graded');
      expect(graded.items.map((row) => row.studentId)).toEqual([
        students[1].id,
      ]);
      const step2 = await page(teacher, `?stepId=${steps[1].id}`);
      expect(step2.totals).toEqual({ needsGrading: 0, graded: 1 });
      const ben = await page(teacher, '?search=ben%20bak');
      expect(ben.totals).toEqual({ needsGrading: 1, graded: 1 });
      // Wildcards are matched as typed
      const percent = await page(teacher, '?search=100%25');
      expect(percent.items.map((row) => row.studentId)).toEqual([
        students[4].id,
      ]);
    });

    it('lists only work graded by hand when asked to', async () => {
      const em = ctx.orm.em.fork();
      const step = await seedStep(
        em,
        em.getReference(Assignment, assignmentId),
        {
          gradingType: em.getReference(
            GradingType,
            types.grading[GradingTypeEnum.AUTOGRADE].id,
          ),
          submissionType: em.getReference(
            SubmissionType,
            types.submission[SubmissionTypeEnum.PlainText].id,
          ),
        },
        { order: 4 },
      );
      const solution = await seedSolution(
        em,
        em.getReference(User, students[0].id),
        step,
      );
      const submission = await seedSubmission(em, solution, {
        status: GradingStatusEnum.QUEUED,
      });
      try {
        expect((await page(teacher)).totals.needsGrading).toBe(6);
        const manual = await page(teacher, '?manualOnly=true');
        expect(manual.totals).toEqual({ needsGrading: 5, graded: 1 });
        expect(manual.items.map((row) => row.stepId)).not.toContain(step.id);
        await teacher.get('/api/grader-queue?manualOnly=maybe').expect(400);
      } finally {
        await em.remove([submission, solution, step]).flush();
      }
    });

    it('leaves archived courses out unless asked for', async () => {
      const asked = await page(
        teacher,
        `?assignmentId=${archivedAssignmentId}`,
      );
      expect(asked.totals.needsGrading).toBe(1);
    });

    it('is for the staff of the course only', async () => {
      expect((await page(ta)).totals.needsGrading).toBe(5);
      expect((await page(otherTeacher)).items).toEqual([]);
      expect((await page(student)).items).toEqual([]);
      await anonymous(app).get('/api/grader-queue').expect(401);
    });

    it('refuses a cursor that is broken or from another sort', async () => {
      await teacher.get('/api/grader-queue?cursor=nope').expect(400);
      const { nextCursor } = await page(teacher, '?limit=1');
      await teacher
        .get(`/api/grader-queue?sort=step&cursor=${nextCursor}`)
        .expect(400);
    });
  });

  it('GET /api/grader-queue/:id opens a row with its attempts', async () => {
    const res = await ta.get(`/api/grader-queue/${retried.id}`).expect(200);
    const body = res.body as {
      step: { id: number; gradingNotesFormat: string };
      attempts: { content: string }[];
    };
    expect(body.step.id).toBe(steps[0].id);
    expect(body.step).toHaveProperty('gradingNotes');
    expect(body.attempts.map((a) => a.content)).toEqual([
      'by Ada',
      'first try',
    ]);
    await student.get(`/api/grader-queue/${retried.id}`).expect(404);
    await otherTeacher.get(`/api/grader-queue/${retried.id}`).expect(404);
  });

  describe('GET /api/grader-queue/students', () => {
    interface StudentPage {
      items: {
        courseId: number;
        studentId: number;
        needsGrading: number;
        graded: number;
        steps: number;
        oldestWaitingAt: string | null;
      }[];
      total: number;
      totalPages: number;
    }
    const list = (agent: Agent, query = '') =>
      get<StudentPage>(agent, `/api/grader-queue/students${query}`);

    it('counts each current student of the course, by last name', async () => {
      const { items, total } = await list(teacher);
      expect(total).toBe(5);
      expect(items.map((row) => row.studentId)).toEqual(
        [4, 0, 1, 2, 3].map((i) => students[i].id),
      );
      expect(items[2]).toMatchObject({
        courseId: course.id,
        needsGrading: 1,
        graded: 1,
      });
      expect(items[2].steps).toBeGreaterThanOrEqual(2);
      expect(items[2].oldestWaitingAt).not.toBeNull();
    });

    it('counts only the steps asked for', async () => {
      const { items } = await list(teacher, `?stepId=${steps[1].id}`);
      const ben = items.find((row) => row.studentId === students[1].id);
      expect(ben).toMatchObject({
        needsGrading: 0,
        graded: 1,
        oldestWaitingAt: null,
      });
      expect(items.reduce((sum, row) => sum + row.needsGrading, 0)).toBe(0);
    });

    it('pages and searches', async () => {
      const second = await list(teacher, '?page=2&pageSize=2');
      expect(second.totalPages).toBe(3);
      expect(second.items.map((row) => row.studentId)).toEqual([
        students[1].id,
        students[2].id,
      ]);
      const found = await list(teacher, '?search=100%25');
      expect(found.items.map((row) => row.studentId)).toEqual([students[4].id]);
    });

    it('is for the staff of the course only', async () => {
      expect((await list(ta)).total).toBe(5);
      expect((await list(otherTeacher)).items).toEqual([]);
      expect((await list(student)).items).toEqual([]);
      await anonymous(app).get('/api/grader-queue/students').expect(401);
    });
  });

  describe('GET /api/grader-queue/students/:id', () => {
    const url = (studentId: number, courseId = course.id) =>
      `/api/grader-queue/students/${studentId}?courseId=${courseId}`;

    it("has the student's work on every step, without what they handed in", async () => {
      const body = await get<{
        studentId: number;
        isStaff: boolean;
        canOverrideGrade: boolean;
        assignments: {
          assignmentId: number;
          steps: { stepId: number; item: Row | null }[];
        }[];
      }>(teacher, url(students[0].id));
      expect(body).toMatchObject({
        studentId: students[0].id,
        isStaff: false,
        canOverrideGrade: true,
      });
      const [assignment] = body.assignments;
      expect(assignment.assignmentId).toBe(assignmentId);
      const byStep = new Map(assignment.steps.map((s) => [s.stepId, s.item]));
      expect(byStep.get(steps[0].id)?.solutionId).toBe(retried.id);
      // Students can't see a draft, so it isn't missing work
      expect(byStep.has(draftStep.id)).toBe(false);
      expect(JSON.stringify(body)).not.toContain('by Ada');
    });

    it('lets a TA grade but not override', async () => {
      const body = await get<{ canOverrideGrade: boolean }>(
        ta,
        url(students[0].id),
      );
      expect(body.canOverrideGrade).toBe(false);
    });

    it('is only for current members, opened by the staff of that course', async () => {
      await teacher.get(url(removed.id)).expect(404);
      await otherTeacher.get(url(students[0].id)).expect(404);
      await student.get(url(students[0].id)).expect(404);
      await teacher.get(url(students[1].id, archived.id)).expect(404);
      await teacher
        .get(`/api/grader-queue/students/${students[0].id}`)
        .expect(400);
    });
  });

  it('GET /api/grader-queue/counts counts per step', async () => {
    const res = await teacher
      .get(`/api/grader-queue/counts?assignmentId=${assignmentId}`)
      .expect(200);
    expect(res.body).toEqual({
      needsGrading: 5,
      steps: [
        {
          courseId: course.id,
          assignmentId,
          stepId: steps[0].id,
          needsGrading: 5,
          studentsSubmitted: 5,
          autograding: 0,
        },
        {
          courseId: course.id,
          assignmentId,
          stepId: steps[1].id,
          needsGrading: 0,
          studentsSubmitted: 1,
          autograding: 0,
        },
      ],
    });
  });

  describe('progress summaries', () => {
    it('gives a student their progress and newest feedback, without draft steps', async () => {
      const res = await student.get('/api/assignments/progress').expect(200);
      // toMatchObject on an array also checks its length
      expect(res.body).toMatchObject({
        items: [
          {
            assignmentId,
            totalSteps: 2,
            completedSteps: 0,
            isStarted: true,
            isComplete: false,
            pointsEarned: 4,
            totalPoints: 20,
          },
        ],
        latestFeedback: {
          assignmentId,
          feedbackHtml: '<p>Close</p>',
          gradedBy: null,
        },
      });
    });

    it("gives staff one student's progress across a course", async () => {
      const url = `/api/assignments/students/${students[1].id}/progress?courseId=${course.id}`;
      const res = await ta.get(url).expect(200);
      expect(res.body).toMatchObject({
        student: { email: students[1].email },
        items: [{ completedSteps: 1, totalSteps: 3 }],
      });
      await student.get(url).expect(403);
      await otherTeacher.get(url).expect(404);
      await teacher
        .get(
          `/api/assignments/students/${removed.id}/progress?courseId=${course.id}`,
        )
        .expect(404);
    });
  });

  it("GET /api/grading-runs/groups counts each student's latest run", async () => {
    const em = ctx.orm.em.fork();
    const latest = await page(teacher, '?search=ben&sort=recent');
    const submission = latest.items[0].latest.id;
    // Failed, then graded again: one student, not two runs
    [GradingStatusEnum.ERROR, GradingStatusEnum.GRADED].forEach((status, i) =>
      em.persist(
        em.create(GradingRun, {
          submission,
          step: latest.items[0].stepId,
          runNumber: i + 1,
          trigger: GradingRunTriggerEnum.SUBMISSION,
          status,
          queuedAt: new Date(),
          finishedAt: new Date(),
        }),
      ),
    );
    await em.flush();
    const res = await teacher
      .get(`/api/grading-runs/groups?by=step&assignmentId=${assignmentId}`)
      .expect(200);
    expect(res.body).toEqual([
      expect.objectContaining({
        stepId: steps[0].id,
        total: 1,
        graded: 1,
        failed: 0,
        active: 0,
      }),
    ]);
    const byAssignment = await teacher
      .get('/api/grading-runs/groups?by=assignment')
      .expect(200);
    expect(byAssignment.body).toMatchObject([{ assignmentId, stepId: null }]);
    // Scoped to a step without runs, the assignment's other steps don't count
    const otherStep = await teacher
      .get(`/api/grading-runs/groups?by=assignment&stepId=${steps[1].id}`)
      .expect(200);
    expect(otherStep.body).toEqual([]);
    await student.get('/api/grading-runs/groups?by=step').expect(403);
    await teacher.get('/api/grading-runs/groups').expect(400);
  });

  describe('GET /api/courses/:id/student-candidates', () => {
    const url = () => `/api/courses/${course.id}/student-candidates`;

    it('finds students who are not in the course, without their account details', async () => {
      const res = await teacher.get(`${url()}?search=removed`).expect(200);
      expect(res.body).toEqual({
        items: [
          {
            id: removed.id,
            email: removed.email,
            firstName: removed.firstName,
            lastName: removed.lastName,
          },
        ],
        hasMore: false,
      });
      // Already in the course, and not a student
      for (const search of ['adams', 'other']) {
        const none = await teacher.get(`${url()}?search=${search}`).expect(200);
        expect(none.body).toEqual({ items: [], hasMore: false });
      }
    });

    it('needs two characters, and a course you teach', async () => {
      await teacher.get(`${url()}?search=%20a%20`).expect(400);
      await teacher.get(url()).expect(400);
      await otherTeacher.get(`${url()}?search=removed`).expect(404);
      await student.get(`${url()}?search=removed`).expect(403);
    });
  });

  it('GET /api/courses/archived/count counts only your archived courses', async () => {
    const count = (agent: Agent) =>
      get<{ count: number }>(agent, '/api/courses/archived/count');
    expect(await count(teacher)).toEqual({ count: 1 });
    expect(await count(student)).toEqual({ count: 1 });
    expect(await count(otherTeacher)).toEqual({ count: 0 });
  });
});
