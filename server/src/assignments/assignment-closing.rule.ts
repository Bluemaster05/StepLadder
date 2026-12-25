import type { Assignment } from './entities/assignment.entity';

type ClosingFields = Pick<
  Assignment,
  'isClosed' | 'allowLateSubmissions' | 'due_date'
>;

/**
 * Why students can't hand in work any more: the teacher closed the assignment, or its due
 * date passed and late work isn't allowed. Null while it is open.
 */
export function closedReason(
  assignment: ClosingFields,
  now = new Date(),
): 'CLOSED' | 'PAST_DUE' | null {
  if (assignment.isClosed) return 'CLOSED';
  if (
    assignment.due_date &&
    !assignment.allowLateSubmissions &&
    // A date that was just assigned from a request is still an ISO string
    now.getTime() > new Date(assignment.due_date).getTime()
  ) {
    return 'PAST_DUE';
  }
  return null;
}

/** The refusal shown to a student as-is, or null while the assignment is open. */
export function closedMessage(
  assignment: ClosingFields,
  now = new Date(),
): string | null {
  const reason = closedReason(assignment, now);
  if (!reason) return null;
  return reason === 'CLOSED'
    ? 'This assignment is closed.'
    : 'This assignment is closed because the due date has passed.';
}
