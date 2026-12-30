import { BadRequestException } from '@nestjs/common';
import { GraderQueueSortEnum } from './dto/grader-queue-query.dto';
import { unstorableInputReason } from '../common/validation/storableInput';

interface SortKey {
  sql: string;
  cast: 'numeric' | 'bigint' | 'text';
}

const NEWEST_FIRST: SortKey[] = [
  { sql: '-extract(epoch from l."created_at")', cast: 'numeric' },
  { sql: '-l."id"', cast: 'bigint' },
];

const OLDEST_FIRST: SortKey[] = [
  { sql: 'extract(epoch from l."created_at")', cast: 'numeric' },
  { sql: 'l."id"', cast: 'bigint' },
];

const BY_ASSIGNMENT: SortKey[] = [
  { sql: 'lower(c."title")', cast: 'text' },
  { sql: 'lower(a."title")', cast: 'text' },
  { sql: 'a."id"', cast: 'bigint' },
];

/**
 * What each sort orders by. Every key is ascending, so the rows after a cursor are the ones
 * whose keys, taken together, are greater. The last key is unique, so pages never overlap.
 */
export const SORT_KEYS: Record<GraderQueueSortEnum, SortKey[]> = {
  [GraderQueueSortEnum.RECENT]: NEWEST_FIRST,
  [GraderQueueSortEnum.WAITING]: OLDEST_FIRST,
  [GraderQueueSortEnum.ASSIGNMENT]: [...BY_ASSIGNMENT, ...NEWEST_FIRST],
  [GraderQueueSortEnum.STEP]: [
    ...BY_ASSIGNMENT,
    { sql: 'st."order"', cast: 'numeric' },
    {
      sql: 'lower(trim(u."first_name" || \' \' || u."last_name"))',
      cast: 'text',
    },
    { sql: 'sol."id"', cast: 'bigint' },
  ],
};

export function encodeCursor(
  sort: GraderQueueSortEnum,
  keys: string[],
): string {
  return Buffer.from(JSON.stringify([sort, ...keys])).toString('base64url');
}

/** Whether Postgres can cast a cursor's value, since a cursor can be edited. */
const CAN_CAST: Record<SortKey['cast'], (value: string) => boolean> = {
  text: (value) => unstorableInputReason(value) === null,
  bigint: (value) => /^-?\d{1,18}$/.test(value),
  numeric: (value) => /^-?\d{1,20}(\.\d{1,20})?$/.test(value),
};

/** The key values in a cursor. A 400 for one that is malformed or from another sort. */
export function decodeCursor(
  sort: GraderQueueSortEnum,
  cursor: string,
): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    parsed = null;
  }
  const keys = SORT_KEYS[sort];
  const valid =
    Array.isArray(parsed) &&
    parsed.length === keys.length + 1 &&
    parsed[0] === sort &&
    keys.every((key, i) => {
      const value: unknown = (parsed as unknown[])[i + 1];
      if (typeof value !== 'string') return false;
      return CAN_CAST[key.cast](value);
    });
  if (!valid) {
    throw new BadRequestException('cursor is not valid for this sort');
  }
  return (parsed as string[]).slice(1);
}
