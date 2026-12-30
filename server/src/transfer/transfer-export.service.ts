import {
  BadRequestException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { promises as fs } from 'fs';
import path from 'path';
import type { Readable } from 'stream';
import { Assignment } from '../assignments/entities/assignment.entity';
import {
  AssignmentAttachment,
  AttachmentKindEnum,
} from '../assignments/entities/assignment-attachment.entity';
import {
  getAssignmentAttachmentsFolder,
  getGradingFilesDir,
  getLabSamplesDir,
} from '../common/functions/storagePaths';
import { exportFileName } from '../common/functions/exportFileName';
import type { JwtPayload } from '../common/types/JwtPayload.interface';
import { Course } from '../courses/entities/course.entity';
import { GraderConfig } from '../grader-configs/entities/grader-config.entity';
import {
  getPlatformSettings,
  getSystemDefaultConfig,
} from '../grader-configs/graderConfigStore';
import { pickGraderSettings } from '../grader-configs/graderConfigValues';
import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import { Lab } from '../labs/entities/lab.entity';
import { LabSample } from '../labs/entities/lab-sample.entity';
import { LabSampleKindEnum } from '../labs/enums/labSampleKind.enum';
import { Step } from '../steps/entities/step.entity';
import { StepContentTypeEnum } from '../steps/enums/stepContentType.enum';
import {
  TransferExportSummaryDto,
  TransferOptionsDto,
  TransferSelectionDto,
} from './dto/transfer.dto';
import { writeArchive, type ArchiveSource } from './transferArchive';
import {
  MAX_MANIFEST_BYTES,
  TRANSFER_EXTENSION,
  TRANSFER_FORMAT,
  TRANSFER_VERSION,
  type TransferAssignment,
  type TransferAttachment,
  type TransferConfig,
  type TransferCourse,
  type TransferLab,
  type TransferManifest,
  type TransferSample,
  type TransferStep,
} from './transferFormat';

interface ExportPlan extends TransferExportSummaryDto {
  manifest: Buffer;
  files: ArchiveSource[];
}

/** Collects the files an export needs, naming each and noting any that are missing. */
class FileList {
  readonly files: ArchiveSource[] = [];
  readonly warnings: string[] = [];

  /** The file's name in the export, or null (with a warning) when it isn't on disk. */
  async add(filePath: string, missing: string): Promise<string | null> {
    try {
      const { size } = await fs.stat(filePath);
      const name = `files/${this.files.length}`;
      this.files.push({ name, path: filePath, size });
      return name;
    } catch {
      this.warnings.push(missing);
      return null;
    }
  }
}

/** Collects the grader configs an export needs, giving each its position in the manifest. */
class ConfigList {
  readonly configs: TransferConfig[] = [];
  private readonly positions = new Map<number, number>();
  constructor(private readonly ownerId: number) {}

  /** Null for the app default, or a config that isn't the teacher's own. */
  add(config: GraderConfig | null | undefined): number | null {
    if (!config || config.isSystemDefault) return null;
    if (config.owner?.id !== this.ownerId) return null;
    const known = this.positions.get(config.id);
    if (known !== undefined) return known;
    const position = this.configs.length;
    this.configs.push({
      ...pickGraderSettings(config),
      name: config.name,
      description: config.description ?? null,
      notes: config.notes ?? null,
    });
    this.positions.set(config.id, position);
    return position;
  }
}

/**
 * Exports a teacher's own courses, playground labs and grader configs as one file, to
 * import on another server. Nobody else's data is in it: no members, submissions or grades.
 */
@Injectable()
export class TransferExportService {
  constructor(private readonly em: EntityManager) {}

  /** Everything the teacher can export, and the largest file this server imports. */
  async options(user: JwtPayload): Promise<TransferOptionsDto> {
    const courses = await this.em.find(
      Course,
      { teacher: user.id },
      { orderBy: { createdAt: 'desc', id: 'desc' } },
    );
    const labs = await this.em.find(
      Lab,
      { owner: user.id },
      { orderBy: { updatedAt: 'desc' }, fields: ['name'] },
    );
    const configs = await this.em.find(
      GraderConfig,
      { owner: user.id, isSystemDefault: false },
      { orderBy: { name: 'asc', id: 'asc' }, fields: ['name'] },
    );
    const assignmentCounts = await this.counts(
      `select a."course_id" as "id", count(*)::int as "n" from "assignment" a
      join "course" c on c."id" = a."course_id" where c."teacher_id" = ? group by a."course_id"`,
      user.id,
    );
    const sampleCounts = await this.counts(
      `select s."lab_id" as "id", count(*)::int as "n" from "lab_sample" s
      join "lab" l on l."id" = s."lab_id" where l."owner_id" = ? group by s."lab_id"`,
      user.id,
    );
    const { maxUploadMb } = await getPlatformSettings(this.em);
    return {
      courses: courses
        .map((course) => ({
          id: course.id,
          title: course.title,
          semester: course.semester ?? null,
          year: course.year ?? null,
          archived: !!course.archivedAt,
          assignmentCount: assignmentCounts.get(course.id) ?? 0,
        }))
        .sort((a, b) => Number(a.archived) - Number(b.archived)),
      labs: labs.map((lab) => ({
        id: lab.id,
        name: lab.name,
        sampleCount: sampleCounts.get(lab.id) ?? 0,
      })),
      configs: configs.map(({ id, name }) => ({ id, name })),
      maxImportMb: maxUploadMb,
    };
  }

  /** What an export would hold, so the teacher hears about problems before downloading. */
  async summary(
    user: JwtPayload,
    selection: TransferSelectionDto,
  ): Promise<TransferExportSummaryDto> {
    const { fileName, bytes, warnings } = await this.plan(user, selection);
    return { fileName, bytes, warnings };
  }

  async export(
    user: JwtPayload,
    selection: TransferSelectionDto,
  ): Promise<{ fileName: string; stream: Readable }> {
    const plan = await this.plan(user, selection);
    return {
      fileName: plan.fileName,
      stream: writeArchive(plan.manifest, plan.files),
    };
  }

  // ---------------- helpers ----------------

  private async counts(
    sql: string,
    userId: number,
  ): Promise<Map<number, number>> {
    const rows = await this.em.execute<{ id: number; n: number }[]>(sql, [
      userId,
    ]);
    return new Map(rows.map((row) => [row.id, row.n]));
  }

  private async plan(
    user: JwtPayload,
    selection: TransferSelectionDto,
  ): Promise<ExportPlan> {
    const { courseIds, labIds, configIds } = selection;
    if (courseIds.length + labIds.length + configIds.length === 0) {
      throw new BadRequestException(
        'Select at least one course, lab, or grader config to export.',
      );
    }
    const courses = await this.em.find(
      Course,
      { id: { $in: courseIds }, teacher: user.id },
      { orderBy: { id: 'asc' } },
    );
    const labs = await this.em.find(
      Lab,
      { id: { $in: labIds }, owner: user.id },
      { populate: ['sourceConfig'], orderBy: { id: 'asc' } },
    );
    const chosen = await this.em.find(
      GraderConfig,
      { id: { $in: configIds }, owner: user.id, isSystemDefault: false },
      { orderBy: { id: 'asc' } },
    );
    if (
      courses.length !== courseIds.length ||
      labs.length !== labIds.length ||
      chosen.length !== configIds.length
    ) {
      throw new NotFoundException(
        'One or more selected items could not be found. Reload the page and try again.',
      );
    }

    const files = new FileList();
    const configs = new ConfigList(user.id);
    chosen.forEach((config) => configs.add(config));
    const exportedCourses = await this.courses(courses, files, configs);
    const exportedLabs = await this.labs(labs, files, configs);
    const usesAppDefault = exportedCourses.some((course) =>
      course.assignments.some((assignment) =>
        assignment.steps.some(
          (step) =>
            step.gradingType === GradingTypeEnum.AUTOGRADE &&
            step.config === null,
        ),
      ),
    );

    const content: TransferManifest = {
      format: TRANSFER_FORMAT,
      version: TRANSFER_VERSION,
      exportedAt: new Date().toISOString(),
      appDefault: usesAppDefault
        ? pickGraderSettings(await getSystemDefaultConfig(this.em))
        : null,
      configs: configs.configs,
      courses: exportedCourses,
      labs: exportedLabs,
    };
    const manifest = Buffer.from(JSON.stringify(content), 'utf8');
    if (manifest.length > MAX_MANIFEST_BYTES) {
      throw new PayloadTooLargeException(
        'The selected items exceed the maximum size for a single export. Export fewer items at a time.',
      );
    }
    return {
      fileName: this.fileName(exportedCourses, exportedLabs),
      bytes: files.files.reduce((sum, f) => sum + f.size, manifest.length),
      warnings: files.warnings,
      manifest,
      files: files.files,
    };
  }

  private fileName(courses: TransferCourse[], labs: TransferLab[]): string {
    const only =
      courses.length + labs.length === 1
        ? (courses[0]?.title ?? labs[0]?.name)
        : null;
    return exportFileName(only ?? '', TRANSFER_EXTENSION);
  }

  private async courses(
    courses: Course[],
    files: FileList,
    configs: ConfigList,
  ): Promise<TransferCourse[]> {
    const courseIds = courses.map((course) => course.id);
    const assignments = await this.em.find(
      Assignment,
      { course: { $in: courseIds } },
      { orderBy: { id: 'asc' } },
    );
    const steps = await this.em.find(
      Step,
      { assignment: { course: { $in: courseIds } } },
      {
        populate: ['gradingType', 'submissionType', 'graderConfig'],
        orderBy: { order: 'asc', id: 'asc' },
      },
    );
    const attachments = await this.em.find(
      AssignmentAttachment,
      { assignment: { course: { $in: courseIds } } },
      { orderBy: { createdAt: 'asc', id: 'asc' } },
    );

    const result: TransferCourse[] = [];
    for (const course of courses) {
      const exported: TransferAssignment[] = [];
      for (const assignment of assignments) {
        if (assignment.course.id !== course.id) continue;
        const where = `${course.title} / ${assignment.title}`;
        const own = attachments.filter(
          (a) => a.assignment.id === assignment.id,
        );
        const exportedSteps: TransferStep[] = [];
        for (const step of steps) {
          if (step.assignment.id !== assignment.id) continue;
          exportedSteps.push(
            await this.step(
              step,
              own.filter((a) => a.step?.id === step.id),
              `${where} / ${step.title || `Step ${step.order}`}`,
              files,
              configs,
            ),
          );
        }
        exported.push({
          title: assignment.title,
          dueDate: assignment.due_date?.toISOString() ?? null,
          openDate: assignment.open_date?.toISOString() ?? null,
          beforeOpen: assignment.beforeOpen,
          visibleToStudents: assignment.visableToStudents,
          isClosed: assignment.isClosed,
          allowLateSubmissions: assignment.allowLateSubmissions,
          instructions: assignment.instructions ?? null,
          instructionsFormat: assignment.instructionsFormat,
          stepProgressionMode: assignment.stepProgressionMode,
          allowTaSimilarityResolution: assignment.allowTaSimilarityResolution,
          attachments: await this.attachments(
            own.filter((a) => !a.step),
            where,
            files,
          ),
          steps: exportedSteps,
        });
      }
      result.push({
        title: course.title,
        sequenceNumber: course.sequence_number ?? null,
        semester: course.semester ?? null,
        year: course.year ?? null,
        archived: !!course.archivedAt,
        assignments: exported,
      });
    }
    return result;
  }

  private async step(
    step: Step,
    attachments: AssignmentAttachment[],
    where: string,
    files: FileList,
    configs: ConfigList,
  ): Promise<TransferStep> {
    const autograded = step.gradingType.type === GradingTypeEnum.AUTOGRADE;
    const contentType = step.contentType ?? StepContentTypeEnum.RICH_TEXT;
    return {
      title: step.title ?? null,
      isDraft: step.isDraft,
      contentType,
      content:
        (contentType === StepContentTypeEnum.HTML
          ? step.step_html
          : step.step_rich_text) ?? null,
      gradingNotes: step.gradingNotes ?? null,
      gradingNotesFormat: step.gradingNotesFormat,
      points: step.points,
      order: step.order,
      maxAttempts: step.max_attempts ?? null,
      minScore: step.min_score ?? null,
      completionCriterion: step.completionCriterion,
      gradePolicy: step.gradePolicy,
      resubmitCooldownMinutes: step.resubmitCooldownMinutes ?? null,
      gradingDelayMinutes: step.gradingDelayMinutes ?? null,
      similarityCheckEnabled: step.similarityCheckEnabled,
      similarityBoilerplatePercent: step.similarityBoilerplatePercent ?? null,
      similarityThresholdPercent: step.similarityThresholdPercent ?? null,
      unlockedAttempts: step.unlockedAttempts ?? null,
      maxUploadMb: step.maxUploadMb,
      submissionType: step.submissionType.type,
      gradingType: step.gradingType.type,
      config: configs.add(step.graderConfig),
      buildCommand: step.buildCommand ?? null,
      gradingFile:
        autograded && step.gradingFileName
          ? await files.add(
              path.join(
                getGradingFilesDir(),
                path.basename(step.gradingFileName),
              ),
              `${where}: Grading file is missing on this server; this step will be imported as a draft.`,
            )
          : null,
      attachments: await this.attachments(attachments, where, files),
    };
  }

  private async attachments(
    attachments: AssignmentAttachment[],
    where: string,
    files: FileList,
  ): Promise<TransferAttachment[]> {
    const result: TransferAttachment[] = [];
    for (const attachment of attachments) {
      const { fileName } = attachment;
      const kind: AttachmentKindEnum = attachment.kind;
      if (kind === AttachmentKindEnum.LINK) {
        result.push({ kind, fileName, url: attachment.url ?? '' });
        continue;
      }
      const file = await files.add(
        path.join(
          getAssignmentAttachmentsFolder(attachment.assignment.id),
          path.basename(attachment.storedName ?? 'missing'),
        ),
        `${where}: Attachment "${fileName}" is missing on this server and was omitted from the export.`,
      );
      if (file) result.push({ kind, fileName, file });
    }
    return result;
  }

  private async labs(
    labs: Lab[],
    files: FileList,
    configs: ConfigList,
  ): Promise<TransferLab[]> {
    const samples = await this.em.find(
      LabSample,
      { lab: { $in: labs.map((lab) => lab.id) } },
      { orderBy: { sortOrder: 'asc', id: 'asc' } },
    );
    const result: TransferLab[] = [];
    for (const lab of labs) {
      const exported: TransferSample[] = [];
      for (const sample of samples) {
        if (sample.lab.id !== lab.id) continue;
        const { name, kind } = sample;
        const expectedScore = sample.expectedScore ?? null;
        if (kind === LabSampleKindEnum.TEXT) {
          const textContent = sample.textContent ?? '';
          exported.push({ name, kind, expectedScore, textContent });
          continue;
        }
        const file = await files.add(
          path.join(
            getLabSamplesDir(lab.id),
            path.basename(sample.fileName ?? 'missing'),
          ),
          `Lab "${lab.name}": Sample "${name}" is missing its file on this server and was omitted from the export.`,
        );
        const originalName = sample.originalName ?? null;
        if (file) {
          exported.push({ name, kind, expectedScore, originalName, file });
        }
      }
      result.push({
        name: lab.name,
        settings: pickGraderSettings(lab.settings),
        buildCommand: lab.buildCommand ?? null,
        totalPoints: lab.totalPoints,
        graderFile: lab.graderFileName
          ? await files.add(
              path.join(
                getGradingFilesDir(),
                path.basename(lab.graderFileName),
              ),
              `Lab "${lab.name}": Grader zip is missing on this server and was omitted from the export.`,
            )
          : null,
        graderOriginalName: lab.graderOriginalName ?? null,
        sourceConfig: configs.add(lab.sourceConfig),
        samples: exported,
      });
    }
    return result;
  }
}
