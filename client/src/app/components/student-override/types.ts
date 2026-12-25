import type {
  AttemptOverrideDto,
  DueDateOverrideDto,
} from '@/lib/api/student-overrides.api';

export type AttemptOverride = AttemptOverrideDto;
export type DueDateOverride = DueDateOverrideDto;

/** Grants extra attempts, or with null removes the override. Resolves to an error message or null. */
export type SaveAttemptOverride = (extraAttempts: number | null) => Promise<string | null>;

/** Sets a due date (ISO string), or with null removes the override. Resolves to an error message or null. */
export type SaveDueDateOverride = (dueDate: string | null) => Promise<string | null>;

export const MAX_EXTRA_ATTEMPTS = 100_000;

export function formatOverrideDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
