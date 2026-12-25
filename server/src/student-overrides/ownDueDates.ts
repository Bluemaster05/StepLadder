import type { EntityManager } from '@mikro-orm/postgresql';
import type { Assignment } from '../assignments/entities/assignment.entity';
import { AssignmentDueDateOverride } from './entities/assignment-due-date-override.entity';

/**
 * Fills in ownDueDate on assignments, so whether they still accept submissions is worked out
 * for this user rather than for the class.
 */
export async function loadOwnDueDates(
  em: EntityManager,
  assignments: Assignment[],
  userId: number,
): Promise<void> {
  // The due date makes no difference to the rest
  const byDueDate = assignments.filter(
    (a) => !a.isClosed && !a.allowLateSubmissions,
  );
  if (byDueDate.length === 0) return;
  const overrides = await em.find(AssignmentDueDateOverride, {
    user: userId,
    assignment: { $in: byDueDate.map((a) => a.id) },
  });
  const dueDates = new Map(overrides.map((o) => [o.assignment.id, o.dueDate]));
  for (const assignment of byDueDate) {
    assignment.ownDueDate = dueDates.get(assignment.id);
  }
}
