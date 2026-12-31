import path from 'path';
import { promises as fs } from 'fs';
import { createTestApp, type TestApp } from './helpers/app';
import { csrf, loginAs, type Agent } from './helpers/auth';
import {
  seedAssignment,
  seedCourse,
  seedLookupTypes,
  seedSolution,
  seedStep,
  seedSubmission,
  seedUser,
  type LookupTypes,
} from './helpers/factories';
import { Role } from '../src/users/enums/role.enum';
import { Step } from '../src/steps/entities/step.entity';
import { GraderConfig } from '../src/grader-configs/entities/grader-config.entity';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import type { Assignment } from '../src/assignments/entities/assignment.entity';
import { Course } from '../src/courses/entities/course.entity';
import { CourseMembership } from '../src/courses/entities/course-membership.entity';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import type { User } from '../src/users/entities/user.entity';
import { getGradingFilesDir } from '../src/common/functions/storagePaths';
import { getSystemDefaultConfig } from '../src/grader-configs/graderConfigStore';
import { closeLiveOutput } from '../src/labs/liveOutput';
import { Lab } from '../src/labs/entities/lab.entity';
import {
  type GraderCheck,
  graderFingerprint,
} from '../src/grader-configs/graderCheck';
import { gradingFileSha256 } from '../src/grader-images/graderImageRows';
import { StepsService } from '../src/steps/steps.service';
import { vi } from 'vitest';

/** What save-to-step answers (labs answer an id too). */
interface SavedBody {
  id: number;
  stepId: number;
  stepTitle: string;
  assignmentId: number;
  created: boolean;
  configId: number;
  configName: string;
}

const GRADER_ZIP = path.join(__dirname, 'testingZips/basic-grader.zip');

describe('Saving a lab to a step (e2e)', () => {
  let t: TestApp;
  let types: LookupTypes;
  let teacherUser: User;
  let teacher: Agent;
  let otherTeacher: Agent;
  let assignment: Assignment;
  let otherAssignment: Assignment;

  beforeAll(async () => {
    t = await createTestApp();
    const em = t.orm.em.fork();
    types = await seedLookupTypes(em);
    teacherUser = await seedUser(em, Role.TEACHER, 'labstep.teacher');
    const otherUser = await seedUser(em, Role.TEACHER, 'labstep.other');
    const course = await seedCourse(em, teacherUser, 'Intro to Python');
    assignment = await seedAssignment(em, course, { title: 'Loops' });
    const otherCourse = await seedCourse(em, otherUser, 'Not yours');
    otherAssignment = await seedAssignment(em, otherCourse);
    teacher = await loginAs(t.app, teacherUser.email);
    otherTeacher = await loginAs(t.app, otherUser.email);
  });

  afterAll(async () => {
    await closeLiveOutput();
    await t.close();
  });

  const post = async (
    agent: Agent,
    url: string,
    body: object,
    status: number,
  ) => {
    const res = await agent
      .post(url)
      .set('X-CSRF-Token', await csrf(agent))
      .send(body)
      .expect(status);
    return res as { body: SavedBody };
  };

  /** A lab with a grader, a build command and its own settings. */
  const labWithGrader = async (settings: object = {}) => {
    const lab = (await post(teacher, '/api/labs', { name: 'Loop grader' }, 201))
      .body as { id: number };
    await teacher
      .patch(`/api/labs/${lab.id}`)
      .set('X-CSRF-Token', await csrf(teacher))
      .send({
        settings: { command: 'bash teachers/check.sh', ...settings },
        buildCommand: 'echo build',
        totalPoints: 25,
      })
      .expect(200);
    await teacher
      .put(`/api/labs/${lab.id}/grader`)
      .set('X-CSRF-Token', await csrf(teacher))
      .attach('file', GRADER_ZIP)
      .expect(200);
    return lab;
  };

  const stepRow = (id: number) =>
    t.orm.em
      .fork()
      .findOneOrFail(
        Step,
        { id },
        { populate: ['gradingType', 'graderConfig', 'buildCommand'] },
      );

  const checkoffStep = (overrides: Parameters<typeof seedStep>[3] = {}) =>
    seedStep(
      t.orm.em.fork(),
      assignment,
      {
        gradingType: types.grading[GradingTypeEnum.CHECKOFF],
        submissionType: types.submission[SubmissionTypeEnum.FileUpload],
      },
      overrides,
    );

  it('lists your courses, their steps and how each config differs', async () => {
    const lab = await labWithGrader();
    const step = await checkoffStep({ title: 'Write a loop', order: 1 });
    // One student submitted; another was only checked off (a solution, no submission)
    const em = t.orm.em.fork();
    const submitter = await seedUser(em, Role.STUDENT, 'labstep.sub');
    await seedSubmission(em, await seedSolution(em, submitter, step));
    await seedSolution(em, teacherUser, step);

    const res = await teacher
      .get(`/api/labs/${lab.id}/step-targets`)
      .expect(200);
    const body = res.body as {
      configs: { isSystemDefault: boolean; differences: string[] }[];
      courses: { id: number; title: string }[];
      suggested: { courseId: number; assignmentId: number } | null;
    };
    expect(body.courses.map((c) => c.title)).toEqual(['Intro to Python']);
    const courseId = body.courses[0].id;
    expect(body.suggested?.courseId).toBe(courseId);

    // Then a level at a time
    const assignments = await teacher
      .get(`/api/labs/step-targets/courses/${courseId}`)
      .expect(200);
    expect(assignments.body).toContainEqual({
      id: assignment.id,
      title: 'Loops',
    });
    const steps = await teacher
      .get(`/api/labs/step-targets/assignments/${assignment.id}`)
      .expect(200);
    expect(steps.body).toContainEqual(
      expect.objectContaining({
        id: step.id,
        title: 'Write a loop',
        autograded: false,
        configName: null,
        submissionCount: 1,
      }),
    );
    // The lab changed the command, so the default no longer matches it
    const def = body.configs.find((c) => c.isSystemDefault);
    expect(def?.differences).toEqual(['Grader command']);

    await otherTeacher.get(`/api/labs/${lab.id}/step-targets`).expect(404);
    await otherTeacher
      .get(`/api/labs/step-targets/courses/${courseId}`)
      .expect(404);
    await otherTeacher
      .get(`/api/labs/step-targets/assignments/${assignment.id}`)
      .expect(404);
  });

  it('lists the most recently opened course first, and starts in the first with steps', async () => {
    const em = t.orm.em.fork();
    const owner = await seedUser(em, Role.TEACHER, 'labstep.recent');
    const stepTypes = {
      gradingType: types.grading[GradingTypeEnum.CHECKOFF],
      submissionType: types.submission[SubmissionTypeEnum.FileUpload],
    };
    const older = await seedCourse(em, owner, 'A course');
    const newer = await seedCourse(em, owner, 'B course');
    const empty = await seedCourse(em, owner, 'No steps');
    for (const course of [older, newer]) {
      await seedStep(em, await seedAssignment(em, course), stepTypes);
    }
    const agent = await loginAs(t.app, owner.email);
    const lab = (await post(agent, '/api/labs', { name: 'Recent' }, 201)).body;
    const targets = async () => {
      const res = await agent
        .get(`/api/labs/${lab.id}/step-targets`)
        .expect(200);
      const body = res.body as {
        courses: { id: number }[];
        suggested: { courseId: number } | null;
      };
      return {
        ids: body.courses.map((c) => c.id),
        startsIn: body.suggested?.courseId,
      };
    };
    expect(await targets()).toEqual({
      ids: [empty.id, newer.id, older.id],
      startsIn: newer.id,
    });
    await post(agent, `/api/courses/${older.id}/visit`, {}, 204);
    expect(await targets()).toEqual({
      ids: [older.id, empty.id, newer.id],
      startsIn: older.id,
    });
  });

  it('creates a draft step with a new config, a copy of the grader and the build command', async () => {
    const lab = await labWithGrader();
    const res = await post(
      teacher,
      `/api/labs/${lab.id}/save-to-step`,
      {
        target: 'new',
        assignmentId: assignment.id,
        config: 'new',
        configName: 'Loop checker',
      },
      201,
    );
    expect(res.body).toMatchObject({
      created: true,
      stepTitle: 'Loop grader',
      assignmentId: assignment.id,
      configName: 'Loop checker',
    });

    const step = await stepRow(res.body.stepId);
    expect(step).toMatchObject({
      isDraft: true,
      points: 25,
      buildCommand: 'echo build',
    });
    expect(step.gradingType.type).toBe(GradingTypeEnum.AUTOGRADE);
    expect(step.graderConfig?.command).toBe('bash teachers/check.sh');
    // The step has its own copy, so replacing the lab's zip can't break it
    expect(step.gradingFileName).toMatch(new RegExp(`^${step.id}_`));
    await fs.access(
      path.join(getGradingFilesDir(), step.gradingFileName ?? ''),
    );
    await fs.access(GRADER_ZIP);

    // The lab now points at the new config
    const after = await teacher.get(`/api/labs/${lab.id}`).expect(200);
    expect((after.body as { sourceConfigId: number }).sourceConfigId).toBe(
      res.body.configId,
    );
  });

  it('puts the grader on an existing step with an existing config as it is', async () => {
    const lab = await labWithGrader();
    const def = await getSystemDefaultConfig(t.orm.em.fork());
    const step = await checkoffStep({ points: 10 });
    const res = await post(
      teacher,
      `/api/labs/${lab.id}/save-to-step`,
      {
        target: 'existing',
        stepId: step.id,
        config: 'existing',
        configId: def.id,
      },
      201,
    );
    expect(res.body).toMatchObject({ created: false, stepId: step.id });

    const saved = await stepRow(step.id);
    expect(saved.gradingType.type).toBe(GradingTypeEnum.AUTOGRADE);
    // The app default is stored as no config
    expect(saved.graderConfig).toBeNull();
    // Points stay unless asked
    expect(saved.points).toBe(10);
    expect(saved.gradingFileName).toBeTruthy();
    // Using a config as it is leaves it alone
    const defAfter = await getSystemDefaultConfig(t.orm.em.fork());
    expect(defAfter.command).toBe(def.command);
  });

  it("overwrites your own config with the lab's settings when asked", async () => {
    const lab = await labWithGrader({ timeoutSeconds: 33 });
    const first = await post(
      teacher,
      `/api/labs/${lab.id}/save-to-step`,
      {
        target: 'new',
        assignmentId: assignment.id,
        config: 'new',
        configName: 'Shared config',
      },
      201,
    );
    await teacher
      .patch(`/api/labs/${lab.id}`)
      .set('X-CSRF-Token', await csrf(teacher))
      .send({ settings: { timeoutSeconds: 44 } })
      .expect(200);
    const step = await checkoffStep();

    await post(
      teacher,
      `/api/labs/${lab.id}/save-to-step`,
      {
        target: 'existing',
        stepId: step.id,
        config: 'existing',
        configId: first.body.configId,
        updateConfig: true,
        usePoints: true,
      },
      201,
    );
    const config = await t.orm.em
      .fork()
      .findOneOrFail(GraderConfig, { id: first.body.configId });
    expect(config.timeoutSeconds).toBe(44);
    const saved = await stepRow(step.id);
    expect(saved.graderConfig?.id).toBe(first.body.configId);
    expect(saved.points).toBe(25);
  });

  it('refuses without changing anything', async () => {
    const lab = await labWithGrader();
    const def = await getSystemDefaultConfig(t.orm.em.fork());
    const step = await checkoffStep();
    const configsBefore = await t.orm.em.fork().count(GraderConfig, {});

    // Another teacher's step or assignment
    await post(
      teacher,
      `/api/labs/${lab.id}/save-to-step`,
      {
        target: 'new',
        assignmentId: otherAssignment.id,
        config: 'new',
        configName: 'Nope',
      },
      404,
    );
    // Only admins may overwrite the app default
    await post(
      teacher,
      `/api/labs/${lab.id}/save-to-step`,
      {
        target: 'existing',
        stepId: step.id,
        config: 'existing',
        configId: def.id,
        updateConfig: true,
      },
      403,
    );
    // Someone else's lab
    await post(
      otherTeacher,
      `/api/labs/${lab.id}/save-to-step`,
      {
        target: 'new',
        assignmentId: otherAssignment.id,
        config: 'new',
        configName: 'Nope',
      },
      404,
    );
    // A lab with no grader yet
    const empty = (await post(teacher, '/api/labs', { name: 'Empty' }, 201))
      .body as { id: number };
    await post(
      teacher,
      `/api/labs/${empty.id}/save-to-step`,
      {
        target: 'new',
        assignmentId: assignment.id,
        config: 'new',
        configName: 'Nope',
      },
      400,
    );

    expect(await t.orm.em.fork().count(GraderConfig, {})).toBe(configsBefore);
    const untouched = await stepRow(step.id);
    expect(untouched.gradingType.type).toBe(GradingTypeEnum.CHECKOFF);
  });

  describe('when the step save fails', () => {
    afterEach(() => vi.restoreAllMocks());

    const failStepUpdate = () =>
      vi
        .spyOn(t.app.get(StepsService), 'update')
        .mockRejectedValueOnce(new Error('disk full'));

    it('removes the new draft step and the new config', async () => {
      const lab = await labWithGrader();
      const em = t.orm.em.fork();
      const [steps, configs] = await Promise.all([
        em.count(Step, {}),
        em.count(GraderConfig, {}),
      ]);
      failStepUpdate();
      await post(
        teacher,
        `/api/labs/${lab.id}/save-to-step`,
        {
          target: 'new',
          assignmentId: assignment.id,
          config: 'new',
          configName: 'Never kept',
        },
        500,
      );
      const after = t.orm.em.fork();
      expect(await after.count(Step, {})).toBe(steps);
      expect(await after.count(GraderConfig, {})).toBe(configs);
    });

    it('puts an overwritten config back', async () => {
      const lab = await labWithGrader({ timeoutSeconds: 70 });
      const first = await post(
        teacher,
        `/api/labs/${lab.id}/save-to-step`,
        {
          target: 'new',
          assignmentId: assignment.id,
          config: 'new',
          configName: 'Kept as it was',
        },
        201,
      );
      await teacher
        .patch(`/api/labs/${lab.id}`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ settings: { timeoutSeconds: 80 } })
        .expect(200);
      const step = await checkoffStep();

      failStepUpdate();
      await post(
        teacher,
        `/api/labs/${lab.id}/save-to-step`,
        {
          target: 'existing',
          stepId: step.id,
          config: 'existing',
          configId: first.body.configId,
          updateConfig: true,
        },
        500,
      );
      const config = await t.orm.em
        .fork()
        .findOneOrFail(GraderConfig, { id: first.body.configId });
      expect(config.timeoutSeconds).toBe(70);
      const untouched = await stepRow(step.id);
      expect(untouched.gradingType.type).toBe(GradingTypeEnum.CHECKOFF);
    });
  });

  describe('the grader check', () => {
    /** Leaves a check on the lab as the sandbox process would, for its real zip. */
    const passCheck = async (
      labId: number,
      over: Partial<GraderCheck> = {},
    ) => {
      const em = t.orm.em.fork();
      const lab = await em.findOneOrFail(Lab, { id: labId });
      const graderFileName = lab.graderFileName ?? '';
      const graderSha256 = await gradingFileSha256(graderFileName);
      const graderCheck: GraderCheck = {
        fingerprint: graderFingerprint(
          graderSha256,
          lab.buildCommand,
          lab.settings,
        ),
        graderSha256,
        graderFileName,
        passed: true,
        problems: [],
        notCovered: [],
        notCoveredCount: 0,
        runId: 1,
        sampleName: 'Full credit',
        checkedAt: new Date().toISOString(),
        confirmation: null,
        ...over,
      };
      await em.nativeUpdate(Lab, { id: labId }, { graderCheck });
    };
    const save = async (labId: number, body: object = {}) =>
      (
        await post(
          teacher,
          `/api/labs/${labId}/save-to-step`,
          {
            target: 'new',
            assignmentId: assignment.id,
            stepTitle: 'Checked',
            config: 'new',
            configName: 'Checked config',
            ...body,
          },
          201,
        )
      ).body as SavedBody & { graderState: string };
    const stateOf = async (stepId: number) => {
      const res = await teacher
        .get(`/api/labs/step-targets/assignments/${assignment.id}`)
        .expect(200);
      return (res.body as { id: number; graderState: string }[]).find(
        (step) => step.id === stepId,
      )?.graderState;
    };

    it('goes to the step with the grader it was for', async () => {
      const lab = await labWithGrader();
      await passCheck(lab.id);
      const saved = await save(lab.id);
      expect(saved.graderState).toBe('READY');
      expect((await stepRow(saved.stepId)).graderCheck?.passed).toBe(true);

      // Not something a step response tells anyone
      const step = await teacher.get(`/api/steps/${saved.stepId}`).expect(200);
      expect(step.body).not.toHaveProperty('graderCheck');
    });

    it.each<[string, Partial<GraderCheck>]>([
      ['failed', { passed: false, problems: ['no'] }],
      ['is of something else', { fingerprint: 'other' }],
      ['is not confirmed', { notCovered: ['a.go'], notCoveredCount: 1 }],
    ])('stays behind when it %s', async (_name, over) => {
      const lab = await labWithGrader();
      await passCheck(lab.id, over);
      const saved = await save(lab.id);
      expect(saved.graderState).toBe('NOT_CHECKED');
      expect((await stepRow(saved.stepId)).graderCheck).toBeNull();
    });

    it('stays behind when the step uses a config with other settings', async () => {
      const lab = await labWithGrader();
      await passCheck(lab.id);
      const config = await getSystemDefaultConfig(t.orm.em.fork());
      const saved = await save(lab.id, {
        config: 'existing',
        configId: config.id,
      });
      expect(saved.graderState).toBe('NOT_CHECKED');
    });

    it('makes the step wait after a change, until a new check passes', async () => {
      const lab = await labWithGrader();
      await passCheck(lab.id);
      const { stepId, configId } = await save(lab.id);
      expect(await stateOf(stepId)).toBe('READY');

      // Changing the config changes every step that uses it
      await teacher
        .patch(`/api/grader-configs/${configId}`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ command: 'bash teachers/new.sh' })
        .expect(200);
      expect(await stateOf(stepId)).toBe('WAITING');

      // An unchecked grader doesn't put it back to grading in one container
      await teacher
        .patch(`/api/labs/${lab.id}`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ settings: { command: 'bash teachers/new.sh' } })
        .expect(200);
      const again = {
        target: 'existing',
        stepId,
        config: 'existing',
        configId,
      };
      expect((await save(lab.id, again)).graderState).toBe('WAITING');

      await passCheck(lab.id);
      expect((await save(lab.id, again)).graderState).toBe('READY');
    });

    it('shows on step responses to course staff only', async () => {
      const lab = await labWithGrader();
      await passCheck(lab.id);
      const { stepId } = await save(lab.id);
      const plain = await checkoffStep();
      const em = t.orm.em.fork();
      await em.nativeUpdate(Step, { id: stepId }, { isDraft: false });
      const course = await em.findOneOrFail(Course, assignment.course.id);
      const ta = await seedUser(em, Role.STUDENT, 'labstep.ta');
      const student = await seedUser(em, Role.STUDENT, 'labstep.student');
      for (const [user, role] of [
        [ta, CourseMembershipRole.TEACHING_ASSISTANT],
        [student, CourseMembershipRole.STUDENT],
      ] as const) {
        em.persist(em.create(CourseMembership, { course, user, role }));
      }
      await em.flush();

      for (const agent of [teacher, await loginAs(t.app, ta.email)]) {
        const one = await agent.get(`/api/steps/${stepId}`).expect(200);
        expect(one.body).toMatchObject({ graderState: 'READY' });
        // The config stays an id: looking the state up doesn't load it into the response
        expect(
          typeof (one.body as { graderConfig: unknown }).graderConfig,
        ).toBe('number');
        const all = await agent
          .get(`/api/steps?assignmentId=${assignment.id}`)
          .expect(200);
        const states = new Map(
          (all.body as { id: number; graderState: string | null }[]).map(
            (step) => [step.id, step.graderState],
          ),
        );
        expect(states.get(stepId)).toBe('READY');
        expect(states.get(plain.id)).toBeNull();
      }

      const studentAgent = await loginAs(t.app, student.email);
      const seen = await studentAgent.get(`/api/steps/${stepId}`).expect(200);
      expect(seen.body).not.toHaveProperty('graderState');
      expect(seen.body).not.toHaveProperty('graderCheck');
    });

    it('turns off one container when it is saved to the step, and only then', async () => {
      const lab = await labWithGrader();
      const { stepId, configId } = await save(lab.id);
      await teacher
        .patch(`/api/steps/${stepId}`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ single_container: true })
        .expect(200);
      const target = {
        target: 'existing',
        stepId,
        config: 'existing',
        configId,
      };
      // Not checked, so nothing else could grade it
      expect((await save(lab.id, target)).graderState).toBe('SINGLE_CONTAINER');

      await passCheck(lab.id);
      expect((await save(lab.id, target)).graderState).toBe('READY');
      expect((await stepRow(stepId)).singleContainer).toBeNull();
    });

    it('runs the step in one container when asked, with or without a check', async () => {
      const lab = await labWithGrader();
      const { stepId, configId, graderState } = await save(lab.id, {
        singleContainer: true,
      });
      expect(graderState).toBe('SINGLE_CONTAINER');
      expect((await stepRow(stepId)).singleContainer).toMatchObject({
        userId: expect.any(Number) as number,
      });

      const target = {
        target: 'existing',
        stepId,
        config: 'existing',
        configId,
      };
      await passCheck(lab.id);
      const again = await save(lab.id, { ...target, singleContainer: true });
      expect(again.graderState).toBe('SINGLE_CONTAINER');
      // The check came along, so turning one container off leaves nothing waiting
      const off = await teacher
        .patch(`/api/steps/${stepId}`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ single_container: false })
        .expect(200);
      expect(off.body).toMatchObject({ graderState: 'READY' });

      await save(lab.id, { ...target, singleContainer: true });
      const back = await save(lab.id, { ...target, singleContainer: false });
      expect(back.graderState).toBe('READY');
    });

    it('says which steps a change to the config would hold', async () => {
      const lab = await labWithGrader();
      const unchecked = await save(lab.id);
      await passCheck(lab.id);
      const { configId } = unchecked;
      const checked = await save(lab.id, { config: 'existing', configId });

      const config = await teacher
        .get(`/api/grader-configs/${configId}`)
        .expect(200);
      expect(config.body).toMatchObject({ usageCount: 2, checkedStepCount: 1 });
      const targets = await teacher
        .get(`/api/labs/${lab.id}/step-targets`)
        .expect(200);
      expect(
        (targets.body as { configs: { id: number }[] }).configs.find(
          (option) => option.id === configId,
        ),
      ).toMatchObject({ stepCount: 2, checkedStepCount: 1 });
      const fromConfig = await post(
        teacher,
        '/api/labs',
        { name: 'From it', fromConfigId: configId },
        201,
      );
      expect(fromConfig.body).toMatchObject({
        canUpdateSourceConfig: true,
        sourceConfigCheckedStepCount: 1,
      });

      const states = async () => {
        const usage = await teacher
          .get(`/api/grader-configs/${configId}/usage`)
          .expect(200);
        const { items } = usage.body as {
          items: { stepId: number; graderState: string }[];
        };
        return new Map(items.map((step) => [step.stepId, step.graderState]));
      };
      expect((await states()).get(unchecked.stepId)).toBe('NOT_CHECKED');
      expect((await states()).get(checked.stepId)).toBe('READY');

      await teacher
        .patch(`/api/grader-configs/${configId}`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ memoryMb: 300 })
        .expect(200);
      expect((await states()).get(checked.stepId)).toBe('WAITING');
    });

    it('lists confirmations to platform admins and viewers', async () => {
      const lab = await labWithGrader();
      const url = '/api/grader-configs/check-confirmations';
      const confirmedAt = (day: number) => ({
        notCovered: ['main.go'],
        notCoveredCount: 25,
        confirmation: {
          userId: teacherUser.id,
          at: `2026-01-0${day}T00:00:00.000Z`,
        },
      });
      await passCheck(lab.id, confirmedAt(1));
      const older = await save(lab.id);
      await passCheck(lab.id, confirmedAt(2));
      const newer = await save(lab.id);
      // One that needed no confirmation is left out
      await passCheck(lab.id);
      await save(lab.id);

      const em = t.orm.em.fork();
      const list = async (agent: Agent, query: object = {}) =>
        (await agent.get(url).query(query).expect(200)).body as {
          total: number;
          totalPages: number;
          items: object[];
        };
      for (const role of [
        Role.PLATFORM_ADMIN,
        [Role.STUDENT, Role.PLATFORM_VIEWER],
      ]) {
        const user = await seedUser(em, role, 'labstep.platform');
        const agent = await loginAs(t.app, user.email);
        const all = await list(agent);
        expect(all.total).toBe(2);
        expect(all.items).toMatchObject([
          {
            stepId: newer.stepId,
            courseTitle: 'Intro to Python',
            assignmentTitle: 'Loops',
            confirmedByName: 'Test User',
            confirmedAt: '2026-01-02T00:00:00.000Z',
            notCovered: ['main.go'],
            notCoveredCount: 25,
          },
          { stepId: older.stepId },
        ]);
        expect(await list(agent, { page: 2, pageSize: 1 })).toMatchObject({
          total: 2,
          totalPages: 2,
          items: [{ stepId: older.stepId }],
        });
        expect((await list(agent, { search: 'PYTHON' })).total).toBe(2);
        expect((await list(agent, { search: 'labstep.teacher' })).total).toBe(
          2,
        );
        // Taken literally, not as a pattern
        expect((await list(agent, { search: '%' })).total).toBe(0);
        await agent.get(url).query({ pageSize: 1000 }).expect(400);
      }
      await teacher.get(url).expect(403);

      // Still listed, without a name, when the account is gone
      await passCheck(lab.id, {
        ...confirmedAt(3),
        confirmation: { userId: 999999, at: '2026-01-03T00:00:00.000Z' },
      });
      const orphan = await save(lab.id);
      const admin = await seedUser(em, Role.PLATFORM_ADMIN, 'labstep.admin');
      const { items } = await list(await loginAs(t.app, admin.email));
      expect(items[0]).toMatchObject({
        stepId: orphan.stepId,
        confirmedByName: null,
      });
    });
  });
});
