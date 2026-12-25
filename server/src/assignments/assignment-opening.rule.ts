import type { Assignment } from './entities/assignment.entity';
import { BeforeOpenEnum } from './enums/beforeOpen.enum';

/** Whether an assignment's open date has come. One without an open date is always open. */
export function isOpen(
  assignment: Pick<Assignment, 'open_date'>,
  now = new Date(),
): boolean {
  return (
    !assignment.open_date ||
    // A date that was just assigned from a request is still an ISO string
    new Date(assignment.open_date).getTime() <= now.getTime()
  );
}

/** Filter for published assignments that have opened, so students can work on their steps. */
export function openToStudents(now = new Date()) {
  return {
    visableToStudents: true,
    $or: [{ open_date: null }, { open_date: { $lte: now } }],
  };
}

/** Filter for assignments students can see: open ones, and those that only hide their steps. */
export function visibleToStudents(now = new Date()) {
  const { visableToStudents, $or } = openToStudents(now);
  return {
    visableToStudents,
    $or: [...$or, { beforeOpen: BeforeOpenEnum.HIDE_STEPS }],
  };
}

/** One of the filters above, for a query builder that joined the assignment as `alias`. */
export function onAlias(
  alias: string,
  filter: { visableToStudents: boolean; $or: object[] },
) {
  return {
    [`${alias}.visableToStudents`]: filter.visableToStudents,
    $or: filter.$or.map((condition) =>
      Object.fromEntries(
        Object.entries(condition).map(([field, value]: [string, unknown]) => [
          `${alias}.${field}`,
          value,
        ]),
      ),
    ),
  };
}
