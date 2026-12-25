import type { EntityManager } from '@mikro-orm/postgresql';
import { Groups } from './engine/groups';
import type { SimilarPair } from './engine/scoreStep';
import { SimilarityFlag } from './entities/similarity-flag.entity';
import { SimilarityFlagSourceEnum } from './enums/similarityFlagSource.enum';
import { SimilarityFlagStatusEnum } from './enums/similarityFlagStatus.enum';
import { SimilarityMatchTypeEnum } from './enums/similarityMatchType.enum';

const CHUNK = 500;
// First half of the advisory lock key, so other locks on small numbers don't clash with it
const LOCK_NAMESPACE = 0x51317a;

function* chunks<T>(items: readonly T[]): Generator<T[]> {
  for (let i = 0; i < items.length; i += CHUNK) yield items.slice(i, i + CHUNK);
}

/**
 * Only one transaction at a time changes a step's flags, so a scan can't undo a decision made
 * while it was saving. Held until the transaction ends.
 */
export async function lockStepFlags(
  em: EntityManager,
  stepId: number,
): Promise<void> {
  await em.execute('select pg_advisory_xact_lock(?, ?)', [
    LOCK_NAMESPACE,
    stepId,
  ]);
}

interface PairRow {
  id: number;
  solution_a_id: number;
  solution_b_id: number;
  submission_a_id: number;
  submission_b_id: number;
  source: SimilarityFlagSourceEnum;
  status: SimilarityFlagStatusEnum;
  match_type: SimilarityMatchTypeEnum;
  score: number | null;
  overlap: number | null;
  matched_tokens: number;
  group_id: number | null;
}

const pairRows = (em: EntityManager, stepId: number) =>
  em.execute<PairRow[]>(
    `select "id", "solution_a_id", "solution_b_id", "submission_a_id", "submission_b_id",
      "source", "status", "match_type", "score", "overlap", "matched_tokens", "group_id"
    from "similarity_flag" where "step_id" = ? and "solution_b_id" is not null`,
    [stepId],
  );

/**
 * Works out which pairs belong together, for each status apart: once one student is cleared,
 * the rest of the group stays open without them. Call it after any change to a step's pairs.
 */
export async function regroupFlags(
  em: EntityManager,
  stepId: number,
): Promise<void> {
  const rows = await pairRows(em, stepId);
  const byStatus = new Map<SimilarityFlagStatusEnum, Groups>();
  for (const row of rows) {
    let groups = byStatus.get(row.status);
    if (!groups) byStatus.set(row.status, (groups = new Groups()));
    groups.join(row.solution_a_id, row.solution_b_id);
  }
  const moved = new Map<number, number[]>();
  for (const row of rows) {
    const group = byStatus.get(row.status)!.find(row.solution_a_id);
    if (group === row.group_id) continue;
    const ids = moved.get(group) ?? [];
    ids.push(row.id);
    moved.set(group, ids);
  }
  for (const [groupId, ids] of moved) {
    await em.nativeUpdate(SimilarityFlag, { id: { $in: ids } }, { groupId });
  }
}

/**
 * Brings a step's flags in line with what a scan found. What people did stays: flags they
 * added, and what they confirmed or dismissed for as long as the same attempts are compared.
 * A match on a newer attempt opens again.
 */
export async function saveScan(
  em: EntityManager,
  stepId: number,
  pairs: readonly SimilarPair[],
  submissionOf: ReadonlyMap<number, number>,
): Promise<void> {
  const known = new Map(
    (await pairRows(em, stepId)).map((row) => [
      `${row.solution_a_id}-${row.solution_b_id}`,
      row,
    ]),
  );
  const now = new Date();
  const changed: object[] = [];
  for (const pair of pairs) {
    const key = `${pair.solutionA}-${pair.solutionB}`;
    const row = known.get(key);
    known.delete(key);
    const submissionA = submissionOf.get(pair.solutionA)!;
    const submissionB = submissionOf.get(pair.solutionB)!;
    const isSameWork =
      row?.submission_a_id === submissionA &&
      row.submission_b_id === submissionB;
    if (
      row &&
      isSameWork &&
      row.score === pair.score &&
      row.overlap === pair.overlap &&
      row.matched_tokens === pair.matchedTokens &&
      row.match_type === pair.matchType
    )
      continue;
    changed.push({
      step: stepId,
      solutionA: pair.solutionA,
      solutionB: pair.solutionB,
      submissionA,
      submissionB,
      source: row?.source ?? SimilarityFlagSourceEnum.AUTO,
      status: row && isSameWork ? row.status : SimilarityFlagStatusEnum.OPEN,
      matchType: pair.matchType,
      score: pair.score,
      overlap: pair.overlap,
      matchedTokens: pair.matchedTokens,
      groupId: row?.group_id ?? null,
      // The old decision was about other work
      ...(row && !isSameWork && { reviewedBy: null, reviewedAt: null }),
      createdAt: now,
      updatedAt: now,
    });
  }
  // Rows in one statement must name the same columns
  for (const withReview of [true, false]) {
    const rows = changed.filter((row) => 'reviewedAt' in row === withReview);
    for (const chunk of chunks(rows)) {
      await em.upsertMany(SimilarityFlag, chunk, {
        onConflictFields: ['step', 'solutionA', 'solutionB'],
        onConflictExcludeFields: ['createdAt'],
      });
    }
  }
  const gone = [...known.values()]
    .filter(
      (row) =>
        row.source === SimilarityFlagSourceEnum.AUTO &&
        row.status === SimilarityFlagStatusEnum.OPEN,
    )
    .map((row) => row.id);
  for (const ids of chunks(gone)) {
    await em.nativeDelete(SimilarityFlag, { id: { $in: ids } });
  }
  await regroupFlags(em, stepId);
}

/** For a step that is no longer checked: only what people added or decided stays. */
export async function removeOpenMatches(
  em: EntityManager,
  stepId: number,
): Promise<void> {
  await saveScan(em, stepId, [], new Map());
}
