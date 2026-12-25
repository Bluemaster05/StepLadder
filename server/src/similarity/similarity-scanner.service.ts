import { Injectable, Logger } from '@nestjs/common';
import type { EntityManager } from '@mikro-orm/postgresql';
import { createHash } from 'crypto';
import { Step } from '../steps/entities/step.entity';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import { Submission } from '../submissions/entities/submission.entity';
import { countedAttempts } from './countedAttempts';
import { extractContent } from './engine/extractContent';
import {
  type ContentKind,
  fingerprint,
  type FingerprintedFile,
} from './engine/fingerprint';
import {
  DEFAULT_BOILERPLATE_PERCENT,
  DEFAULT_THRESHOLD_PERCENT,
  ENGINE_VERSION,
} from './engine/limits';
import { scoreStep, type StudentWork } from './engine/scoreStep';
import { fromBytes, toBytes } from './engine/sortedHashes';
import { SimilarityStepState } from './entities/similarity-step-state.entity';
import { SubmissionFingerprint } from './entities/submission-fingerprint.entity';
import { lockStepFlags, removeOpenMatches, saveScan } from './flagStore';

const LOAD_CHUNK = 100;

export type ScanResult =
  'scanned' | 'unchanged' | 'off' | 'archived' | 'missing';

interface FingerprintRow {
  solution_id: number;
  kind: ContentKind;
  content_sha256: string | null;
  token_count: number;
  files: FingerprintedFile[];
  hashes: Uint8Array;
  is_sampled: boolean;
  is_partial: boolean;
}

/** Compares every student's work on a step and saves what looks alike. Runs in the worker. */
@Injectable()
export class SimilarityScanner {
  private readonly logger = new Logger(SimilarityScanner.name);

  async scan(
    em: EntityManager,
    stepId: number,
    force = false,
  ): Promise<ScanResult> {
    const started = Date.now();
    const step = await em.findOne(
      Step,
      { id: stepId },
      { populate: ['submissionType', 'assignment.course'] },
    );
    if (!step) return 'missing';
    // Read-only, and its uploads may be gone, which would look like everyone's work changed
    if (step.assignment.course.archivedAt) return 'archived';
    const type = step.submissionType.type;
    if (!step.similarityCheckEnabled || type === SubmissionTypeEnum.None) {
      await em.transactional(async (tx) => {
        await lockStepFlags(tx, stepId);
        await removeOpenMatches(tx, stepId);
        await tx.nativeDelete(SimilarityStepState, { step: stepId });
      });
      return 'off';
    }

    const options = {
      boilerplatePercent:
        step.similarityBoilerplatePercent ?? DEFAULT_BOILERPLATE_PERCENT,
      thresholdPercent:
        step.similarityThresholdPercent ?? DEFAULT_THRESHOLD_PERCENT,
    };
    const submissionOf = await countedAttempts(em, step);
    const scanKey = createHash('sha256')
      .update(JSON.stringify([ENGINE_VERSION, options, [...submissionOf]]))
      .digest('hex');
    if (!force) {
      const unchanged = await em.nativeUpdate(
        SimilarityStepState,
        { step: stepId, scanKey },
        { scannedAt: new Date() },
      );
      if (unchanged > 0) return 'unchanged';
    }

    await this.indexNewWork(em, stepId, type, submissionOf);
    const { work, partialCount } = await this.loadWork(em, submissionOf);
    const scores = await scoreStep(work, options);

    await em.transactional(async (tx) => {
      await lockStepFlags(tx, stepId);
      await saveScan(tx, stepId, scores.pairs, submissionOf);
      await tx.upsert(
        SimilarityStepState,
        {
          step: stepId,
          scanKey,
          scannedAt: new Date(),
          durationMs: Date.now() - started,
          studentCount: work.length,
          mostlySharedCount: scores.mostlySharedCount,
          partialCount,
          appliedThreshold: scores.appliedThreshold,
          warning: scores.warning,
          boilerplate: toBytes(scores.boilerplate),
          hashLimit: scores.hashLimit,
        },
        { onConflictFields: ['step'] },
      );
    });
    return 'scanned';
  }

  /** Fingerprints the attempts that don't have one yet, one at a time to keep memory low. */
  private async indexNewWork(
    em: EntityManager,
    stepId: number,
    type: SubmissionTypeEnum,
    submissionOf: ReadonlyMap<number, number>,
  ): Promise<void> {
    const rows = await em.execute<
      { solution_id: number; submission_id: number }[]
    >(
      `select f."solution_id", f."submission_id" from "submission_fingerprint" f
      join "solution" sol on sol."id" = f."solution_id"
      where sol."step_id" = ? and f."engine_version" = ?`,
      [stepId, ENGINE_VERSION],
    );
    const indexed = new Map(
      rows.map((row) => [row.solution_id, row.submission_id]),
    );
    for (const [solutionId, submissionId] of submissionOf) {
      if (indexed.get(solutionId) === submissionId) continue;
      const tx = em.fork();
      const submission = await tx.findOne(
        Submission,
        { id: submissionId },
        { fields: ['content'] },
      );
      const print = await fingerprint(
        await this.read(type, submissionId, submission?.content ?? ''),
      );
      await tx.upsert(
        SubmissionFingerprint,
        {
          solution: solutionId,
          submission: submissionId,
          engineVersion: ENGINE_VERSION,
          kind: print.kind,
          contentSha256: print.contentSha256,
          tokenCount: print.tokenCount,
          files: print.files,
          hashes: toBytes(print.hashes),
          isSampled: print.isSampled,
          isPartial: print.isPartial,
          indexedAt: new Date(),
        },
        { onConflictFields: ['solution'] },
      );
    }
  }

  /** One upload that is missing or damaged shouldn't stop the rest from being compared. */
  private async read(
    type: SubmissionTypeEnum,
    submissionId: number,
    content: string,
  ) {
    try {
      return await extractContent(type, content);
    } catch (err) {
      this.logger.warn(
        `Submission ${submissionId} can't be compared: ${err instanceof Error ? err.message : String(err)}`,
      );
      return { files: [], binarySha256: null, isPartial: false };
    }
  }

  private async loadWork(
    em: EntityManager,
    submissionOf: ReadonlyMap<number, number>,
  ): Promise<{ work: StudentWork[]; partialCount: number }> {
    const work: StudentWork[] = [];
    let partialCount = 0;
    const solutionIds = [...submissionOf.keys()];
    for (let i = 0; i < solutionIds.length; i += LOAD_CHUNK) {
      const ids = solutionIds.slice(i, i + LOAD_CHUNK);
      const rows = await em.execute<FingerprintRow[]>(
        `select "solution_id", "kind", "content_sha256", "token_count", "files", "hashes",
          "is_sampled", "is_partial"
        from "submission_fingerprint"
        where "solution_id" in (${ids.map(() => '?').join(', ')}) order by "solution_id"`,
        ids,
      );
      for (const row of rows) {
        if (row.is_partial) partialCount++;
        work.push({
          solutionId: row.solution_id,
          kind: row.kind,
          contentSha256: row.content_sha256,
          tokenCount: row.token_count,
          files: row.files,
          hashes: fromBytes(row.hashes),
          isSampled: row.is_sampled,
        });
      }
    }
    return { work, partialCount };
  }
}
