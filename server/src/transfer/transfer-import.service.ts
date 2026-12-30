import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import {
  ATTACHMENT_TYPES,
  attachmentExtension,
} from '../assignments/attachments/attachment-file.pipe';
import { cleanFileName } from '../assignments/attachments/assignment-attachments.service';
import { BeforeOpenEnum } from '../assignments/enums/beforeOpen.enum';
import { Assignment } from '../assignments/entities/assignment.entity';
import {
  AssignmentAttachment,
  AttachmentKindEnum,
} from '../assignments/entities/assignment-attachment.entity';
import { normalizeContent } from '../common/content/contentFormat';
import {
  getAssignmentAttachmentsFolder,
  getGradingFilesDir,
  getLabSamplesDir,
  getUploadTempDir,
  uniqueZipName,
} from '../common/functions/storagePaths';
import type { JwtPayload } from '../common/types/JwtPayload.interface';
import { moveUploadedFile } from '../common/uploads/moveUploadedFile';
import { BYTES_PER_MB } from '../common/uploads/zip-upload.interceptor';
import { Course } from '../courses/entities/course.entity';
import { GraderConfig } from '../grader-configs/entities/grader-config.entity';
import type { PlatformSettings } from '../grader-configs/entities/platform-settings.entity';
import {
  getPlatformSettings,
  getSystemDefaultConfig,
} from '../grader-configs/graderConfigStore';
import {
  checkGraderSettings,
  normalizeGraderSettings,
} from '../grader-configs/graderConfigValues';
import { GraderImageBuildsService } from '../grader-images/grader-image-builds.service';
import { gradingFileSha256 } from '../grader-images/graderImageRows';
import { GradingType } from '../grading-type/entities/grading-type.entity';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { Lab } from '../labs/entities/lab.entity';
import { LabSample } from '../labs/entities/lab-sample.entity';
import { LabSampleKindEnum } from '../labs/enums/labSampleKind.enum';
import { MAX_SAMPLES_PER_LAB, safeFileName } from '../labs/labs.service';
import { settingsDifferences } from '../labs/labStepSettings';
import { stackOf } from '../logging/stackOf';
import { Step } from '../steps/entities/step.entity';
import { StepContentTypeEnum } from '../steps/enums/stepContentType.enum';
import { StepGradePolicyEnum } from '../steps/enums/stepGradePolicy.enum';
import { StepsGradingStorageService } from '../steps/steps-grading-storage.service';
import { stepContent } from '../steps/steps.service';
import { SubmissionType } from '../submission-type/entities/submission-type.entity';
import { User } from '../users/entities/user.entity';
import type {
  ImportedConfigDto,
  TransferImportResultDto,
} from './dto/transfer.dto';
import { fitToServer } from './fitToServer';
import { readArchive, type UnpackedFile } from './transferArchive';
import type {
  TransferAttachment,
  TransferConfig,
  TransferCourse,
  TransferLab,
  TransferManifest,
  TransferStep,
} from './transferFormat';

/** An export may unpack to this many times the largest upload before it's refused. */
const MAX_UNPACK_RATIO = 4;

/** One import in progress: what its parts share. */
interface ImportContext {
  em: EntityManager;
  user: JwtPayload;
  settings: PlatformSettings;
  files: Map<string, UnpackedFile>;
  /** Stored files and folders made so far, deleted if the import fails. */
  stored: string[];
  /** The importer's configs, by position in the manifest. */
  configs: GraderConfig[];
  gradingTypes: Map<GradingTypeEnum, GradingType>;
  submissionTypes: Map<string, SubmissionType>;
  result: TransferImportResultDto;
  /** Autograded steps to build images for, once everything is saved. */
  autogradedSteps: Step[];
  defaultConfigSteps: number;
}

/** Runs `work`, putting where it happened in front of anything it refuses. */
function at<T>(where: string, work: () => T): T {
  try {
    return work();
  } catch (err) {
    if (!(err instanceof BadRequestException)) throw err;
    throw new BadRequestException(`${where}: ${err.message}`);
  }
}

/**
 * Imports an export file into the current teacher's account. Everything is created new and
 * owned by them; nothing they already have is changed. It's all or nothing: a failure
 * leaves no rows and no files behind.
 */
@Injectable()
export class TransferImportService {
  private readonly logger = new Logger(TransferImportService.name);

  constructor(
    private readonly em: EntityManager,
    private readonly gradingFiles: StepsGradingStorageService,
    private readonly imageBuilds: GraderImageBuildsService,
  ) {}

  async import(
    user: JwtPayload,
    upload: Express.Multer.File | undefined,
  ): Promise<TransferImportResultDto> {
    if (!upload) {
      throw new BadRequestException(
        'No export file was uploaded. Choose a .stepladder file and try again.',
      );
    }
    const settings = await getPlatformSettings(this.em);
    const maxFileBytes = settings.maxUploadMb * BYTES_PER_MB;
    // Under the upload folder, so moving files into place is a rename on the same disk
    const folder = path.join(getUploadTempDir(), `import-${randomUUID()}`);
    await fs.mkdir(folder, { recursive: true });
    try {
      const { manifest, files } = await readArchive(upload.path, folder, {
        maxFileBytes,
        maxTotalBytes: maxFileBytes * MAX_UNPACK_RATIO,
      });
      return await this.save(user, settings, manifest, files);
    } finally {
      await this.removeAll([folder]);
    }
  }

  private async save(
    user: JwtPayload,
    settings: PlatformSettings,
    manifest: TransferManifest,
    files: Map<string, UnpackedFile>,
  ): Promise<TransferImportResultDto> {
    const appDefault = await getSystemDefaultConfig(this.em);
    const stored: string[] = [];
    let done: ImportContext;
    try {
      done = await this.em.fork().transactional(async (em) => {
        const context: ImportContext = {
          em,
          user,
          settings,
          files,
          stored,
          configs: [],
          gradingTypes: new Map(
            (await em.find(GradingType, {}, { orderBy: { id: 'desc' } })).map(
              (type) => [type.type, type],
            ),
          ),
          submissionTypes: new Map(
            (
              await em.find(SubmissionType, {}, { orderBy: { id: 'desc' } })
            ).map((type) => [type.type, type]),
          ),
          result: { courses: [], labs: [], configs: [], warnings: [] },
          autogradedSteps: [],
          defaultConfigSteps: 0,
        };
        await this.importConfigs(context, manifest.configs);
        for (const course of manifest.courses) {
          await this.importCourse(context, course);
        }
        for (const lab of manifest.labs) await this.importLab(context, lab);
        return context;
      });
    } catch (err) {
      await this.removeAll(stored);
      throw err;
    }

    const { result } = done;
    if (manifest.appDefault && done.defaultConfigSteps > 0) {
      const differences = settingsDifferences(manifest.appDefault, appDefault);
      if (differences.length > 0) {
        const n = done.defaultConfigSteps;
        result.warnings.push(
          `${n} autograded step${n === 1 ? ' uses' : 's use'} the app default grader config, which differs on this server (${differences.join(', ')}). Verify ${n === 1 ? 'it grades' : 'they grade'} as expected.`,
        );
      }
    }
    // Neither of these throws: the import is saved, and the worker queues what's left over
    for (const config of result.configs) {
      if (!config.reused) await this.imageBuilds.queueForConfig(config.id);
    }
    for (const step of done.autogradedSteps) {
      await this.imageBuilds.queueForStep(step.id);
    }
    return result;
  }

  // ---------------- Configs ----------------

  private async importConfigs(
    context: ImportContext,
    configs: TransferConfig[],
  ): Promise<void> {
    const { em, user, settings, result } = context;
    const own = await em.find(
      GraderConfig,
      { owner: user.id, isSystemDefault: false },
      { orderBy: { id: 'asc' } },
    );
    const reused = new Map<GraderConfig, boolean>();
    for (const values of configs) {
      const label = `Grader config "${values.name}"`;
      const fitted = fitToServer(values, settings, label);
      result.warnings.push(...fitted.warnings);
      const problems = checkGraderSettings(fitted.settings, settings);
      if (problems.length > 0) {
        throw new BadRequestException(problems.map((p) => `${label}: ${p}`));
      }
      const clean = normalizeGraderSettings(fitted.settings);
      const name = values.name.trim() || 'Imported config';
      // Courses exported one at a time often share a config: don't make a copy each time
      const same = own.find(
        (config) =>
          config.name === name &&
          settingsDifferences(clean, config).length === 0,
      );
      const config =
        same ??
        em.create(GraderConfig, {
          ...clean,
          name,
          description: values.description?.trim() || null,
          notes: values.notes?.trim() || null,
          isSystemDefault: false,
          owner: em.getReference(User, user.id),
        });
      if (!same) own.push(config);
      if (!reused.has(config)) reused.set(config, !!same);
      context.configs.push(config);
    }
    await em.flush();
    result.configs = [...reused].map(
      ([config, isReused]): ImportedConfigDto => ({
        id: config.id,
        name: config.name,
        reused: isReused,
      }),
    );
  }

  // ---------------- Courses ----------------

  private async importCourse(
    context: ImportContext,
    values: TransferCourse,
  ): Promise<void> {
    const { em, user, result } = context;
    const title = values.title.trim() || 'Imported course';
    const twin = await em.count(Course, {
      teacher: user.id,
      title,
      sequence_number: values.sequenceNumber ?? null,
      semester: values.semester ?? null,
      year: values.year ?? null,
    });
    if (twin > 0) {
      result.warnings.push(
        `A course named "${title}" already exists. Your existing course was not changed, and a new copy was created.`,
      );
    }
    const course = em.create(Course, {
      title,
      sequence_number: values.sequenceNumber ?? undefined,
      semester: values.semester ?? undefined,
      year: values.year ?? undefined,
      archivedAt: values.archived ? new Date() : null,
      teacher: em.getReference(User, user.id),
    });

    let stepCount = 0;
    for (const item of values.assignments) {
      const where = `${title} / ${item.title}`;
      const assignment = em.create(Assignment, {
        title: item.title,
        due_date: item.dueDate ? new Date(item.dueDate) : undefined,
        open_date: item.openDate ? new Date(item.openDate) : null,
        beforeOpen: item.beforeOpen ?? BeforeOpenEnum.HIDE_ASSIGNMENT,
        visableToStudents: item.visibleToStudents,
        isClosed: item.isClosed ?? false,
        allowLateSubmissions: item.allowLateSubmissions ?? false,
        instructions: at(where, () =>
          normalizeContent(
            item.instructionsFormat,
            item.instructions,
            'instructions',
          ),
        ),
        instructionsFormat: item.instructionsFormat,
        stepProgressionMode: item.stepProgressionMode,
        allowTaSimilarityResolution: item.allowTaSimilarityResolution ?? false,
        course,
      });
      // Stored files are named after the assignment's id
      await em.flush();
      for (const step of item.steps) {
        await this.importStep(
          context,
          assignment,
          step,
          `${where} / ${step.title || `Step ${step.order}`}`,
        );
        stepCount++;
      }
      await this.importAttachments(
        context,
        assignment,
        null,
        item.attachments,
        where,
      );
    }
    await em.flush();
    result.courses.push({
      id: course.id,
      title,
      assignmentCount: values.assignments.length,
      stepCount,
    });
  }

  private async importStep(
    context: ImportContext,
    assignment: Assignment,
    values: TransferStep,
    where: string,
  ): Promise<void> {
    const { em, settings, result } = context;
    const gradingType = context.gradingTypes.get(values.gradingType);
    const submissionType = context.submissionTypes.get(values.submissionType);
    if (!gradingType || !submissionType) {
      throw new BadRequestException(
        `${where}: This server does not support ${values.gradingType} grading with ${values.submissionType} submissions. Contact your platform administrator.`,
      );
    }
    const autograded = gradingType.type === GradingTypeEnum.AUTOGRADE;
    const grader = autograded ? this.file(context, values.gradingFile) : null;
    // Students can't submit to an autograded step that has nothing to grade with
    const needsGrader = autograded && !grader && !values.isDraft;
    if (needsGrader) {
      result.warnings.push(
        `${where}: Imported as a draft because its grading file is missing. Upload a grading file before publishing.`,
      );
    }
    if (values.maxUploadMb > settings.maxUploadMb) {
      result.warnings.push(
        `${where}: Upload limit lowered from ${values.maxUploadMb} MB to ${settings.maxUploadMb} MB (server maximum).`,
      );
    }
    const content = values.content ?? undefined;
    const step = em.create(Step, {
      // Untitled steps stay untitled: the app shows them by their number
      title: values.title?.trim() || undefined,
      isDraft: values.isDraft || needsGrader,
      ...at(where, () =>
        stepContent({
          content_type: values.contentType,
          ...(values.contentType === StepContentTypeEnum.HTML
            ? { step_html: content }
            : { step_rich_text: content }),
        }),
      ),
      gradingNotes: at(where, () =>
        normalizeContent(
          values.gradingNotesFormat,
          values.gradingNotes,
          'grading notes',
        ),
      ),
      gradingNotesFormat: values.gradingNotesFormat,
      points: values.points,
      order: values.order,
      max_attempts: values.maxAttempts ?? null,
      min_score: values.minScore ?? null,
      completionCriterion: values.completionCriterion,
      gradePolicy: values.gradePolicy ?? StepGradePolicyEnum.HIGHEST,
      resubmitCooldownMinutes: values.resubmitCooldownMinutes ?? null,
      gradingDelayMinutes: values.gradingDelayMinutes ?? null,
      similarityCheckEnabled: values.similarityCheckEnabled ?? true,
      similarityBoilerplatePercent: values.similarityBoilerplatePercent ?? null,
      similarityThresholdPercent: values.similarityThresholdPercent ?? null,
      unlockedAttempts: values.unlockedAttempts ?? undefined,
      maxUploadMb: Math.min(values.maxUploadMb, settings.maxUploadMb),
      buildCommand: values.buildCommand?.trim() || null,
      graderConfig:
        typeof values.config === 'number'
          ? context.configs[values.config]
          : null,
      gradingType,
      submissionType,
      assignment,
    });
    await em.flush();

    if (grader) {
      const fileName = await this.gradingFiles.saveFile(grader, step.id);
      context.stored.push(path.join(getGradingFilesDir(), fileName));
      step.gradingFileName = fileName;
      step.gradingFileSha256 = await gradingFileSha256(fileName);
      context.autogradedSteps.push(step);
      if (!step.graderConfig) context.defaultConfigSteps++;
    }
    await this.importAttachments(
      context,
      assignment,
      step,
      values.attachments,
      where,
    );
  }

  private async importAttachments(
    context: ImportContext,
    assignment: Assignment,
    step: Step | null,
    attachments: TransferAttachment[],
    where: string,
  ): Promise<void> {
    const { em, user, stored } = context;
    const folder = getAssignmentAttachmentsFolder(assignment.id);
    for (const values of attachments) {
      const common = {
        assignment,
        step,
        kind: values.kind,
        uploadedBy: em.getReference(User, user.id),
      };
      if (values.kind === AttachmentKindEnum.LINK) {
        em.create(AssignmentAttachment, {
          ...common,
          fileName: values.fileName.replace(/[\r\n]+/g, ' '),
          url: values.url,
        });
        continue;
      }
      const file = this.file(context, values.file);
      const extension = attachmentExtension(values.fileName);
      const mimeType = ATTACHMENT_TYPES[extension];
      if (!file || !mimeType) {
        throw new BadRequestException(
          `${where}: Attachment "${values.fileName}" has a file type that is not allowed on this server. Remove it from the source assignment and export again.`,
        );
      }
      const storedName = `${randomUUID()}${extension}`;
      stored.push(folder);
      await fs.mkdir(folder, { recursive: true });
      await moveUploadedFile(file, path.join(folder, storedName));
      em.create(AssignmentAttachment, {
        ...common,
        fileName: cleanFileName(values.fileName),
        storedName,
        mimeType,
        sizeBytes: file.size,
      });
    }
  }

  // ---------------- Labs ----------------

  private async importLab(
    context: ImportContext,
    values: TransferLab,
  ): Promise<void> {
    const { em, user, settings, stored, result } = context;
    const name = values.name.trim() || 'Imported lab';
    const label = `Lab "${name}"`;
    if (values.samples.length > MAX_SAMPLES_PER_LAB) {
      throw new BadRequestException(
        `${label}: Exceeds the limit of ${MAX_SAMPLES_PER_LAB} samples per lab. Remove extra samples and export again.`,
      );
    }
    const fitted = fitToServer(values.settings, settings, label);
    result.warnings.push(...fitted.warnings);
    const problems = checkGraderSettings(fitted.settings, settings);
    if (problems.length > 0) {
      throw new BadRequestException(problems.map((p) => `${label}: ${p}`));
    }
    const lab = em.create(Lab, {
      owner: em.getReference(User, user.id),
      name,
      settings: normalizeGraderSettings(fitted.settings),
      buildCommand: values.buildCommand?.trim() || null,
      totalPoints: values.totalPoints,
      sourceConfig:
        typeof values.sourceConfig === 'number'
          ? context.configs[values.sourceConfig]
          : null,
    });
    // Stored files are named after the lab's id
    await em.flush();

    const grader = this.file(context, values.graderFile);
    if (grader) {
      const fileName = uniqueZipName(`lab-${lab.id}`);
      const target = path.join(getGradingFilesDir(), fileName);
      stored.push(target);
      await fs.mkdir(getGradingFilesDir(), { recursive: true });
      await moveUploadedFile(grader, target);
      lab.graderFileName = fileName;
      lab.graderOriginalName = path.basename(
        values.graderOriginalName || 'grader.zip',
      );
    }

    const folder = getLabSamplesDir(lab.id);
    for (const [index, item] of values.samples.entries()) {
      const sample = em.create(LabSample, {
        lab,
        name: item.name,
        kind: item.kind,
        expectedScore: item.expectedScore ?? null,
        sortOrder: index,
      });
      if (item.kind === LabSampleKindEnum.TEXT) {
        sample.textContent = item.textContent ?? '';
        continue;
      }
      const file = this.file(context, item.file);
      if (!file) {
        throw new BadRequestException(
          `${label}: Sample "${item.name}" is missing its file. Export the lab again and retry the import.`,
        );
      }
      const fileName = `${randomUUID()}.upload`;
      stored.push(folder);
      await fs.mkdir(folder, { recursive: true });
      await moveUploadedFile(file, path.join(folder, fileName));
      sample.fileName = fileName;
      sample.originalName = item.originalName
        ? safeFileName(item.originalName)
        : null;
    }
    await em.flush();
    result.labs.push({ id: lab.id, name });
  }

  // ---------------- helpers ----------------

  /** The unpacked file a manifest entry names (readArchive checked they're all there). */
  private file(
    context: ImportContext,
    name: string | null | undefined,
  ): UnpackedFile | null {
    return name ? (context.files.get(name) ?? null) : null;
  }

  private async removeAll(targets: string[]): Promise<void> {
    for (const target of new Set(targets)) {
      await fs
        .rm(target, { recursive: true, force: true })
        .catch((err: unknown) =>
          this.logger.error(`Failed to delete ${target}`, stackOf(err)),
        );
    }
  }
}
