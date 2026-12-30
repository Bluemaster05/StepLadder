import type { EntityManager } from '@mikro-orm/postgresql';

/** Tables whose QUEUED rows wait in line for a worker, oldest `queued_at` first. */
type QueueTable = 'grading_run' | 'lab_run' | 'grader_image_build';

/**
 * Where each row is in its queue (1 is next), for the ones still QUEUED. Rows that have
 * started or finished are left out, as are ones whose `queued_at` is still ahead: a step's
 * grading delay is holding them back, so they aren't in line yet. The same goes for
 * submissions waiting for their grader to pass the grader check.
 *
 * Counted from the database rather than Redis, so one query covers a whole page of rows
 * and it works while Redis is down. That makes it the order things were queued in: a job
 * waiting for its grader image to build keeps its place, though others may start before it.
 *
 * `key` is the column `ids` are matched on, and what the result is keyed by.
 */
export async function queuePositions(
  em: EntityManager,
  table: QueueTable,
  ids: number[],
  key: 'id' | 'submission_id' = 'id',
): Promise<Map<number, number>> {
  if (ids.length === 0) return new Map();
  const held =
    table === 'grading_run'
      ? 'and not exists (select 1 from "submission" s where s."id" = "submission_id" and s."is_on_hold")'
      : '';
  const rows = await em.execute<{ key: number; position: number }[]>(
    `select q."key", q."position" from (
      select "${key}" as "key", (row_number() over (order by "queued_at", "id"))::int as "position"
      from "${table}" where "status" = 'QUEUED' and "queued_at" <= ? ${held}
    ) q where q."key" in (${ids.map(() => '?').join(', ')}) order by q."position"`,
    [new Date(), ...ids],
  );
  return new Map(rows.map((row) => [row.key, row.position]));
}
