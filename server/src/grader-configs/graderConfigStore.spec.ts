import {
  type EntityManager,
  UniqueConstraintViolationException,
} from '@mikro-orm/core';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  getPlatformSettings,
  limitsForThisServer,
  getSystemDefaultConfig,
  normalizeWorkspacePath,
  resolveConfigForStep,
  resolveGraderConfig,
  validateGraderConfigPaths,
  type GraderConfigPaths,
} from './graderConfigStore';
import { GraderConfig } from './entities/grader-config.entity';
import {
  PLATFORM_SETTINGS_ID,
  PlatformSettings,
} from './entities/platform-settings.entity';
import {
  BUILT_IN_GRADER_CONFIG,
  DEFAULT_PLATFORM_LIMITS,
} from './graderConfigDefaults';
import { NetworkAccessEnum } from './enums/networkAccess.enum';
import { Step } from '../steps/entities/step.entity';
import {
  asEntityManager,
  createMockEntityManager,
  type MockEntityManager,
} from '../test-utils/mock-entity-manager';

const makeConfig = (overrides: Partial<GraderConfig> = {}): GraderConfig =>
  Object.assign(new GraderConfig(), {
    ...BUILT_IN_GRADER_CONFIG,
    id: 10,
    name: 'Custom',
    isSystemDefault: false,
    ...overrides,
  });

const makeLimits = (
  overrides: Partial<PlatformSettings> = {},
): PlatformSettings =>
  Object.assign(new PlatformSettings(), {
    id: PLATFORM_SETTINGS_ID,
    ...DEFAULT_PLATFORM_LIMITS,
    ...overrides,
  });

const validPaths = (
  overrides: Partial<GraderConfigPaths> = {},
): GraderConfigPaths => ({
  inputFilePath: BUILT_IN_GRADER_CONFIG.inputFilePath,
  outputFilePath: BUILT_IN_GRADER_CONFIG.outputFilePath,
  reportFilePath: BUILT_IN_GRADER_CONFIG.reportFilePath,
  studentDir: BUILT_IN_GRADER_CONFIG.studentDir,
  graderDir: BUILT_IN_GRADER_CONFIG.graderDir,
  textAnswerFileName: BUILT_IN_GRADER_CONFIG.textAnswerFileName,
  workingDir: BUILT_IN_GRADER_CONFIG.workingDir,
  ...overrides,
});

describe('graderConfigStore', () => {
  let em: MockEntityManager;
  let coreEm: EntityManager;

  beforeEach(() => {
    em = createMockEntityManager();
    coreEm = asEntityManager(em);
  });

  describe('getSystemDefaultConfig', () => {
    it('returns the existing default without creating one', async () => {
      const existing = makeConfig({ id: 1, isSystemDefault: true });
      em.findOne.mockResolvedValue(existing);

      await expect(getSystemDefaultConfig(coreEm)).resolves.toBe(existing);
      expect(em.findOne).toHaveBeenCalledWith(
        GraderConfig,
        { isSystemDefault: true },
        { orderBy: { id: 'asc' } },
      );
      expect(em.create).not.toHaveBeenCalled();
      expect(em.flush).not.toHaveBeenCalled();
    });

    it('creates the default from built-in values when missing', async () => {
      em.findOne.mockResolvedValue(null);

      const created = await getSystemDefaultConfig(coreEm);

      expect(em.create).toHaveBeenCalledWith(GraderConfig, {
        ...BUILT_IN_GRADER_CONFIG,
        isSystemDefault: true,
        owner: null,
      });
      expect(em.persist).toHaveBeenCalledWith(created);
      expect(em.flush).toHaveBeenCalledTimes(1);
      expect(created).toMatchObject({ isSystemDefault: true, owner: null });
    });
  });

  describe('getPlatformSettings', () => {
    it('returns existing settings', async () => {
      const existing = makeLimits({ maxGraderMemoryMb: 4096 });
      em.findOne.mockResolvedValue(existing);

      await expect(getPlatformSettings(coreEm)).resolves.toBe(existing);
      expect(em.findOne).toHaveBeenCalledWith(PlatformSettings, {
        id: PLATFORM_SETTINGS_ID,
      });
      expect(em.create).not.toHaveBeenCalled();
    });

    it("uses another request's row when both add it at once", async () => {
      const theirs = makeLimits({ maxGraderMemoryMb: 4096 });
      em.findOne.mockResolvedValue(null);
      em.flush.mockRejectedValue(
        new UniqueConstraintViolationException(new Error('duplicate key')),
      );
      em.findOneOrFail.mockResolvedValue(theirs);

      await expect(getPlatformSettings(coreEm)).resolves.toBe(theirs);
    });

    it('passes on any other failure to save the row', async () => {
      em.findOne.mockResolvedValue(null);
      em.flush.mockRejectedValue(new Error('db down'));

      await expect(getPlatformSettings(coreEm)).rejects.toThrow('db down');
    });

    it('creates the settings row with limits for this server when missing', async () => {
      em.findOne.mockResolvedValue(null);

      const created = await getPlatformSettings(coreEm);

      expect(em.create).toHaveBeenCalledWith(PlatformSettings, {
        id: PLATFORM_SETTINGS_ID,
        ...DEFAULT_PLATFORM_LIMITS,
        ...limitsForThisServer(),
      });
      expect(em.persist).toHaveBeenCalledWith(created);
      expect(em.flush).toHaveBeenCalledTimes(1);
    });
  });

  describe('resolveGraderConfig', () => {
    it('copies every config field', () => {
      const config = makeConfig({
        networkAccess: NetworkAccessEnum.FULL,
        reportFilePath: 'out/report.txt',
        command: 'node grade.js',
        workingDir: 'teachers',
        unwrapSingleFolder: false,
      });

      expect(resolveGraderConfig(config, makeLimits())).toEqual({
        configId: 10,
        name: 'Custom',
        isSystemDefault: false,
        image: BUILT_IN_GRADER_CONFIG.image,
        networkAccess: NetworkAccessEnum.FULL,
        timeoutSeconds: 200,
        memoryMb: 512,
        cpuLimit: 1,
        requestedTimeoutSeconds: 200,
        requestedMemoryMb: 512,
        inputFilePath: 'teachers/assignment.json',
        outputFilePath: 'out/out.json',
        reportFilePath: 'out/report.txt',
        studentDir: 'student',
        graderDir: 'teachers',
        textAnswerFileName: 'answer.txt',
        command: 'node grade.js',
        workingDir: 'teachers',
        unwrapSingleFolder: false,
        recordActivity: false,
        recordFileOpens: false,
        setupCommand: null,
        allowDocker: false,
        dockerImages: null,
        shareSubmission: false,
        studentNetwork: 'NONE',
        studentMemoryMb: 512,
        buildCommand: null,
      });
    });

    it('gives configs from before isolation the defaults, and caps the student memory', () => {
      const { studentMemoryMb: _memory, ...old } = makeConfig();
      expect(resolveGraderConfig(old, makeLimits())).toMatchObject({
        shareSubmission: false,
        studentNetwork: 'NONE',
        studentMemoryMb: 512,
      });
      expect(
        resolveGraderConfig(
          makeConfig({ studentMemoryMb: 4096 }),
          makeLimits({ maxGraderMemoryMb: 1024 }),
        ).studentMemoryMb,
      ).toBe(1024);
    });

    it('copies the Docker settings, with the platform image cap for its images', () => {
      expect(
        resolveGraderConfig(
          makeConfig({ allowDocker: true, dockerImages: 'postgres:17' }),
          makeLimits({ maxImageMb: 1234 }),
        ),
      ).toMatchObject({
        allowDocker: true,
        dockerImages: 'postgres:17',
        maxDockerImageMb: 1234,
      });
    });

    it('carries the activity log settings', () => {
      expect(
        resolveGraderConfig(
          makeConfig({ recordActivity: true, recordFileOpens: true }),
          makeLimits(),
        ),
      ).toMatchObject({ recordActivity: true, recordFileOpens: true });
    });

    it('never records file opens without the activity log', () => {
      expect(
        resolveGraderConfig(
          makeConfig({ recordActivity: false, recordFileOpens: true }),
          makeLimits(),
        ).recordFileOpens,
      ).toBe(false);
    });

    it('clamps timeout and memory to the platform caps and keeps what was requested', () => {
      const config = makeConfig({ timeoutSeconds: 900, memoryMb: 8192 });
      const resolved = resolveGraderConfig(
        config,
        makeLimits({ maxGraderTimeoutSeconds: 300, maxGraderMemoryMb: 1024 }),
      );

      expect(resolved.timeoutSeconds).toBe(300);
      expect(resolved.memoryMb).toBe(1024);
      expect(resolved.requestedTimeoutSeconds).toBe(900);
      expect(resolved.requestedMemoryMb).toBe(8192);
    });

    it('clamps each limit independently', () => {
      const resolved = resolveGraderConfig(
        makeConfig({ timeoutSeconds: 100, memoryMb: 4096 }),
        makeLimits({ maxGraderTimeoutSeconds: 600, maxGraderMemoryMb: 2048 }),
      );
      expect(resolved.timeoutSeconds).toBe(100);
      expect(resolved.memoryMb).toBe(2048);
    });

    it('does not clamp values exactly at the cap', () => {
      const resolved = resolveGraderConfig(
        makeConfig({ timeoutSeconds: 600, memoryMb: 2048 }),
        makeLimits(),
      );
      expect(resolved.timeoutSeconds).toBe(600);
      expect(resolved.memoryMb).toBe(2048);
    });

    it('applies a cap lowered after the config was saved', () => {
      const resolved = resolveGraderConfig(
        makeConfig({ timeoutSeconds: 200, memoryMb: 512 }),
        makeLimits({ maxGraderTimeoutSeconds: 30, maxGraderMemoryMb: 128 }),
      );
      expect(resolved.timeoutSeconds).toBe(30);
      expect(resolved.memoryMb).toBe(128);
    });

    it.each([undefined, null])(
      'normalizes a %s report path to null',
      (reportFilePath) => {
        const resolved = resolveGraderConfig(
          makeConfig({ reportFilePath }),
          makeLimits(),
        );
        expect(resolved.reportFilePath).toBeNull();
      },
    );

    it('keeps the system-default flag', () => {
      const resolved = resolveGraderConfig(
        makeConfig({ isSystemDefault: true }),
        makeLimits(),
      );
      expect(resolved.isSystemDefault).toBe(true);
    });
  });

  describe('resolveConfigForStep', () => {
    it("uses the step's own config", async () => {
      const config = makeConfig({ timeoutSeconds: 1000 });
      em.findOneOrFail.mockResolvedValue({ id: 3, graderConfig: config });
      em.findOne.mockResolvedValue(makeLimits());

      const resolved = await resolveConfigForStep(coreEm, 3);

      expect(em.findOneOrFail).toHaveBeenCalledWith(
        Step,
        { id: 3 },
        { populate: ['graderConfig'] },
      );
      expect(resolved.configId).toBe(10);
      expect(resolved.timeoutSeconds).toBe(600);
      expect(resolved.requestedTimeoutSeconds).toBe(1000);
      // only the platform settings lookup, no default-config lookup
      expect(em.findOne).toHaveBeenCalledTimes(1);
      expect(em.findOne).toHaveBeenCalledWith(PlatformSettings, {
        id: PLATFORM_SETTINGS_ID,
      });
    });

    it.each([null, undefined])(
      'falls back to the existing app default when the step config is %s',
      async (graderConfig) => {
        const defaultConfig = makeConfig({
          id: 1,
          name: 'App default',
          isSystemDefault: true,
        });
        em.findOneOrFail.mockResolvedValue({ id: 3, graderConfig });
        em.findOne.mockImplementation((entity: unknown) =>
          Promise.resolve(
            entity === GraderConfig ? defaultConfig : makeLimits(),
          ),
        );

        const resolved = await resolveConfigForStep(coreEm, 3);

        expect(resolved.configId).toBe(1);
        expect(resolved.isSystemDefault).toBe(true);
        expect(em.create).not.toHaveBeenCalled();
      },
    );

    it('creates both the app default and platform settings when neither exists', async () => {
      em.findOneOrFail.mockResolvedValueOnce({ id: 3, graderConfig: null });
      em.findOne.mockResolvedValue(null);

      const resolved = await resolveConfigForStep(coreEm, 3);

      expect(em.create).toHaveBeenCalledWith(
        GraderConfig,
        expect.objectContaining({ isSystemDefault: true, owner: null }),
      );
      expect(em.create).toHaveBeenCalledWith(
        PlatformSettings,
        expect.objectContaining({ id: PLATFORM_SETTINGS_ID }),
      );
      expect(em.flush).toHaveBeenCalledTimes(2);
      expect(resolved).toMatchObject({
        name: BUILT_IN_GRADER_CONFIG.name,
        isSystemDefault: true,
        timeoutSeconds: BUILT_IN_GRADER_CONFIG.timeoutSeconds,
        memoryMb: BUILT_IN_GRADER_CONFIG.memoryMb,
        reportFilePath: null,
      });
    });

    it('propagates a missing step', async () => {
      em.findOneOrFail.mockRejectedValue(new Error('Step not found'));
      await expect(resolveConfigForStep(coreEm, 404)).rejects.toThrow(
        'Step not found',
      );
      expect(em.findOne).not.toHaveBeenCalled();
    });
  });

  describe('normalizeWorkspacePath', () => {
    it.each([
      ['./student', 'student'],
      ['student/', 'student'],
      ['a//b///c', 'a/b/c'],
      ['./a/./b/.', 'a/b'],
      ['  out/out.json  ', 'out/out.json'],
      ['.', '.'],
      ['./', '.'],
      ['', '.'],
      ['   ', '.'],
      ['a/../b', 'a/../b'],
    ])('normalizes %j to %j', (input, expected) => {
      expect(normalizeWorkspacePath(input)).toBe(expected);
    });
  });

  describe('validateGraderConfigPaths', () => {
    it('accepts the built-in defaults', () => {
      expect(validateGraderConfigPaths(validPaths())).toEqual([]);
    });

    it('accepts a valid report file path', () => {
      expect(
        validateGraderConfigPaths(
          validPaths({ reportFilePath: 'out/report.txt' }),
        ),
      ).toEqual([]);
    });

    it.each([undefined, null, '', '   '])(
      'skips report checks for report path %j',
      (reportFilePath) => {
        expect(
          validateGraderConfigPaths(validPaths({ reportFilePath })),
        ).toEqual([]);
      },
    );

    it('requires non-empty paths', () => {
      const errors = validateGraderConfigPaths(
        validPaths({ studentDir: '  ' }),
      );
      expect(errors).toContain('Student folder is required');
    });

    it('rejects paths over 200 characters', () => {
      const errors = validateGraderConfigPaths(
        validPaths({ inputFilePath: `teachers/${'a'.repeat(200)}` }),
      );
      expect(errors).toContain('Input file must be at most 200 characters');
    });

    it('accepts a path of exactly 200 characters', () => {
      const errors = validateGraderConfigPaths(
        validPaths({ inputFilePath: `teachers/${'a'.repeat(191)}` }),
      );
      expect(errors).toEqual([]);
    });

    it.each(['/etc/passwd', 'teachers\\in.json'])(
      'rejects absolute or backslash path %j',
      (inputFilePath) => {
        const errors = validateGraderConfigPaths(validPaths({ inputFilePath }));
        expect(errors).toContain(
          'Input file must be a relative path inside the workspace (use forward slashes, no leading /)',
        );
      },
    );

    it('rejects unsafe characters', () => {
      const errors = validateGraderConfigPaths(
        validPaths({ outputFilePath: 'out/out file.json' }),
      );
      expect(errors).toContain(
        'Output file may only contain letters, numbers, ".", "_", "-" and "/"',
      );
    });

    it('rejects ".." segments', () => {
      const errors = validateGraderConfigPaths(
        validPaths({ graderDir: 'teachers/../..' }),
      );
      expect(errors).toContain(
        'Grader folder can\'t use ".." to leave the workspace',
      );
    });

    it('allows dots that are not a ".." segment', () => {
      expect(
        validateGraderConfigPaths(
          validPaths({ inputFilePath: 'teachers/..x' }),
        ),
      ).toEqual([]);
    });

    it('rejects the workspace root for folders and files', () => {
      const errors = validateGraderConfigPaths(
        validPaths({ studentDir: './' }),
      );
      expect(errors).toContain("Student folder can't be the workspace root");
    });

    it('allows the workspace root as the working directory', () => {
      expect(
        validateGraderConfigPaths(validPaths({ workingDir: './' })),
      ).toEqual([]);
    });

    it('validates the working directory like other paths', () => {
      const errors = validateGraderConfigPaths(
        validPaths({ workingDir: '../outside' }),
      );
      expect(errors).toContain(
        'Working directory can\'t use ".." to leave the workspace',
      );
    });

    it('rejects a report path at the workspace root', () => {
      const errors = validateGraderConfigPaths(
        validPaths({ reportFilePath: '.' }),
      );
      expect(errors).toContain("Report file can't be the workspace root");
    });

    it.each(['sub/answer.txt', 'answer txt', ''])(
      'rejects text answer file name %j',
      (textAnswerFileName) => {
        const errors = validateGraderConfigPaths(
          validPaths({ textAnswerFileName }),
        );
        expect(errors).toContain(
          'Text answer file name must be a plain file name (letters, numbers, ".", "_", "-")',
        );
      },
    );

    it('trims the text answer file name', () => {
      expect(
        validateGraderConfigPaths(
          validPaths({ textAnswerFileName: ' a.txt ' }),
        ),
      ).toEqual([]);
    });

    it.each([
      ['the same', 'work', 'work'],
      ['grader inside student', 'work', 'work/grader'],
      ['student inside grader', 'grader/student', 'grader'],
      ['the same after normalizing', './work/', 'work'],
    ])(
      'rejects student and grader folders that are %s',
      (_label, studentDir, graderDir) => {
        const errors = validateGraderConfigPaths(
          validPaths({
            studentDir,
            graderDir,
            inputFilePath: 'io/in.json',
            outputFilePath: 'io/out.json',
          }),
        );
        expect(errors).toContain(
          "The student folder and grader folder can't be the same or inside each other",
        );
      },
    );

    it('treats sibling folders with a shared prefix as separate', () => {
      expect(
        validateGraderConfigPaths(
          validPaths({ studentDir: 'student', graderDir: 'student-grader' }),
        ),
      ).toEqual([]);
    });

    it.each([
      ['Input file', { inputFilePath: 'student/in.json' }],
      ['Output file', { outputFilePath: 'student/out.json' }],
      ['Report file', { reportFilePath: 'student/report.txt' }],
    ] satisfies [string, Partial<GraderConfigPaths>][])(
      'rejects %s inside the student folder',
      (label, overrides) => {
        const errors = validateGraderConfigPaths(validPaths(overrides));
        expect(errors).toContain(
          `${label} can't be inside the student folder, or a student could supply it in their submission`,
        );
      },
    );

    it('rejects a file that is the student folder itself', () => {
      const errors = validateGraderConfigPaths(
        validPaths({ outputFilePath: 'student' }),
      );
      expect(errors).toContain(
        "Output file can't be inside the student folder, or a student could supply it in their submission",
      );
    });

    it('rejects identical input and output files (after normalizing)', () => {
      const errors = validateGraderConfigPaths(
        validPaths({
          inputFilePath: 'teachers/io.json',
          outputFilePath: './teachers//io.json',
        }),
      );
      expect(errors).toContain(
        "The input and output files can't be the same file",
      );
    });

    it.each([
      ['input', 'teachers/assignment.json'],
      ['output', 'out/out.json'],
    ])(
      'rejects a report file equal to the %s file',
      (_label, reportFilePath) => {
        const errors = validateGraderConfigPaths(
          validPaths({ reportFilePath }),
        );
        expect(errors).toContain(
          "The report file can't be the input or output file",
        );
      },
    );

    it('collects multiple errors at once', () => {
      const errors = validateGraderConfigPaths(
        validPaths({
          studentDir: '/abs dir',
          inputFilePath: '',
          textAnswerFileName: 'a/b',
        }),
      );
      expect(errors.length).toBeGreaterThanOrEqual(4);
      expect(errors).toContain('Input file is required');
    });
  });
});
