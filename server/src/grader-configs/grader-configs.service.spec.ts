import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { GraderConfigsService } from './grader-configs.service';
import type { GraderImageBuildsService } from '../grader-images/grader-image-builds.service';
import { stub } from '../test-utils/stub';
import { GraderConfig } from './entities/grader-config.entity';
import { PlatformSettings } from './entities/platform-settings.entity';
import { NetworkAccessEnum } from './enums/networkAccess.enum';
import { CreateGraderConfigDto } from './dto/grader-config.dto';
import {
  getPlatformSettings,
  getSystemDefaultConfig,
} from './graderConfigStore';
import { publishConcurrencyUpdate } from './concurrencySync';
import { APPROVED_GRADER_IMAGES } from './graderConfigDefaults';
import { User } from '../users/entities/user.entity';
import { Role } from '../users/enums/role.enum';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import {
  asEntityManager,
  createMockEntityManager,
} from '../test-utils/mock-entity-manager';

vi.mock('./concurrencySync', () => ({
  publishConcurrencyUpdate: vi.fn().mockResolvedValue(undefined),
  closeConcurrencyPublisher: vi.fn().mockResolvedValue(undefined),
}));

// The default config and platform caps are get-or-create helpers tested in graderConfigStore.spec;
// path validation and normalization stay real
vi.mock('./graderConfigStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./graderConfigStore')>();
  return {
    ...actual,
    getSystemDefaultConfig: vi.fn(),
    getPlatformSettings: vi.fn(),
  };
});

// The entities here are plain objects, not managed by an EntityManager, so assign() just copies
vi.mock('@mikro-orm/postgresql', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@mikro-orm/postgresql')>();
  return {
    ...actual,
    wrap: <T extends object>(entity: T) => ({
      assign: (data: Partial<T>) => Object.assign(entity, data),
    }),
  };
});

describe('GraderConfigsService', () => {
  const teacher: JwtPayload = {
    id: 5,
    email: 'teacher@test.local',
    roles: [Role.TEACHER],
  };
  const otherTeacher: JwtPayload = {
    id: 6,
    email: 'other@test.local',
    roles: [Role.TEACHER],
  };
  const admin: JwtPayload = {
    id: 1,
    email: 'admin@test.local',
    roles: [Role.PLATFORM_ADMIN],
  };
  const student: JwtPayload = {
    id: 9,
    email: 'student@test.local',
    roles: [Role.STUDENT],
  };

  const validValues = (): CreateGraderConfigDto => ({
    name: 'Python grader',
    description: 'Runs pytest',
    image: APPROVED_GRADER_IMAGES[0],
    networkAccess: NetworkAccessEnum.NONE,
    timeoutSeconds: 60,
    memoryMb: 256,
    inputFilePath: 'teachers/assignment.json',
    outputFilePath: 'out/out.json',
    reportFilePath: null,
    studentDir: 'student',
    graderDir: 'teachers',
    textAnswerFileName: 'answer.txt',
    command: 'bash teachers/run.sh',
    workingDir: '.',
    unwrapSingleFolder: true,
  });

  const makeConfig = (overrides: Partial<GraderConfig> = {}): GraderConfig =>
    Object.assign(new GraderConfig(), {
      id: 20,
      ...validValues(),
      isSystemDefault: false,
      owner: Object.assign(new User(), { id: teacher.id }),
      updatedAt: new Date('2026-09-01T00:00:00.000Z'),
      ...overrides,
    });

  let defaultConfig: GraderConfig;
  let settings: PlatformSettings;
  let em: ReturnType<typeof createMockEntityManager> & {
    execute: ReturnType<typeof vi.fn>;
  };
  let service: GraderConfigsService;
  let imageBuilds: {
    queueForConfig: ReturnType<typeof vi.fn>;
    buildsForConfig: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    defaultConfig = makeConfig({
      id: 1,
      name: 'App default',
      isSystemDefault: true,
      owner: null,
    });
    settings = Object.assign(new PlatformSettings(), {
      id: 1,
      maxGraderTimeoutSeconds: 600,
      maxGraderMemoryMb: 2048,
      maxUploadMb: 500,
    });
    vi.mocked(getSystemDefaultConfig).mockResolvedValue(defaultConfig);
    vi.mocked(getPlatformSettings).mockResolvedValue(settings);
    em = Object.assign(createMockEntityManager(), {
      execute: vi.fn().mockResolvedValue([]),
    });
    // Like em.create, build a real entity so property defaults (updatedAt) apply
    em.create.mockImplementation((_entity: unknown, data: object) =>
      Object.assign(new GraderConfig(), data),
    );
    imageBuilds = {
      queueForConfig: vi.fn().mockResolvedValue(undefined),
      buildsForConfig: vi.fn().mockResolvedValue({
        usesSetupImages: false,
        setupImage: null,
        steps: [],
      }),
    };
    service = new GraderConfigsService(
      asEntityManager(em),
      stub<GraderImageBuildsService>(imageBuilds),
    );
  });

  describe('access', () => {
    it('rejects students and TAs on every read', async () => {
      await expect(service.list(student)).rejects.toThrow(ForbiddenException);
      await expect(service.findOne(1, student)).rejects.toThrow(
        ForbiddenException,
      );
      await expect(service.limits(student)).rejects.toThrow(ForbiddenException);
      await expect(service.create(student, validValues())).rejects.toThrow(
        ForbiddenException,
      );
      expect(em.findOne).not.toHaveBeenCalled();
    });

    it("hides another teacher's config as not found", async () => {
      em.findOne.mockResolvedValue(makeConfig({ owner: { id: 99 } as User }));
      await expect(service.findOne(20, teacher)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('404s a missing config', async () => {
      await expect(service.findOne(404, teacher)).rejects.toThrow(
        'Grader config with id 404 not found',
      );
    });

    it("lets a platform admin see any teacher's config, read-only", async () => {
      em.findOne.mockResolvedValue(makeConfig());
      const dto = await service.findOne(20, admin);
      expect(dto.canEdit).toBe(false);
    });
  });

  describe('list', () => {
    it('puts the default first and counts steps with no config against the default', async () => {
      const own = makeConfig({ id: 21, name: 'Mine' });
      em.find.mockResolvedValue([own]);
      em.execute.mockResolvedValue([
        { config_id: null, n: 3 },
        { config_id: 1, n: 1 },
        { config_id: 21, n: 2 },
        // A config not in the list (e.g. stale) is counted but not returned
        { config_id: 77, n: 4 },
      ]);

      const result = await service.list(teacher);

      expect(em.find).toHaveBeenCalledWith(
        GraderConfig,
        { owner: teacher.id, isSystemDefault: false },
        { orderBy: { name: 'asc' } },
      );
      expect(em.execute).toHaveBeenCalledWith(
        expect.stringContaining('c."teacher_id" = ?'),
        [GradingTypeEnum.AUTOGRADE, teacher.id],
      );
      expect(result.map((c) => [c.id, c.usageCount, c.canEdit])).toEqual([
        [1, 4, false],
        [21, 2, true],
      ]);
      expect(result[0]).toMatchObject({
        description: 'Runs pytest',
        reportFilePath: null,
        updatedAt: '2026-09-01T00:00:00.000Z',
      });
    });

    it('counts across every course for a platform admin, who can edit the default', async () => {
      const result = await service.list(admin);
      const [sql, params] = em.execute.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain('and true');
      expect(params).toEqual([GradingTypeEnum.AUTOGRADE]);
      expect(result[0]).toMatchObject({ id: 1, canEdit: true, usageCount: 0 });
    });

    it('maps missing description and report path to null', async () => {
      defaultConfig.description = undefined;
      defaultConfig.reportFilePath = undefined;
      const [dto] = await service.list(teacher);
      expect(dto.description).toBeNull();
      expect(dto.reportFilePath).toBeNull();
    });
  });

  describe('usage', () => {
    const row = {
      step_id: '3',
      step_order: '2',
      assignment_id: '4',
      assignment_title: 'HW',
      course_id: '7',
      course_title: 'CS',
    };

    it('matches unconfigured steps for the default, scoped to the teacher', async () => {
      em.findOne.mockResolvedValue(defaultConfig);
      // The count, then the page itself
      em.execute
        .mockResolvedValueOnce([{ config_id: null, n: 31 }])
        .mockResolvedValueOnce([row]);

      const result = await service.usage(1, teacher, { page: 2, pageSize: 30 });

      const [sql, params] = em.execute.mock.calls[1] as [string, unknown[]];
      expect(sql).toContain('st."grader_config_id" is null or');
      expect(params).toEqual([
        GradingTypeEnum.AUTOGRADE,
        1,
        teacher.id,
        30,
        30,
      ]);
      expect(result).toEqual({
        page: 2,
        pageSize: 30,
        total: 31,
        totalPages: 2,
        items: [
          {
            stepId: 3,
            stepOrder: 2,
            assignmentId: 4,
            assignmentTitle: 'HW',
            courseId: 7,
            courseTitle: 'CS',
            graderState: null,
          },
        ],
      });
    });

    it('matches only the config itself for a teacher config, unscoped for an admin', async () => {
      em.findOne.mockResolvedValue(makeConfig());
      await service.usage(20, admin);
      const [sql, params] = em.execute.mock.calls[1] as [string, unknown[]];
      expect(sql).not.toContain('is null');
      expect(params).toEqual([GradingTypeEnum.AUTOGRADE, 20, 25, 0]);
    });
  });

  describe('create', () => {
    it('trims and normalizes values and owns the config', async () => {
      const result = await service.create(teacher, {
        ...validValues(),
        name: '  Spaced  ',
        description: '   ',
        inputFilePath: './teachers//assignment.json/',
        reportFilePath: ' logs/report.txt ',
        textAnswerFileName: ' answer.txt ',
        command: '  bash run.sh ',
        workingDir: './',
      });

      expect(em.create).toHaveBeenCalledWith(
        GraderConfig,
        expect.objectContaining({
          name: 'Spaced',
          description: null,
          inputFilePath: 'teachers/assignment.json',
          reportFilePath: 'logs/report.txt',
          textAnswerFileName: 'answer.txt',
          command: 'bash run.sh',
          workingDir: '.',
          isSystemDefault: false,
          owner: { id: teacher.id },
        }),
      );
      expect(em.persist).toHaveBeenCalled();
      expect(em.flush).toHaveBeenCalled();
      expect(result.name).toBe('Spaced');
    });

    it('leaves the activity log off unless asked', async () => {
      await service.create(teacher, validValues());
      expect(em.create).toHaveBeenCalledWith(
        GraderConfig,
        expect.objectContaining({
          recordActivity: false,
          recordFileOpens: false,
        }),
      );
    });

    it('turns on the activity log and file opens together', async () => {
      const result = await service.create(teacher, {
        ...validValues(),
        recordActivity: true,
        recordFileOpens: true,
      });
      expect(result).toMatchObject({
        recordActivity: true,
        recordFileOpens: true,
      });
    });

    it('ignores file opens without the activity log', async () => {
      await service.create(teacher, {
        ...validValues(),
        recordActivity: false,
        recordFileOpens: true,
      });
      expect(em.create).toHaveBeenCalledWith(
        GraderConfig,
        expect.objectContaining({ recordFileOpens: false }),
      );
    });

    it('collects every problem, including a blank name and the platform caps, into one 400', async () => {
      const err = await service
        .create(teacher, {
          ...validValues(),
          name: '   ',
          timeoutSeconds: 601,
          memoryMb: 4096,
          studentDir: 'teachers',
        })
        .catch((e: unknown) => e);

      expect(err).toBeInstanceOf(BadRequestException);
      const { message } = (err as BadRequestException).getResponse() as {
        message: string[];
      };
      expect(message).toEqual(
        expect.arrayContaining([
          'Name is required',
          'Time limit can be at most 600 seconds (the platform maximum)',
          'Memory limit can be at most 2048 MB (the platform maximum)',
          "The student folder and grader folder can't be the same or inside each other",
        ]),
      );
      expect(em.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('merges the change over the current values and re-validates', async () => {
      const config = makeConfig({ description: undefined });
      em.findOne.mockResolvedValue(config);

      const result = await service.update(20, teacher, {
        name: ' Renamed ',
        reportFilePath: '',
      });

      expect(config.name).toBe('Renamed');
      expect(config.reportFilePath).toBeNull();
      expect(config.command).toBe('bash teachers/run.sh');
      expect(em.flush).toHaveBeenCalled();
      expect(result.name).toBe('Renamed');
    });

    it('keeps the activity log settings when other fields change', async () => {
      const config = makeConfig({
        recordActivity: true,
        recordFileOpens: true,
      });
      em.findOne.mockResolvedValue(config);

      await service.update(20, teacher, { name: 'Renamed' });
      expect(config).toMatchObject({
        recordActivity: true,
        recordFileOpens: true,
      });

      // Turning the log off turns file opens off with it
      await service.update(20, teacher, { recordActivity: false });
      expect(config).toMatchObject({
        recordActivity: false,
        recordFileOpens: false,
      });
    });

    it('rejects an invalid merged value without saving', async () => {
      em.findOne.mockResolvedValue(makeConfig());
      await expect(
        service.update(20, teacher, { outputFilePath: '/etc/passwd' }),
      ).rejects.toThrow(BadRequestException);
      expect(em.flush).not.toHaveBeenCalled();
    });

    it('only lets platform admins change the default', async () => {
      em.findOne.mockResolvedValue(defaultConfig);
      await expect(service.update(1, teacher, { name: 'x' })).rejects.toThrow(
        'Only platform admins can change the app default config',
      );

      await service.update(1, admin, { timeoutSeconds: 30 });
      expect(defaultConfig.timeoutSeconds).toBe(30);
    });

    it("stops an admin from changing a teacher's config", async () => {
      em.findOne.mockResolvedValue(makeConfig());
      await expect(service.update(20, admin, { name: 'x' })).rejects.toThrow(
        'You can only change your own grader configs',
      );
    });
  });

  describe('duplicate', () => {
    it('copies the source into a new config owned by the user', async () => {
      em.findOne.mockResolvedValue(defaultConfig);
      const result = await service.duplicate(1, otherTeacher);

      expect(em.create).toHaveBeenCalledWith(
        GraderConfig,
        expect.objectContaining({
          name: 'Copy of App default',
          command: 'bash teachers/run.sh',
          isSystemDefault: false,
          owner: { id: otherTeacher.id },
        }),
      );
      expect(result.isSystemDefault).toBe(false);
    });

    it('copies the activity log settings', async () => {
      em.findOne.mockResolvedValue(
        Object.assign(defaultConfig, { recordActivity: true }),
      );
      await service.duplicate(1, otherTeacher);
      expect(em.create).toHaveBeenCalledWith(
        GraderConfig,
        expect.objectContaining({ recordActivity: true }),
      );
    });

    it('keeps the copied name within the 80 character column', async () => {
      em.findOne.mockResolvedValue(makeConfig({ name: 'n'.repeat(80) }));
      await service.duplicate(20, teacher);
      const data = em.create.mock.calls[0][1] as { name: string };
      expect(data.name).toHaveLength(80);
      expect(data.name.startsWith('Copy of ')).toBe(true);
    });
  });

  describe('remove', () => {
    it("can't delete the default", async () => {
      em.findOne.mockResolvedValue(defaultConfig);
      await expect(service.remove(1, admin)).rejects.toThrow(ConflictException);
    });

    it("stops an admin deleting a teacher's config", async () => {
      em.findOne.mockResolvedValue(makeConfig());
      await expect(service.remove(20, admin)).rejects.toThrow(
        'You can only delete your own configs',
      );
      expect(em.remove).not.toHaveBeenCalled();
    });

    it('refuses while steps still use the config, with a pluralized count', async () => {
      em.findOne.mockResolvedValue(makeConfig());
      em.execute.mockResolvedValueOnce([{ n: 1 }]);
      await expect(service.remove(20, teacher)).rejects.toThrow(
        'This config is used by 1 step. Switch them to another config first.',
      );
      em.execute.mockResolvedValueOnce([{ n: 3 }]);
      await expect(service.remove(20, teacher)).rejects.toThrow(
        'used by 3 steps.',
      );
      expect(em.remove).not.toHaveBeenCalled();
    });

    it('deletes an unused config', async () => {
      const config = makeConfig();
      em.findOne.mockResolvedValue(config);
      em.execute.mockResolvedValueOnce([]);
      await service.remove(20, teacher);
      expect(em.execute).toHaveBeenCalledWith(expect.any(String), [20]);
      expect(em.remove).toHaveBeenCalledWith(config);
      expect(em.flush).toHaveBeenCalled();
    });
  });

  describe('limits', () => {
    it('returns the platform caps and approved images for teachers without host internals', async () => {
      await expect(service.limits(teacher)).resolves.toEqual({
        maxGraderTimeoutSeconds: 600,
        maxGraderMemoryMb: 2048,
        maxUploadMb: 500,
        maxBuildSeconds: 900,
        maxBuildMemoryMb: 2048,
        maxImageMb: 4096,
        sandboxShellEnabled: true,
        agentAccessEnabled: true,
        maxSandboxSessions: 2,
        gradingConcurrency: 1,
        sandboxConcurrency: 1,
        graderCpuLimit: 1,
        dockerEnabled: false,
        approvedImages: [...APPROVED_GRADER_IMAGES],
        images: expect.any(Array),
      });
    });

    it('includes detected host specs and capacity recommendations for platform admins', async () => {
      em.findOne.mockResolvedValueOnce({
        data: {
          images: [],
          hostResources: { cpuCores: 8, memoryMb: 16384 },
          disk: {
            path: '/var/lib/docker',
            freeBytes: 50 * 1024 * 1024 * 1024,
            totalBytes: 100 * 1024 * 1024 * 1024,
            usedBytes: 50 * 1024 * 1024 * 1024,
          },
        },
      });
      const result = await service.limits(admin);
      expect(result.hostResources).toEqual({
        cpuCores: 8,
        memoryMb: 16384,
        freeDiskMb: 51200,
        totalDiskMb: 102400,
        source: 'docker',
      });
      expect(result.recommendedCapacity).toMatchObject({
        gradingConcurrency: 6,
        sandboxConcurrency: 2,
        graderCpuLimit: 1.5,
      });
    });

    it('updates runner dials and publishes live concurrency updates', async () => {
      const updated = await service.updateLimits(admin, {
        gradingConcurrency: 4,
        sandboxConcurrency: 2,
        graderCpuLimit: 1.5,
        maxSandboxSessions: 5,
      });
      expect(updated).toMatchObject({
        gradingConcurrency: 4,
        sandboxConcurrency: 2,
        graderCpuLimit: 1.5,
        maxSandboxSessions: 5,
      });
      expect(publishConcurrencyUpdate).toHaveBeenCalledWith({
        gradingConcurrency: 4,
        sandboxConcurrency: 2,
      });
    });

    it('describes every approved image, in the same order', async () => {
      const { images, approvedImages } = await service.limits(teacher);
      expect(images.map((image) => image.image)).toEqual(approvedImages);
      expect(images.find((image) => image.image === 'ubuntu:24.04')).toEqual({
        image: 'ubuntu:24.04',
        name: 'Ubuntu (minimal)',
        environment: 'Ubuntu 24.04 LTS',
        description: expect.stringContaining('setup command'),
        included: expect.arrayContaining(['Python 3.12', 'apt-get']),
      });
    });

    it('updates only the caps that were sent', async () => {
      await expect(
        service.updateLimits(admin, { maxGraderMemoryMb: 1024 }),
      ).resolves.toMatchObject({
        maxGraderTimeoutSeconds: 600,
        maxGraderMemoryMb: 1024,
      });
      await service.updateLimits(admin, { maxGraderTimeoutSeconds: 30 });
      expect(settings).toMatchObject({
        maxGraderTimeoutSeconds: 30,
        maxGraderMemoryMb: 1024,
        maxUploadMb: 500,
      });
      expect(em.flush).toHaveBeenCalledTimes(2);
    });

    it('updates the upload maximum on its own', async () => {
      await expect(
        service.updateLimits(admin, { maxUploadMb: 250 }),
      ).resolves.toMatchObject({ maxUploadMb: 250, maxGraderMemoryMb: 2048 });
      expect(settings.maxUploadMb).toBe(250);
    });
  });

  describe('resolveForStep', () => {
    it('stores null for "use the default" without a lookup', async () => {
      await expect(
        service.resolveForStep(null, teacher.id),
      ).resolves.toBeNull();
      expect(em.findOne).not.toHaveBeenCalled();
    });

    it('rejects an unknown config id', async () => {
      await expect(service.resolveForStep(404, teacher.id)).rejects.toThrow(
        new BadRequestException('Grader config 404 not found'),
      );
    });

    it('stores null when the default is picked explicitly', async () => {
      em.findOne.mockResolvedValue(defaultConfig);
      await expect(service.resolveForStep(1, teacher.id)).resolves.toBeNull();
    });

    it("accepts the course teacher's config and rejects anyone else's", async () => {
      const config = makeConfig();
      em.findOne.mockResolvedValue(config);
      await expect(service.resolveForStep(20, teacher.id)).resolves.toBe(
        config,
      );
      await expect(service.resolveForStep(20, otherTeacher.id)).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});
