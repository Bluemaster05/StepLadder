import { INestApplication } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { promises as fs } from 'fs';
import path from 'path';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, csrf, loginAs } from './helpers/auth';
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
import { getSubmissionsDir } from '../src/common/functions/storagePaths';
import { Course } from '../src/courses/entities/course.entity';
import { CourseMembership } from '../src/courses/entities/course-membership.entity';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import type {
  SimilarityComparisonDto,
  SimilarityFileComparisonDto,
  SimilarityGroupDto,
  SimilarityGroupsDto,
  SimilarityStudentDto,
  SimilaritySummaryDto,
  SolutionSimilarityDto,
} from '../src/similarity/dto/similarity.dto';
import { SimilarityFlag } from '../src/similarity/entities/similarity-flag.entity';
import { SubmissionFingerprint } from '../src/similarity/entities/submission-fingerprint.entity';
import { SimilarityFlagStatusEnum } from '../src/similarity/enums/similarityFlagStatus.enum';
import { SimilarityMatchTypeEnum } from '../src/similarity/enums/similarityMatchType.enum';
import { SimilarityQueueService } from '../src/similarity/similarity-queue.service';
import { SimilarityScanner } from '../src/similarity/similarity-scanner.service';
import { Step } from '../src/steps/entities/step.entity';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { GradingStatusEnum } from '../src/submissions/enums/gradingStatus.enum';
import { Solution } from '../src/submissions/entities/solution.entity';
import { disguise, essay, program } from '../src/test-utils/similarityCorpus';
import { buildZip } from '../src/test-utils/zipFixtures';
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';

const STUDENTS = 12;
const STARTER = program(900_001, 120);
const own = (seed: number) => program(seed, 60);

describe('Similarity (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let em: EntityManager;
  let types: LookupTypes;
  let teacherUser: User;
  let teacher: Agent;
  let ta: Agent;
  let student: Agent;
  let otherTeacher: Agent;
  let course: Course;
  let students: User[];
  let staff: User;
  const scanner = new SimilarityScanner();
  const files: string[] = [];

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    em = ctx.orm.em.fork() as EntityManager;
    types = await seedLookupTypes(em);
    teacherUser = await seedUser(em, Role.TEACHER);
    const other = await seedUser(em, Role.TEACHER, 'other');
    staff = await seedUser(em, Role.STUDENT, 'ta', {
      firstName: 'Tia',
      lastName: 'Assist',
    });
    course = await seedCourse(em, teacherUser);
    await enroll(em, course, staff, CourseMembershipRole.TEACHING_ASSISTANT);
    students = [];
    for (let i = 0; i < STUDENTS; i++) {
      const user = await seedUser(em, Role.STUDENT, `s${i}`, {
        firstName: `Student${i}`,
        lastName: `Last${i}`,
      });
      await enroll(em, course, user);
      students.push(user);
    }
    teacher = await loginAs(app, teacherUser.email);
    otherTeacher = await loginAs(app, other.email);
    ta = await loginAs(app, staff.email);
    student = await loginAs(app, students[0].email);
  });

  afterAll(async () => {
    for (const file of files) {
      await fs.rm(path.join(getSubmissionsDir(), file), { force: true });
    }
    await ctx.close();
  });

  const makeStep = async (type: SubmissionTypeEnum) => {
    const assignment = await seedAssignment(em, course);
    const step = await seedStep(em, assignment, {
      gradingType: types.grading[GradingTypeEnum.CHECKOFF],
      submissionType: types.submission[type],
    });
    return { assignment, step };
  };
  const store = async (name: string, data: Buffer | string) => {
    await fs.mkdir(getSubmissionsDir(), { recursive: true });
    await fs.writeFile(path.join(getSubmissionsDir(), name), data);
    files.push(name);
    return name;
  };
  const submit = async (
    step: Step,
    user: User,
    content: string,
    grade: number | null = null,
  ) => {
    const solution =
      (await em.findOne(Solution, { step: step.id, user: user.id })) ??
      (await seedSolution(em, user, step));
    return seedSubmission(em, solution, {
      content,
      grade,
      status:
        grade === null
          ? GradingStatusEnum.AWAITING_REVIEW
          : GradingStatusEnum.GRADED,
    });
  };
  const submitZip = async (
    step: Step,
    user: User,
    entries: Record<string, string>,
  ) =>
    submit(
      step,
      user,
      await store(
        `sim-${step.id}-${user.id}-${files.length}.zip`,
        buildZip(
          Object.entries(entries).map(([name, data]) => ({ name, data })),
        ),
      ),
    );
  const scan = (step: Step, force = false) =>
    scanner.scan(ctx.orm.em.fork() as EntityManager, step.id, force);
  const get = async <T>(agent: Agent, url: string): Promise<T> =>
    (await agent.get(`/api/similarity/${url}`).expect(200)).body as T;
  const groups = async (
    assignment: Assignment,
    query = '',
    agent = teacher,
  ): Promise<SimilarityGroupDto[]> =>
    (
      await get<SimilarityGroupsDto>(
        agent,
        `assignments/${assignment.id}/groups${query}`,
      )
    ).items;
  const send = async (
    agent: Agent,
    method: 'post' | 'patch' | 'delete',
    url: string,
    body: object = {},
  ) =>
    agent[method](`/api/similarity/${url}`)
      .set('X-CSRF-Token', await csrf(agent))
      .send(body);
  const names = (group: SimilarityGroupDto) =>
    group.members.map((m) => m.studentName).sort();

  /** Everyone starts from the same code; students 0, 1 and 2 share the rest too. */
  const makeRing = async () => {
    const { assignment, step } = await makeStep(SubmissionTypeEnum.FileUpload);
    for (const [i, user] of students.entries()) {
      const text = STARTER + own(i < 3 ? 1 : i + 100);
      await submitZip(step, user, {
        'app/main.js': i === 2 ? disguise(text, 4) : text,
        'app/node_modules/left-pad/index.js': program(77, 200),
      });
    }
    await submitZip(step, staff, { 'main.js': STARTER + own(1) });
    expect(await scan(step)).toBe('scanned');
    return { assignment, step };
  };

  describe('scanning', () => {
    it('groups copies, and leaves out starter code, packages and staff', async () => {
      const { assignment, step } = await makeRing();

      const found = await groups(assignment);

      expect(found).toHaveLength(1);
      expect(names(found[0])).toEqual([
        'Student0 Last0',
        'Student1 Last1',
        'Student2 Last2',
      ]);
      expect(found[0]).toMatchObject({
        topScore: 100,
        matchType: SimilarityMatchTypeEnum.EXACT_MATCH,
        status: SimilarityFlagStatusEnum.OPEN,
      });
      const summary = await get<SimilaritySummaryDto>(
        teacher,
        `assignments/${assignment.id}/summary`,
      );
      expect(summary).toMatchObject({ openCount: 1, canResolve: true });
      expect(summary.steps[0]).toMatchObject({
        stepId: step.id,
        openCount: 1,
        isChecked: true,
        scan: { studentCount: STUDENTS, warning: null, mostlySharedCount: 0 },
      });
    });

    it('skips a scan that would compare the same work again', async () => {
      const { step } = await makeRing();
      expect(await scan(step)).toBe('unchanged');
      expect(await scan(step, true)).toBe('scanned');
      await submitZip(step, students[5], { 'main.js': own(500) });
      expect(await scan(step)).toBe('scanned');
    });

    it('compares written answers, in either format', async () => {
      const { assignment, step } = await makeStep(SubmissionTypeEnum.PlainText);
      const answer = essay(1, 120);
      await submit(step, students[0], answer);
      await submit(
        step,
        students[1],
        answer.toUpperCase().replaceAll('.', ' !'),
      );
      await submit(step, students[2], essay(2, 120));
      // Too short to mean anything
      await submit(step, students[3], 'O(n log n)');
      await submit(step, students[4], 'O(n log n)');
      await scan(step);

      const found = await groups(assignment);

      expect(found.map(names)).toEqual([['Student0 Last0', 'Student1 Last1']]);
      expect(found[0].matchType).toBe(SimilarityMatchTypeEnum.TEXT_SIMILARITY);
    });

    it('finds the same file uploaded twice when there is no text in it', async () => {
      const { assignment, step } = await makeStep(SubmissionTypeEnum.File);
      const pdf = Buffer.concat([
        Buffer.from('%PDF-1.7'),
        Buffer.from([0, 1, 2, 3]),
      ]);
      for (const [i, data] of [
        pdf,
        pdf,
        Buffer.concat([pdf, Buffer.from('x')]),
      ].entries()) {
        const name = `${step.id}_${students[i].id}_1__report${i}.pdf`;
        await submit(step, students[i], await store(name, data));
      }
      await scan(step);

      const [group] = await groups(assignment);
      expect(names(group)).toEqual(['Student0 Last0', 'Student1 Last1']);
      expect(group.matchType).toBe(SimilarityMatchTypeEnum.EXACT_MATCH);

      const comparison = await get<SimilarityComparisonDto>(
        teacher,
        `compare?submissionAId=${group.members[0].submissionId}&submissionBId=${group.members[1].submissionId}`,
      );
      expect(comparison).toMatchObject({ score: 100, hasText: false });
    });

    it('carries on when an upload is missing or is not a zip', async () => {
      const { assignment, step } = await makeStep(
        SubmissionTypeEnum.FileUpload,
      );
      await submit(step, students[0], 'gone.zip');
      await submit(step, students[1], await store('sim-bad.zip', 'not a zip'));
      await submitZip(step, students[2], { 'main.js': own(1) });
      await submitZip(step, students[3], { 'main.js': own(1) });
      expect(await scan(step)).toBe('scanned');
      expect((await groups(assignment)).map(names)).toEqual([
        ['Student2 Last2', 'Student3 Last3'],
      ]);
    });

    it('compares the attempt whose grade counts', async () => {
      const { assignment, step } = await makeStep(SubmissionTypeEnum.PlainText);
      await submit(step, students[0], essay(1, 100), 9);
      // Covering up a copy with a later attempt changes nothing while the copy still counts
      await submit(step, students[1], essay(1, 100), 10);
      await submit(step, students[1], essay(2, 100), 1);
      await scan(step);
      expect(await groups(assignment)).toHaveLength(1);
    });

    it('drops students who left and steps that are not checked any more', async () => {
      const { assignment, step } = await makeStep(SubmissionTypeEnum.PlainText);
      const leaver = await seedUser(em, Role.STUDENT, 'leaver');
      const membership = await enroll(em, course, leaver);
      await submit(step, leaver, essay(1, 100));
      await submit(step, students[0], essay(1, 100));
      await submit(step, students[1], essay(1, 100));
      await scan(step);
      expect((await groups(assignment))[0].members).toHaveLength(3);

      await em.nativeDelete(CourseMembership, { id: membership.id });
      await scan(step);
      expect((await groups(assignment))[0].members).toHaveLength(2);

      await em.nativeUpdate(
        Step,
        { id: step.id },
        { similarityCheckEnabled: false },
      );
      expect(await scan(step)).toBe('off');
      expect(await groups(assignment)).toEqual([]);
      const res = await send(teacher, 'post', `steps/${step.id}/scan`);
      expect(res.status).toBe(409);
    });

    it('keeps one fingerprint per student, however many attempts they make', async () => {
      const { step } = await makeStep(SubmissionTypeEnum.PlainText);
      for (let i = 0; i < 4; i++) {
        await submit(step, students[0], essay(i, 100));
        await scan(step);
      }
      expect(
        await em
          .fork()
          .count(SubmissionFingerprint, { solution: { step: step.id } }),
      ).toBe(1);
    });

    it('warns when shared work was taken for starter code', async () => {
      const { assignment, step } = await makeStep(SubmissionTypeEnum.PlainText);
      for (const [i, user] of students.entries()) {
        await submit(step, user, essay(i < 6 ? 1 : i, 100));
      }
      await scan(step);
      expect(await groups(assignment)).toEqual([]);
      const { steps } = await get<SimilaritySummaryDto>(
        teacher,
        `assignments/${assignment.id}/summary`,
      );
      expect(steps[0].scan?.mostlySharedCount).toBe(6);
    });
  });

  describe('reviewing', () => {
    it('clears one student and keeps the rest of the group, across scans', async () => {
      const { assignment, step } = await makeRing();
      const [group] = await groups(assignment);
      const cleared = group.members.find(
        (m) => m.studentName === 'Student2 Last2',
      )!;

      const res = await send(
        teacher,
        'patch',
        `steps/${step.id}/groups/${group.groupKey}/status`,
        {
          from: SimilarityFlagStatusEnum.OPEN,
          status: SimilarityFlagStatusEnum.DISMISSED,
          solutionId: cleared.solutionId,
        },
      );
      expect(res.body).toEqual({ updated: 2 });
      await scan(step, true);

      const open = await groups(assignment);
      expect(open.map(names)).toEqual([['Student0 Last0', 'Student1 Last1']]);
      const dismissed = await groups(assignment, '?status=DISMISSED');
      expect(dismissed).toHaveLength(1);
      expect(dismissed[0].reviewedByName).toBe('Test User');

      // Their next attempt matches again, which nobody has looked at yet
      await submitZip(step, students[2], { 'main.js': STARTER + own(1) });
      await scan(step);
      expect((await groups(assignment))[0].members).toHaveLength(3);
      expect(await groups(assignment, '?status=DISMISSED')).toEqual([]);
    });

    it('confirms a whole group, and tells when it changed meanwhile', async () => {
      const { assignment, step } = await makeRing();
      const [group] = await groups(assignment);
      const url = `steps/${step.id}/groups/${group.groupKey}/status`;
      const body = {
        from: SimilarityFlagStatusEnum.OPEN,
        status: SimilarityFlagStatusEnum.CONFIRMED,
      };
      expect((await send(teacher, 'patch', url, body)).body).toEqual({
        updated: 3,
      });
      expect(await groups(assignment)).toEqual([]);
      expect(await groups(assignment, '?status=CONFIRMED')).toHaveLength(1);
      expect((await send(teacher, 'patch', url, body)).status).toBe(404);
    });

    it('lets TAs review only when the assignment allows it', async () => {
      const { assignment, step } = await makeRing();
      const [group] = await groups(assignment, '', ta);
      const url = `flags/${group.topPair!.flagId}/status`;
      const body = { status: SimilarityFlagStatusEnum.DISMISSED };
      expect((await send(ta, 'patch', url, body)).status).toBe(403);
      expect(
        (
          await send(
            ta,
            'patch',
            `steps/${step.id}/groups/${group.groupKey}/status`,
            { ...body, from: SimilarityFlagStatusEnum.OPEN },
          )
        ).status,
      ).toBe(403);

      const saved = await teacher
        .patch(`/api/assignments/${assignment.id}`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ allow_ta_similarity_resolution: true });
      expect(saved.status).toBe(200);
      expect((await send(ta, 'patch', url, body)).status).toBe(200);
      const summary = await get<SimilaritySummaryDto>(
        ta,
        `assignments/${assignment.id}/summary`,
      );
      expect(summary.canResolve).toBe(true);
    });
  });

  describe('flags added by staff', () => {
    it('flags one student with a note, which only its author or the teacher can take back', async () => {
      const { assignment, step } = await makeRing();
      const list = await get<SimilarityStudentDto[]>(
        ta,
        `steps/${step.id}/students`,
      );
      expect(list).toHaveLength(STUDENTS);
      const { solutionId } = list.find(
        (s) => s.studentName === 'Student7 Last7',
      )!;
      const url = `steps/${step.id}/flags`;
      expect(
        (await send(ta, 'post', url, { solutionAId: solutionId })).status,
      ).toBe(400);
      const created = await send(ta, 'post', url, {
        solutionAId: solutionId,
        note: ' Same as a tutorial ',
      });
      expect(created.status).toBe(201);
      await scan(step, true);

      // Staff's own flags come first
      const [flagged, ring] = await groups(assignment, '', ta);
      expect(ring.members).toHaveLength(3);
      expect(flagged).toMatchObject({ topPair: null, topScore: null });
      expect(flagged.staffFlags[0]).toMatchObject({
        note: 'Same as a tutorial',
        flaggedByName: 'Tia Assist',
        canRemove: true,
      });
      const grader = await get<SolutionSimilarityDto>(
        ta,
        `solutions/${solutionId}`,
      );
      expect(grader).toMatchObject({
        total: 1,
        flags: [{ otherStudentName: null, note: 'Same as a tutorial' }],
      });

      const { flagId } = flagged.staffFlags[0];
      expect((await send(ta, 'delete', `flags/${flagId}`)).status).toBe(200);
      expect(await groups(assignment)).toHaveLength(1);
    });

    it('links two students, and keeps what a scan found when that is taken back', async () => {
      const { assignment, step } = await makeRing();
      const list = await get<SimilarityStudentDto[]>(
        ta,
        `steps/${step.id}/students`,
      );
      const idOf = (n: number) =>
        list.find((s) => s.studentName === `Student${n} Last${n}`)!.solutionId;
      const url = `steps/${step.id}/flags`;
      // Joins the ring through student 0
      await send(ta, 'post', url, {
        solutionAId: idOf(8),
        solutionBId: idOf(0),
      });
      expect((await groups(assignment))[0].members).toHaveLength(4);
      // On a match a scan already found
      await send(ta, 'post', url, {
        solutionAId: idOf(1),
        solutionBId: idOf(0),
        note: 'Sit together',
      });
      const [group] = await groups(assignment, '?source=MANUAL', ta);
      const added = group.staffFlags.find((f) => f.note === 'Sit together')!;
      await send(ta, 'delete', `flags/${added.flagId}`);
      const kept = await em
        .fork()
        .findOneOrFail(SimilarityFlag, { id: added.flagId });
      expect(kept).toMatchObject({ source: 'AUTO', note: null, score: 100 });
      // An automatic match is dismissed, not removed
      expect(
        (await send(teacher, 'delete', `flags/${added.flagId}`)).status,
      ).toBe(409);
      expect((await send(ta, 'delete', `flags/${added.flagId}`)).status).toBe(
        403,
      );

      // A TA can't undo the teacher's decision by flagging the pair again
      await send(teacher, 'patch', `flags/${added.flagId}/status`, {
        status: SimilarityFlagStatusEnum.DISMISSED,
      });
      const again = await send(ta, 'post', url, {
        solutionAId: idOf(0),
        solutionBId: idOf(1),
      });
      expect(again.status).toBe(409);
    });

    it('refuses students from elsewhere and pairs of one', async () => {
      const { step } = await makeRing();
      const { step: other } = await makeRing();
      const [mine] = await get<SimilarityStudentDto[]>(
        ta,
        `steps/${step.id}/students`,
      );
      const [theirs] = await get<SimilarityStudentDto[]>(
        ta,
        `steps/${other.id}/students`,
      );
      const url = `steps/${step.id}/flags`;
      const solutionAId = mine.solutionId;
      for (const [body, status] of [
        [{ solutionAId, solutionBId: theirs.solutionId }, 404],
        [{ solutionAId, solutionBId: solutionAId }, 400],
        [{ solutionAId, note: 'x'.repeat(2001) }, 400],
      ] as const) {
        expect((await send(ta, 'post', url, body)).status).toBe(status);
      }
    });
  });

  describe('comparing', () => {
    it('shows the files and lines two submissions share, starter code apart', async () => {
      const { assignment } = await makeRing();
      const [group] = await groups(assignment);
      const idOf = (name: string) =>
        group.members.find((m) => m.studentName === name)!.submissionId;
      const pair = `submissionAId=${idOf('Student0 Last0')}&submissionBId=${idOf('Student2 Last2')}`;

      const comparison = await get<SimilarityComparisonDto>(
        ta,
        `compare?${pair}`,
      );
      expect(comparison.score).toBeGreaterThan(90);
      expect(comparison.canResolve).toBe(false);
      expect(comparison.flag?.status).toBe(SimilarityFlagStatusEnum.OPEN);
      expect(comparison.files).toEqual([
        expect.objectContaining({
          fileA: 'app/main.js',
          fileB: 'app/main.js',
          isIdentical: false,
        }),
      ]);

      const file = await get<SimilarityFileComparisonDto>(
        ta,
        `compare/file?${pair}&fileA=app/main.js&fileB=app/main.js`,
      );
      const starterLines = STARTER.split('\n').length;
      const matching = file.a.ranges.filter((r) => !r.isCommon);
      const common = file.a.ranges.filter((r) => r.isCommon);
      expect(common.length).toBeGreaterThan(0);
      expect(common[0].start).toBeLessThan(5);
      expect(matching.length).toBeGreaterThan(0);
      // The last lines of the starter may be part of a match that goes on after it
      expect(matching[0].start).toBeGreaterThan(starterLines - 15);

      await teacher
        .get(
          `/api/similarity/compare/file?${pair}&fileA=x.js&fileB=app/main.js`,
        )
        .expect(404);
    });

    it('only compares two students on the same step', async () => {
      const { assignment: one } = await makeRing();
      const { assignment: two } = await makeRing();
      const [a] = await groups(one);
      const [b] = await groups(two);
      const url = (x: number, y: number) =>
        `/api/similarity/compare?submissionAId=${x}&submissionBId=${y}`;
      const [first] = a.members;
      await teacher
        .get(url(first.submissionId, b.members[0].submissionId))
        .expect(400);
      await teacher
        .get(url(first.submissionId, first.submissionId))
        .expect(400);
      await teacher.get(url(first.submissionId, 999_999)).expect(404);
    });
  });

  describe('access', () => {
    it('is closed to students and other teachers', async () => {
      const { assignment, step } = await makeRing();
      const [group] = await groups(assignment);
      const [a, b] = group.members;
      const { flagId } = group.topPair!;
      for (const agent of [student, otherTeacher]) {
        for (const url of [
          `assignments/${assignment.id}/summary`,
          `assignments/${assignment.id}/groups`,
          `solutions/${a.solutionId}`,
          `steps/${step.id}/students`,
          `compare?submissionAId=${a.submissionId}&submissionBId=${b.submissionId}`,
          `compare/file?submissionAId=${a.submissionId}&submissionBId=${b.submissionId}&fileA=x&fileB=x`,
        ]) {
          await agent.get(`/api/similarity/${url}`).expect(403);
        }
        const dismissed = { status: SimilarityFlagStatusEnum.DISMISSED };
        for (const [method, url, body] of [
          ['post', `steps/${step.id}/scan`, {}],
          [
            'post',
            `steps/${step.id}/flags`,
            { solutionAId: a.solutionId, note: 'x' },
          ],
          ['patch', `flags/${flagId}/status`, dismissed],
          ['delete', `flags/${flagId}`, {}],
          [
            'patch',
            `steps/${step.id}/groups/${group.groupKey}/status`,
            { ...dismissed, from: 'OPEN' },
          ],
        ] as const) {
          expect((await send(agent, method, url, body)).status).toBe(403);
        }
      }
    });

    it('never tells students about the checks', async () => {
      const { assignment, step } = await makeRing();
      for (const url of [
        `/api/assignments/${assignment.id}`,
        `/api/assignments`,
        `/api/steps/${step.id}`,
        `/api/steps?assignmentId=${assignment.id}`,
        `/api/steps/progress/${assignment.id}`,
      ]) {
        const res = await student.get(url).expect(200);
        expect(JSON.stringify(res.body).toLowerCase()).not.toContain(
          'similarity',
        );
      }
      const forTa = await ta.get(`/api/assignments/${assignment.id}`);
      expect(forTa.body.allowTaSimilarityResolution).toBe(false);
    });
  });

  describe('archived courses', () => {
    it('keeps flags to look at, and changes nothing', async () => {
      const { assignment, step } = await makeRing();
      const [group] = await groups(assignment);
      await em.nativeUpdate(
        Course,
        { id: course.id },
        { archivedAt: new Date() },
      );
      try {
        // The uploads may be deleted by now
        expect(await scan(step, true)).toBe('archived');
        expect(await groups(assignment)).toHaveLength(1);
        const summary = await get<SimilaritySummaryDto>(
          teacher,
          `assignments/${assignment.id}/summary`,
        );
        expect(summary).toMatchObject({ canResolve: false, isArchived: true });
        const { solutionId } = group.members[0];
        for (const [method, url, body] of [
          ['post', `steps/${step.id}/scan`, {}],
          [
            'post',
            `steps/${step.id}/flags`,
            { solutionAId: solutionId, note: 'x' },
          ],
          [
            'patch',
            `flags/${group.topPair!.flagId}/status`,
            { status: 'DISMISSED' },
          ],
          ['delete', `flags/${group.topPair!.flagId}`, {}],
        ] as const) {
          expect((await send(teacher, method, url, body)).status).toBe(409);
        }
      } finally {
        await em.nativeUpdate(Course, { id: course.id }, { archivedAt: null });
      }
    });
  });

  describe('lists', () => {
    it('pages, filters and searches groups', async () => {
      const { assignment, step } = await makeStep(SubmissionTypeEnum.PlainText);
      // Six pairs
      for (const [i, user] of students.entries()) {
        await submit(step, user, essay(Math.floor(i / 2), 100));
      }
      await scan(step);
      const page = await get<SimilarityGroupsDto>(
        teacher,
        `assignments/${assignment.id}/groups?pageSize=4&page=2`,
      );
      expect(page).toMatchObject({ total: 6, totalPages: 2, page: 2 });
      expect(page.items).toHaveLength(2);
      const search = await groups(assignment, '?search=student5');
      expect(search.map(names)).toEqual([['Student4 Last4', 'Student5 Last5']]);
      expect(await groups(assignment, '?search=100%25')).toEqual([]);
      expect(await groups(assignment, '?source=MANUAL')).toEqual([]);
      expect(await groups(assignment, '?source=AUTO')).toHaveLength(6);
      expect(await groups(assignment, `?stepId=${step.id}`)).toHaveLength(6);
      expect(await groups(assignment, `?stepId=${step.id + 1}`)).toEqual([]);
    });
  });

  describe('settings and triggers', () => {
    const jobs = async (step: Step) => {
      const all = await app
        .get(SimilarityQueueService)
        .queue.getJobs(['delayed', 'waiting']);
      return all.filter((job) => job.data.stepId === step.id);
    };

    it('queues one scan for everything that happens on a step in a while', async () => {
      const { step } = await makeStep(SubmissionTypeEnum.PlainText);
      for (let i = 0; i < 3; i++) {
        const agent = await loginAs(app, students[i].email);
        await agent
          .post('/api/submissions')
          .set('X-CSRF-Token', await csrf(agent))
          .send({ step_id: step.id, content: essay(i, 40) })
          .expect(201);
      }
      // Two when the submissions happened to fall either side of an interval
      await vi.waitFor(async () => {
        const { length } = await jobs(step);
        expect(length).toBeGreaterThanOrEqual(1);
        expect(length).toBeLessThanOrEqual(2);
      });
    });

    it('saves the step settings and checks their range', async () => {
      const { step } = await makeStep(SubmissionTypeEnum.PlainText);
      const patch = async (fields: Record<string, string>) =>
        teacher
          .patch(`/api/steps/${step.id}`)
          .set('X-CSRF-Token', await csrf(teacher))
          .field(fields);
      const saved = await patch({
        similarity_check_enabled: 'false',
        similarity_boilerplate_percent: '50',
        similarity_threshold_percent: '85',
      });
      expect(saved.body).toMatchObject({
        similarityCheckEnabled: false,
        similarityBoilerplatePercent: 50,
        similarityThresholdPercent: 85,
      });
      const cleared = await patch({ similarity_threshold_percent: '' });
      expect(cleared.body).toMatchObject({
        similarityCheckEnabled: false,
        similarityThresholdPercent: null,
      });
      for (const [field, value] of [
        ['similarity_boilerplate_percent', '4'],
        ['similarity_boilerplate_percent', '101'],
        ['similarity_threshold_percent', '29'],
      ]) {
        expect((await patch({ [field]: value })).status).toBe(400);
      }
    });

    it('scans right away when staff ask', async () => {
      const { step } = await makeStep(SubmissionTypeEnum.PlainText);
      expect((await send(ta, 'post', `steps/${step.id}/scan`)).status).toBe(
        202,
      );
      const [job] = await jobs(step);
      expect(job.data).toEqual({ stepId: step.id, force: true });
    });
  });
});
