import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager, wrap } from '@mikro-orm/postgresql';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';
import type { JwtPayload } from '../common/types/JwtPayload.interface';
import { User } from '../users/entities/user.entity';
import { GraderConfig } from '../grader-configs/entities/grader-config.entity';
import { GraderConfigsService } from '../grader-configs/grader-configs.service';
import {
  getPlatformSettings,
  getSystemDefaultConfig,
} from '../grader-configs/graderConfigStore';
import {
  graderFingerprint,
  needsConfirmation,
} from '../grader-configs/graderCheck';
import {
  checkGraderSettings,
  checkIsolation,
  normalizeGraderSettings,
  pickGraderSettings,
} from '../grader-configs/graderConfigValues';
import {
  getGradingFilesDir,
  getLabRunDir,
  getLabSamplesDir,
  uniqueZipName,
} from '../common/functions/storagePaths';
import { moveUploadedFile } from '../common/uploads/moveUploadedFile';
import { isZipUpload } from '../common/uploads/zip-file.pipe';
import { GradingStatusEnum } from '../submissions/enums/gradingStatus.enum';
import { currentLogContext } from '../logging/logContext';
import { stackOf } from '../logging/stackOf';
import { queuePositions } from '../common/functions/queuePositions';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { Step } from '../steps/entities/step.entity';
import { Lab } from './entities/lab.entity';
import { LabSample } from './entities/lab-sample.entity';
import { LabRun } from './entities/lab-run.entity';
import { LabSampleKindEnum } from './enums/labSampleKind.enum';
import { LabRunQueueService } from './lab-run-queue.service';
import {
  CheckpointDiffDto,
  CheckpointFileDiffDto,
  CheckpointFileDto,
  CheckpointTreeDto,
  CreateLabDto,
  CreateLabSampleDto,
  LabDto,
  LabGraderCheckDto,
  LabRunDetailDto,
  LabRunsResponseDto,
  LabRunSummaryDto,
  LabSampleDto,
  LabSummaryDto,
  RunLabDto,
  SavedLabConfigDto,
  SaveLabConfigDto,
  UpdateLabDto,
  UpdateLabSampleDto,
} from './dto/lab.dto';
import { toLabRunDetail, toLabRunSummary } from './labRunDto';
import {
  removeLabGraderIfUnused,
  resolveLabConfig,
} from '../sandbox/labRunner';
import {
  checkpointExists,
  checkpointPath,
  CHECKPOINTS,
  diffCheckpointFile,
  diffTrees,
  isCheckpointName,
  readCheckpointFile,
  readCheckpointTree,
  type CheckpointName,
} from './checkpoints';

/** At most this many of a lab's runs may wait or run at once. */
export const MAX_ACTIVE_RUNS_PER_LAB = 25;
export const MAX_SAMPLES_PER_LAB = 50;

/**
 * The grading playground for teachers: labs, their samples and runs. Each teacher sees only
 * their own labs; anyone else gets a 404. Runs are queued here and run by the sandbox
 * process (see LabRunWorker).
 */
@Injectable()
export class LabsService {
  private readonly logger = new Logger(LabsService.name);

  constructor(
    private readonly em: EntityManager,
    private readonly queue: LabRunQueueService,
    private readonly configs: GraderConfigsService,
  ) {}

  private async findOwned(id: number, user: JwtPayload): Promise<Lab> {
    const lab = await this.em.findOne(
      Lab,
      { id, owner: user.id },
      { populate: ['sourceConfig'] },
    );
    if (!lab) {
      throw new NotFoundException(`Lab with id ${id} not found`);
    }
    return lab;
  }

  private async findSample(lab: Lab, sampleId: number): Promise<LabSample> {
    const sample = await this.em.findOne(LabSample, {
      id: sampleId,
      lab: lab.id,
    });
    if (!sample) {
      throw new NotFoundException(`Sample with id ${sampleId} not found`);
    }
    return sample;
  }

  /** The teacher's labs, most recently opened first. One never opened counts from its last change. */
  async list(user: JwtPayload): Promise<LabSummaryDto[]> {
    const labs = await this.em.find(Lab, { owner: user.id });
    const recency = (lab: Lab) => (lab.lastOpenedAt ?? lab.updatedAt).getTime();
    labs.sort((a, b) => recency(b) - recency(a) || b.id - a.id);
    // At most MAX_SAMPLES_PER_LAB each, so counting the rows here is cheap
    const counts = new Map<number, number>();
    if (labs.length > 0) {
      const samples = await this.em.find(
        LabSample,
        { lab: { $in: labs.map((lab) => lab.id) } },
        { fields: ['lab'] },
      );
      for (const sample of samples) {
        counts.set(sample.lab.id, (counts.get(sample.lab.id) ?? 0) + 1);
      }
    }
    return labs.map((lab) => ({
      id: lab.id,
      name: lab.name,
      image: lab.settings.image,
      sampleCount: counts.get(lab.id) ?? 0,
      hasGrader: !!lab.graderFileName,
      updatedAt: lab.updatedAt.toISOString(),
    }));
  }

  async findOne(id: number, user: JwtPayload): Promise<LabDto> {
    return this.toDto(await this.findOwned(id, user), user);
  }

  /** Notes that the teacher opened the lab just now, for the order of their lab list. */
  async recordVisit(id: number, user: JwtPayload): Promise<void> {
    const lab = await this.findOwned(id, user);
    // Not a flush, which would also move updatedAt: opening a lab doesn't change it
    await this.em.nativeUpdate(
      Lab,
      { id: lab.id },
      { lastOpenedAt: new Date() },
    );
  }

  async create(user: JwtPayload, dto: CreateLabDto): Promise<LabDto> {
    let source: GraderConfig;
    if (dto.fromConfigId !== undefined) {
      // Throws 404 for a config this teacher can't see
      await this.configs.findOne(dto.fromConfigId, user);
      source = await this.em.findOneOrFail(GraderConfig, dto.fromConfigId);
    } else {
      source = await getSystemDefaultConfig(this.em);
    }
    const lab = this.em.create(Lab, {
      owner: this.em.getReference(User, user.id),
      name: dto.name.trim(),
      settings: pickGraderSettings(source),
      sourceConfig: dto.fromConfigId !== undefined ? source : null,
    });
    await this.em.persist(lab).flush();
    return this.toDto(lab, user);
  }

  async update(id: number, user: JwtPayload, dto: UpdateLabDto) {
    const lab = await this.findOwned(id, user);
    if (dto.settings) {
      const merged = { ...lab.settings, ...dto.settings };
      const errors = checkGraderSettings(
        merged,
        await getPlatformSettings(this.em),
      );
      if (errors.length > 0) {
        throw new BadRequestException(errors);
      }
      lab.settings = normalizeGraderSettings(merged);
    }
    if (dto.name !== undefined) lab.name = dto.name.trim();
    if (dto.buildCommand !== undefined) {
      lab.buildCommand = dto.buildCommand?.trim() || null;
    }
    if (dto.totalPoints !== undefined) lab.totalPoints = dto.totalPoints;
    if (dto.singleContainer !== undefined) {
      lab.singleContainer = dto.singleContainer;
    }
    // A settings-only change must still move updatedAt, which onUpdate misses for json
    lab.updatedAt = new Date();
    await this.em.flush();
    return this.toDto(lab, user);
  }

  async remove(id: number, user: JwtPayload): Promise<void> {
    const lab = await this.findOwned(id, user);
    const runIds = await this.runIdsOf({ lab: lab.id });
    const graderFile = lab.graderFileName;
    await this.em.remove(lab).flush();
    // Files after the rows, so a failed delete never leaves rows pointing at nothing
    await this.removeFiles([
      getLabSamplesDir(id),
      ...runIds.map((runId) => getLabRunDir(runId)),
      ...(graderFile
        ? [path.join(getGradingFilesDir(), path.basename(graderFile))]
        : []),
    ]);
  }

  async uploadGrader(
    id: number,
    user: JwtPayload,
    file: Express.Multer.File | undefined,
  ): Promise<LabDto> {
    if (!file) {
      throw new BadRequestException('Upload the grader as a zip in "file"');
    }
    const lab = await this.findOwned(id, user);
    const dir = getGradingFilesDir();
    await fs.mkdir(dir, { recursive: true });
    // A new name for every upload: image builds cache by file name
    const fileName = uniqueZipName(`lab-${lab.id}`);
    await moveUploadedFile(file, path.join(dir, fileName));
    const previous = lab.graderFileName;
    lab.graderFileName = fileName;
    lab.graderOriginalName = path.basename(file.originalname);
    lab.updatedAt = new Date();
    await this.em.flush();
    // A run or shell still using the old zip deletes it when it finishes
    await removeLabGraderIfUnused(this.em, previous).catch((err: unknown) =>
      this.logger.error(`Failed to delete grader ${previous}`, stackOf(err)),
    );
    return this.toDto(lab, user);
  }

  /** The lab's grader zip on disk, for downloading. */
  async graderPath(
    id: number,
    user: JwtPayload,
  ): Promise<{ path: string; name: string }> {
    const lab = await this.findOwned(id, user);
    if (!lab.graderFileName) {
      throw new NotFoundException('This lab has no grader yet');
    }
    return {
      path: await storedFile(getGradingFilesDir(), lab.graderFileName),
      name: lab.graderOriginalName ?? 'grader.zip',
    };
  }

  async addSample(
    id: number,
    user: JwtPayload,
    dto: CreateLabSampleDto,
    file: Express.Multer.File | undefined,
  ): Promise<LabSampleDto> {
    const lab = await this.findOwned(id, user);
    const count = await this.em.count(LabSample, { lab: lab.id });
    if (count >= MAX_SAMPLES_PER_LAB) {
      throw new ConflictException(
        `A lab can have at most ${MAX_SAMPLES_PER_LAB} samples`,
      );
    }
    const sample = this.em.create(LabSample, {
      lab,
      name: dto.name.trim(),
      kind: dto.kind,
      expectedScore: dto.expectedScore ?? null,
      sortOrder: count,
    });
    if (dto.kind === LabSampleKindEnum.TEXT) {
      sample.textContent = dto.textContent ?? '';
    } else {
      if (!file) {
        throw new BadRequestException('Upload the sample in "file"');
      }
      if (dto.kind === LabSampleKindEnum.ZIP && !isZipUpload(file)) {
        throw new BadRequestException('A zip sample must be a .zip file');
      }
      const dir = getLabSamplesDir(lab.id);
      await fs.mkdir(dir, { recursive: true });
      const fileName = `${randomUUID()}.upload`;
      await moveUploadedFile(file, path.join(dir, fileName));
      sample.fileName = fileName;
      sample.originalName = safeFileName(file.originalname);
    }
    lab.updatedAt = new Date();
    await this.em.persist(sample).flush();
    return this.toSampleDto(sample, null);
  }

  async updateSample(
    id: number,
    sampleId: number,
    user: JwtPayload,
    dto: UpdateLabSampleDto,
  ): Promise<LabSampleDto> {
    const lab = await this.findOwned(id, user);
    const sample = await this.findSample(lab, sampleId);
    if (dto.name !== undefined) sample.name = dto.name.trim();
    if (dto.expectedScore !== undefined) {
      sample.expectedScore = dto.expectedScore;
    }
    if (dto.textContent !== undefined) {
      if (sample.kind !== LabSampleKindEnum.TEXT) {
        throw new BadRequestException('Only a text sample has text to change');
      }
      sample.textContent = dto.textContent;
    }
    await this.em.flush();
    const latest = await this.latestRuns(lab.id);
    return this.toSampleDto(sample, latest.get(sample.id) ?? null);
  }

  /** A sample as a file, for downloading: its upload, or a text sample's answer. */
  async sampleFile(
    id: number,
    sampleId: number,
    user: JwtPayload,
  ): Promise<
    | { kind: 'path'; path: string; name: string }
    | { kind: 'text'; content: string; name: string }
  > {
    const lab = await this.findOwned(id, user);
    const sample = await this.findSample(lab, sampleId);
    if (sample.kind === LabSampleKindEnum.TEXT) {
      return {
        kind: 'text',
        content: sample.textContent ?? '',
        name: `${safeFileName(sample.name)}.txt`,
      };
    }
    if (!sample.fileName) {
      throw new NotFoundException('This sample has no file');
    }
    return {
      kind: 'path',
      path: await storedFile(getLabSamplesDir(lab.id), sample.fileName),
      name:
        sample.originalName ??
        (sample.kind === LabSampleKindEnum.ZIP ? 'sample.zip' : 'sample'),
    };
  }

  /** Swap a zip or file sample's upload for a new one, keeping its name, score and runs. */
  async replaceSampleFile(
    id: number,
    sampleId: number,
    user: JwtPayload,
    file: Express.Multer.File | undefined,
  ): Promise<LabSampleDto> {
    const lab = await this.findOwned(id, user);
    const sample = await this.findSample(lab, sampleId);
    if (sample.kind === LabSampleKindEnum.TEXT) {
      throw new BadRequestException(
        'A text sample has no file; change its text instead',
      );
    }
    if (!file) {
      throw new BadRequestException('Upload the new file in "file"');
    }
    if (sample.kind === LabSampleKindEnum.ZIP && !isZipUpload(file)) {
      throw new BadRequestException('A zip sample must be a .zip file');
    }
    // A running grader may still be copying the old file
    const running = await this.em.count(LabRun, {
      sample: sample.id,
      status: GradingStatusEnum.RUNNING,
    });
    if (running > 0) {
      throw new ConflictException(
        'This sample is being graded. Replace it once the run finishes.',
      );
    }
    const dir = getLabSamplesDir(lab.id);
    await fs.mkdir(dir, { recursive: true });
    const fileName = `${randomUUID()}.upload`;
    await moveUploadedFile(file, path.join(dir, fileName));
    const previous = sample.fileName;
    sample.fileName = fileName;
    sample.originalName = safeFileName(file.originalname);
    lab.updatedAt = new Date();
    await this.em.flush();
    if (previous) {
      await this.removeFiles([path.join(dir, path.basename(previous))]);
    }
    const latest = await this.latestRuns(lab.id);
    return this.toSampleDto(sample, latest.get(sample.id) ?? null);
  }

  async removeSample(
    id: number,
    sampleId: number,
    user: JwtPayload,
  ): Promise<void> {
    const lab = await this.findOwned(id, user);
    const sample = await this.findSample(lab, sampleId);
    const runIds = await this.runIdsOf({ sample: sample.id });
    const fileName = sample.fileName;
    await this.em.remove(sample).flush();
    await this.removeFiles([
      ...(fileName
        ? [path.join(getLabSamplesDir(lab.id), path.basename(fileName))]
        : []),
      ...runIds.map((runId) => getLabRunDir(runId)),
    ]);
  }

  /** Queue a run of the lab's current settings and grader on each sample asked for. */
  async run(
    id: number,
    user: JwtPayload,
    dto: RunLabDto,
    /** The access token's name, when a coding agent asks. */
    agentName: string | null = null,
  ): Promise<LabRunsResponseDto> {
    const lab = await this.findOwned(id, user);
    const samples = await this.em.find(
      LabSample,
      {
        lab: lab.id,
        ...(dto.sampleIds ? { id: { $in: dto.sampleIds } } : {}),
      },
      { orderBy: { sortOrder: 'asc', id: 'asc' } },
    );
    if (samples.length === 0) {
      throw new BadRequestException(
        dto.sampleIds ? 'No such samples in this lab' : 'Add a sample first',
      );
    }
    return this.queueRuns(lab, samples, {
      agentName,
      isolated: dto.isolated ?? false,
      isCheck: false,
    });
  }

  /**
   * Queue a grader check: an isolated run of a sample that should get full credit, and when
   * the grader gets the student's files, a second one that finds out whether it runs them.
   */
  async checkGrader(
    id: number,
    user: JwtPayload,
    sampleId: number,
    /** The access token's name, when a coding agent asks. */
    agentName: string | null = null,
  ): Promise<LabRunsResponseDto> {
    const lab = await this.findOwned(id, user);
    const sample = await this.findSample(lab, sampleId);
    if (sample.expectedScore !== lab.totalPoints) {
      throw new BadRequestException(
        `Choose a sample with an expected score of ${lab.totalPoints} (full credit)`,
      );
    }
    if (
      lab.settings.shareSubmission &&
      sample.kind === LabSampleKindEnum.TEXT
    ) {
      throw new BadRequestException(
        'Choose a zip or file sample when sharing submitted files with the grader',
      );
    }
    const checking = await this.em.count(LabRun, {
      lab: lab.id,
      isCheck: true,
      status: { $in: [GradingStatusEnum.QUEUED, GradingStatusEnum.RUNNING] },
    });
    if (checking > 0) {
      throw new ConflictException(
        'A grader check is already running for this lab',
      );
    }
    return this.queueRuns(lab, [sample], {
      agentName,
      isolated: true,
      isCheck: true,
    });
  }

  /** The teacher's word that the grader never runs the shared files the check can't test. */
  async confirmCheck(id: number, user: JwtPayload): Promise<LabDto> {
    const lab = await this.findOwned(id, user);
    const check = lab.graderCheck;
    if (!check || !isCurrentCheck(lab)) {
      throw new ConflictException(
        'Run the grader check again before confirming',
      );
    }
    if (!needsConfirmation(check)) {
      throw new BadRequestException(
        'This grader check does not require confirmation',
      );
    }
    lab.graderCheck = {
      ...check,
      confirmation: { userId: user.id, at: new Date().toISOString() },
    };
    await this.em.flush();
    return this.toDto(lab, user);
  }

  private async queueRuns(
    lab: Lab,
    samples: LabSample[],
    options: Pick<LabRun, 'isolated' | 'isCheck'> & {
      agentName: string | null;
    },
  ): Promise<LabRunsResponseDto> {
    if (!lab.graderFileName) {
      throw new BadRequestException('Upload a grader zip before running');
    }
    if (options.isolated) {
      const problems = checkIsolation(
        lab.settings,
        await getPlatformSettings(this.em),
      );
      if (problems.length > 0) throw new BadRequestException(problems);
    }
    const active = await this.em.count(LabRun, {
      lab: lab.id,
      status: { $in: [GradingStatusEnum.QUEUED, GradingStatusEnum.RUNNING] },
    });
    if (active + samples.length > MAX_ACTIVE_RUNS_PER_LAB) {
      throw new ConflictException(
        `At most ${MAX_ACTIVE_RUNS_PER_LAB} runs per lab can wait or run at once; wait for some to finish`,
      );
    }

    const runs = samples.map((sample) =>
      this.em.create(LabRun, {
        lab,
        sample,
        graderFileName: lab.graderFileName,
        ...options,
      }),
    );
    await this.em.persist(runs).flush();
    const requestId = currentLogContext()?.requestId;
    for (const run of runs) {
      try {
        run.jobId =
          (await this.queue.enqueue({ runId: run.id, requestId })) ?? null;
      } catch (err) {
        this.logger.error(`Failed to queue lab run ${run.id}`, stackOf(err));
        wrap(run).assign({
          status: GradingStatusEnum.ERROR,
          finishedAt: new Date(),
          errorReason: 'The run could not be queued; try again in a moment',
          errorDetail: err instanceof Error ? err.message : String(err),
        });
      }
    }
    await this.em.flush();
    return { items: await this.runSummaries(runs) };
  }

  /** The lab's runs, newest first, optionally for one sample. */
  async runs(
    id: number,
    user: JwtPayload,
    sampleId?: number,
  ): Promise<LabRunsResponseDto> {
    const lab = await this.findOwned(id, user);
    const runs = await this.em.find(
      LabRun,
      { lab: lab.id, ...(sampleId !== undefined ? { sample: sampleId } : {}) },
      { orderBy: { queuedAt: 'desc', id: 'desc' }, limit: 100 },
    );
    return { items: await this.runSummaries(runs) };
  }

  async runDetail(
    id: number,
    runId: number,
    user: JwtPayload,
  ): Promise<LabRunDetailDto> {
    const lab = await this.findOwned(id, user);
    const run = await this.em.findOne(
      LabRun,
      { id: runId, lab: lab.id },
      { populate: ['sample'] },
    );
    if (!run) {
      throw new NotFoundException(`Run with id ${runId} not found`);
    }
    const positions = await this.queuePositionsOf([run]);
    return toLabRunDetail(run, positions.get(run.id) ?? null);
  }

  /**
   * Check the teacher can see the run, and give back a check of whether it's still waiting
   * or running, for the live output stream (which outlives the request's entity manager).
   */
  async runLiveCheck(
    id: number,
    runId: number,
    user: JwtPayload,
  ): Promise<() => Promise<boolean>> {
    const lab = await this.findOwned(id, user);
    const exists = await this.em.count(LabRun, { id: runId, lab: lab.id });
    if (exists === 0) {
      throw new NotFoundException(`Run with id ${runId} not found`);
    }
    const em = this.em.fork();
    return async () => {
      const run = await em.fork().findOne(LabRun, { id: runId });
      return (
        run !== null &&
        (run.status === GradingStatusEnum.QUEUED ||
          run.status === GradingStatusEnum.RUNNING)
      );
    };
  }

  /** The saved file of one of a run's checkpoints. 404 when the run didn't take it. */
  async checkpointFile(
    id: number,
    runId: number,
    name: string,
    user: JwtPayload,
  ): Promise<string> {
    const lab = await this.findOwned(id, user);
    const run = await this.em.findOne(LabRun, { id: runId, lab: lab.id });
    if (!run) {
      throw new NotFoundException(`Run with id ${runId} not found`);
    }
    if (!isCheckpointName(name)) {
      throw new NotFoundException(`No checkpoint called ${name}`);
    }
    const file = checkpointPath(run.id, name);
    const taken = run.checkpoints?.some((c) => c.name === name) ?? false;
    if (!taken || !(await checkpointExists(file))) {
      throw new NotFoundException('This run has no such checkpoint');
    }
    return file;
  }

  async checkpointTree(
    id: number,
    runId: number,
    name: string,
    user: JwtPayload,
  ): Promise<CheckpointTreeDto> {
    return readCheckpointTree(await this.checkpointFile(id, runId, name, user));
  }

  async checkpointFileContent(
    id: number,
    runId: number,
    name: string,
    filePath: string,
    user: JwtPayload,
  ): Promise<CheckpointFileDto> {
    const file = await this.checkpointFile(id, runId, name, user);
    const found = await readCheckpointFile(file, filePath);
    if (!found) {
      throw new NotFoundException(`No file ${filePath} in this checkpoint`);
    }
    return found;
  }

  /** What the grader changed: the "after" checkpoint compared with "before". */
  async checkpointDiff(
    id: number,
    runId: number,
    user: JwtPayload,
  ): Promise<CheckpointDiffDto> {
    const names: CheckpointName[] = ['before', 'after'];
    const [before, after] = await Promise.all(
      names.map(async (name) =>
        readCheckpointTree(await this.checkpointFile(id, runId, name, user)),
      ),
    );
    return {
      changes: diffTrees(before.entries, after.entries),
      incomplete: before.incomplete || after.incomplete,
    };
  }

  async checkpointFileDiff(
    id: number,
    runId: number,
    filePath: string,
    user: JwtPayload,
  ): Promise<CheckpointFileDiffDto> {
    const [before, after] = await Promise.all([
      this.checkpointFile(id, runId, 'before', user),
      this.checkpointFile(id, runId, 'after', user),
    ]);
    return diffCheckpointFile(before, after, filePath, {
      from: CHECKPOINTS[0].name,
      to: CHECKPOINTS[1].name,
    });
  }

  /** Save the lab's settings as a new config, or onto the config it came from. */
  async saveConfig(
    id: number,
    user: JwtPayload,
    dto: SaveLabConfigDto,
  ): Promise<SavedLabConfigDto> {
    const lab = await this.findOwned(id, user);
    if (dto.mode === 'new') {
      const name = dto.name?.trim();
      if (!name) {
        throw new BadRequestException('Name the new config');
      }
      const created = await this.configs.create(user, {
        ...lab.settings,
        name,
        description: null,
        notes: lab.buildCommand
          ? `Build command used in the playground:\n${lab.buildCommand}`
          : null,
      });
      lab.sourceConfig = this.em.getReference(GraderConfig, created.id);
      await this.em.flush();
      return { configId: created.id, name: created.name };
    }
    if (!lab.sourceConfig) {
      throw new BadRequestException(
        'This lab was not started from a saved config',
      );
    }
    // GraderConfigsService refuses configs this teacher can't change
    const updated = await this.configs.update(
      lab.sourceConfig.id,
      user,
      lab.settings,
    );
    return { configId: updated.id, name: updated.name };
  }

  // ---------------- helpers ----------------

  private async runIdsOf(where: { lab?: number; sample?: number }) {
    const rows = await this.em.find(LabRun, where, { fields: ['id'] });
    return rows.map((row) => row.id);
  }

  private async removeFiles(paths: string[]) {
    await Promise.all(
      paths.map((target) =>
        fs
          .rm(target, { recursive: true, force: true })
          .catch((err: unknown) =>
            this.logger.error(`Failed to delete ${target}`, stackOf(err)),
          ),
      ),
    );
  }

  private queuePositionsOf(runs: LabRun[]): Promise<Map<number, number>> {
    return queuePositions(
      this.em,
      'lab_run',
      runs
        .filter((run) => run.status === GradingStatusEnum.QUEUED)
        .map((run) => run.id),
    );
  }

  private async runSummaries(runs: LabRun[]): Promise<LabRunSummaryDto[]> {
    const positions = await this.queuePositionsOf(runs);
    return runs.map((run) =>
      toLabRunSummary(run, positions.get(run.id) ?? null),
    );
  }

  /** Each sample's newest run. */
  private async latestRuns(
    labId: number,
  ): Promise<Map<number, LabRunSummaryDto>> {
    // The newest run of each sample, however many runs the lab holds
    const rows = await this.em.execute<{ id: number }[]>(
      'select distinct on (sample_id) id from lab_run where lab_id = ? order by sample_id, queued_at desc, id desc',
      [labId],
    );
    const runs = rows.length
      ? await this.em.find(LabRun, { id: { $in: rows.map((row) => row.id) } })
      : [];
    const summaries = await this.runSummaries(runs);
    return new Map(summaries.map((run) => [run.sampleId, run]));
  }

  private toSampleDto(
    sample: LabSample,
    latest: LabRunSummaryDto | null,
  ): LabSampleDto {
    return {
      id: sample.id,
      name: sample.name,
      kind: sample.kind,
      textContent: sample.textContent ?? null,
      originalName: sample.originalName ?? null,
      expectedScore: sample.expectedScore ?? null,
      latestRun: latest,
    };
  }

  private async toDto(lab: Lab, user: JwtPayload): Promise<LabDto> {
    const samples = await this.em.find(
      LabSample,
      { lab: lab.id },
      { orderBy: { sortOrder: 'asc', id: 'asc' } },
    );
    const latest = await this.latestRuns(lab.id);
    const source = lab.sourceConfig ?? null;
    const canUpdateSourceConfig =
      !!source && !source.isSystemDefault && source.owner?.id === user.id;
    return {
      id: lab.id,
      name: lab.name,
      settings: pickGraderSettings(lab.settings),
      buildCommand: lab.buildCommand ?? null,
      totalPoints: lab.totalPoints,
      singleContainer: lab.singleContainer,
      hasGrader: !!lab.graderFileName,
      graderOriginalName: lab.graderOriginalName ?? null,
      sourceConfigId: source?.id ?? null,
      sourceConfigName: source?.name ?? null,
      canUpdateSourceConfig,
      sourceConfigCheckedStepCount: canUpdateSourceConfig
        ? await this.em.count(Step, {
            graderConfig: source.id,
            graderCheck: { $ne: null },
            gradingType: { type: GradingTypeEnum.AUTOGRADE },
          })
        : 0,
      samples: samples.map((sample) =>
        this.toSampleDto(sample, latest.get(sample.id) ?? null),
      ),
      updatedAt: lab.updatedAt.toISOString(),
      activeConfig: await resolveLabConfig(this.em, lab).catch(() => null),
      graderFileName: lab.graderFileName ?? null,
      graderCheck: toCheckDto(lab),
      sandboxRunning: await this.queue.hasWorker(),
    };
  }
}

/** Whether the lab's check is of the grader and settings it has now. */
export function isCurrentCheck(lab: Lab): boolean {
  const check = lab.graderCheck;
  return (
    !!check &&
    check.graderFileName === lab.graderFileName &&
    check.fingerprint ===
      graderFingerprint(check.graderSha256, lab.buildCommand, lab.settings)
  );
}

function toCheckDto(lab: Lab): LabGraderCheckDto | null {
  const check = lab.graderCheck;
  if (!check) return null;
  return {
    passed: check.passed,
    isCurrent: isCurrentCheck(lab),
    problems: check.problems,
    notCovered: check.notCovered,
    notCoveredCount: check.notCoveredCount,
    needsConfirmation: needsConfirmation(check),
    confirmedAt: check.confirmation?.at ?? null,
    runId: check.runId,
    sampleName: check.sampleName,
    checkedAt: check.checkedAt,
  };
}

/** A plain file name: no folders, and only characters safe in the student folder. */
export function safeFileName(name: string): string {
  const base = path.basename(name.replace(/\\/g, '/'));
  const cleaned = base.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '');
  return cleaned.slice(0, 120) || 'file';
}

/** Where an upload is kept. A 404 when it's gone from disk. */
async function storedFile(dir: string, fileName: string): Promise<string> {
  const filePath = path.join(dir, path.basename(fileName));
  try {
    await fs.access(filePath);
  } catch {
    throw new NotFoundException('The uploaded file is no longer stored');
  }
  return filePath;
}
