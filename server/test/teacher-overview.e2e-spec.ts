import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, anonymous, loginAs } from './helpers/auth';
import {
  enroll,
  seedAssignment,
  seedCourse,
  seedLookupTypes,
  seedSolution,
  seedStep,
  seedSubmission,
  seedUser,
} from './helpers/factories';
import { Assignment } from '../src/assignments/entities/assignment.entity';
import { AssignmentStudentBreakdownDto } from '../src/assignments/dto/assignment-student-breakdown.dto';
import { CourseInvite } from '../src/courses/entities/course-invite.entity';
import { Course } from '../src/courses/entities/course.entity';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { StepCompletionCriterionEnum } from '../src/steps/enums/stepCompletionCriterion.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import {
  TeacherDashboardDto,
  TeacherPeopleDto,
} from '../src/teacher-overview/dto/teacher-overview.dto';
import { Solution } from '../src/submissions/entities/solution.entity';
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';

const DAY_MS = 24 * 60 * 60 * 1000;
const TODAY = new Date('2026-10-10T05:00:00.000Z');
const daysFromToday = (days: number) =>
  new Date(TODAY.getTime() + days * DAY_MS);
const DASHBOARD = `/api/teacher-overview/dashboard?today=${TODAY.toISOString()}`;
const PEOPLE = '/api/teacher-overview/people';

describe('Teacher overview (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let teacher: Agent;
  let otherTeacher: Agent;
  let ta: Agent;
  let student: Agent;
  let admin: Agent;

  let first: Course;
  let second: Course;
  let archived: Course;
  let students: User[];
  let taUser: User;
  let work: Assignment;
  let overdue: Assignment;
  let undated: Assignment;
  let otherCourse: Course;

  const get = async <T>(agent: Agent, url: string): Promise<T> =>
    (await agent.get(url).expect(200)).body as T;

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    const em = ctx.orm.em.fork();
    const types = await seedLookupTypes(em);
    const manual = {
      gradingType: types.grading[GradingTypeEnum.CHECKOFF],
      submissionType: types.submission[SubmissionTypeEnum.PlainText],
    };

    const teacherUser = await seedUser(em, Role.TEACHER);
    const otherUser = await seedUser(em, Role.TEACHER, 'other');
    const adminUser = await seedUser(em, Role.PLATFORM_ADMIN);
    taUser = await seedUser(em, Role.STUDENT, 'ta');
    students = [];
    for (const label of ['done', 'partly', 'waiting', 'overridden', 'extra']) {
      students.push(await seedUser(em, Role.STUDENT, label));
    }

    first = await seedCourse(em, teacherUser, 'First');
    second = await seedCourse(em, teacherUser, 'Second');
    archived = await seedCourse(em, teacherUser, 'Archived');
    archived.archivedAt = new Date();
    otherCourse = await seedCourse(em, otherUser, 'Not theirs');
    await em.flush();
    for (const user of students) {
      await enroll(em, first, user);
      await enroll(em, archived, user);
      await enroll(em, otherCourse, user);
    }
    await enroll(em, first, taUser, CourseMembershipRole.TEACHING_ASSISTANT);
    await enroll(em, second, students[0]);
    for (const email of ['a@invited.test', 'b@invited.test']) {
      em.create(CourseInvite, { course: first, email });
    }
    await em.flush();

    undated = await seedAssignment(em, second, { title: 'Undated' });
    work = await seedAssignment(em, first, {
      title: 'Work',
      due_date: daysFromToday(0),
    });
    overdue = await seedAssignment(em, first, {
      title: 'Overdue',
      due_date: daysFromToday(-1),
    });
    const hidden = await seedAssignment(em, first, {
      title: 'Hidden',
      visableToStudents: false,
    });
    await seedAssignment(em, archived, { title: 'Old' });
    await seedAssignment(em, otherCourse, { title: 'Not theirs' });

    const steps = [
      await seedStep(em, work, manual, {
        order: 1,
        max_attempts: 2,
        completionCriterion: StepCompletionCriterionEnum.FULL_POINTS,
      }),
      await seedStep(em, work, manual, {
        order: 2,
        completionCriterion: StepCompletionCriterionEnum.MANUAL_CHECKOFF,
      }),
    ];
    const hiddenStep = await seedStep(em, hidden, manual);

    // Stored flags are left wrong on purpose: grades decide, as on the assignment page
    const submit = async (
      user: User,
      step: (typeof steps)[number],
      grades: (number | null)[],
      isComplete = false,
      overrides: Pick<Solution, 'gradeOverride' | 'extraAttempts'> = {},
    ) => {
      const solution = await seedSolution(em, user, step, {
        attempts: grades.length,
        isComplete,
        ...overrides,
      });
      for (const grade of grades) {
        await seedSubmission(em, solution, { grade });
      }
    };
    const [done, partly, waiting, overridden, extra] = students;
    await submit(done, steps[0], [4, 10]);
    await submit(done, steps[1], [1]);
    await submit(partly, steps[0], [10]);
    await submit(partly, steps[1], [null], true);
    await submit(waiting, steps[0], [null]);
    await submit(waiting, hiddenStep, [null]);
    // A teacher's override counts instead of the grade
    await submit(overridden, steps[0], [4], false, { gradeOverride: 10 });
    await submit(overridden, steps[1], [1]);
    // Out of attempts, which finishes a step, but the teacher gave this student one more
    await submit(extra, steps[0], [4, 4], false, { extraAttempts: 1 });
    await submit(extra, steps[1], [1]);
    // Staff work isn't a student finishing
    await submit(taUser, steps[0], [10]);
    await submit(taUser, steps[1], [10]);

    teacher = await loginAs(app, teacherUser.email);
    otherTeacher = await loginAs(app, otherUser.email);
    ta = await loginAs(app, taUser.email);
    student = await loginAs(app, students[0].email);
    admin = await loginAs(app, adminUser.email);
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe('GET /teacher-overview/dashboard', () => {
    it('covers published work in current courses, in order of due date', async () => {
      const body = await get<TeacherDashboardDto>(teacher, DASHBOARD);
      expect(body.assignments.map((a) => a.title)).toEqual([
        'Overdue',
        'Work',
        'Undated',
      ]);
      expect(body.assignments[1]).toEqual({
        id: work.id,
        title: 'Work',
        courseId: first.id,
        courseTitle: 'First',
        dueDate: daysFromToday(0).toISOString(),
      });
      expect([...body.courses].sort((a, b) => a.courseId - b.courseId)).toEqual(
        [
          { courseId: first.id, studentCount: 5 },
          { courseId: second.id, studentCount: 1 },
        ],
      );
      expect(body.runCounts.total).toBe(0);
    });

    it('counts who finished upcoming work, the same as the assignment page does', async () => {
      const body = await get<TeacherDashboardDto>(teacher, DASHBOARD);
      // Nothing was asked of students in Undated, so nobody has finished it
      expect(body.completion).toEqual([
        { assignmentId: work.id, completedCount: 2 },
        { assignmentId: undated.id, completedCount: 0 },
      ]);
      expect(body.completion.map((row) => row.assignmentId)).not.toContain(
        overdue.id,
      );
      const breakdown = await get<AssignmentStudentBreakdownDto[]>(
        teacher,
        `/api/assignments/${work.id}/students`,
      );
      expect(breakdown.filter((row) => row.isComplete)).toHaveLength(2);
    });

    it('counts only published work as needing grading', async () => {
      const body = await get<TeacherDashboardDto>(teacher, DASHBOARD);
      // partly's second step and waiting's first; not the one in the hidden assignment
      expect(body.needsGrading).toBe(2);
    });

    it('needs to know when today started', async () => {
      await teacher.get('/api/teacher-overview/dashboard').expect(400);
      await teacher
        .get('/api/teacher-overview/dashboard?today=soon')
        .expect(400);
    });
  });

  describe('GET /teacher-overview/people', () => {
    it('lists each person once, with their current courses', async () => {
      const body = await get<TeacherPeopleDto>(teacher, PEOPLE);
      expect(body.people.map((p) => p.userId).sort()).toEqual(
        [...students, taUser].map((u) => u.id).sort(),
      );
      const done = body.people.find((p) => p.userId === students[0].id);
      expect(done).toMatchObject({
        email: students[0].email,
        firstName: 'Test',
        roles: [Role.STUDENT],
      });
      expect(done?.enrollments.map((e) => e.courseId)).toEqual([
        first.id,
        second.id,
      ]);
      expect(
        body.people.find((p) => p.userId === taUser.id)?.enrollments[0].role,
      ).toBe(CourseMembershipRole.TEACHING_ASSISTANT);
      expect(body.invites).toEqual([{ courseId: first.id, count: 2 }]);
    });

    it("doesn't include other teachers' courses", async () => {
      const body = await get<TeacherPeopleDto>(otherTeacher, PEOPLE);
      expect(
        body.people.flatMap((p) => p.enrollments.map((e) => e.courseId)),
      ).toEqual(students.map(() => otherCourse.id));
      expect(body.invites).toEqual([]);
    });
  });

  it('is for teachers only', async () => {
    for (const url of [DASHBOARD, PEOPLE]) {
      await student.get(url).expect(403);
      await admin.get(url).expect(403);
      await anonymous(app).get(url).expect(401);
    }
  });

  describe('GET /courses/:id/member/count', () => {
    it('counts students and TAs apart, for course staff only', async () => {
      const url = `/api/courses/${first.id}/member/count`;
      const counts = { students: 5, teachingAssistants: 1 };
      expect(await get(teacher, url)).toEqual(counts);
      expect(await get(ta, url)).toEqual(counts);
      await student.get(url).expect(403);
      await otherTeacher.get(url).expect(404);
    });
  });
});
