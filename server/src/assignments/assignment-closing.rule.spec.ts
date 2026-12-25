import { describe, expect, it } from 'vitest';
import { closedReason } from './assignment-closing.rule';
import { Assignment } from './entities/assignment.entity';

describe('closedReason', () => {
  const now = new Date('2026-10-10T12:00:00Z');
  const before = new Date('2026-10-10T11:59:59Z');
  const make = (fields: Partial<Assignment>) =>
    Object.assign(new Assignment(), fields);

  it.each<[string, Partial<Assignment>, string | null]>([
    ['is null with no due date', {}, null],
    ['is null at the due date itself', { due_date: now }, null],
    ['is PAST_DUE after the due date', { due_date: before }, 'PAST_DUE'],
    [
      'is null after the due date when late work is allowed',
      { due_date: before, allowLateSubmissions: true },
      null,
    ],
    [
      'is null while a student has an extension',
      { due_date: before, ownDueDate: new Date('2026-10-11T12:00:00Z') },
      null,
    ],
    [
      "is PAST_DUE once a student's own due date passed",
      { due_date: new Date('2026-10-11T12:00:00Z'), ownDueDate: before },
      'PAST_DUE',
    ],
    [
      'is CLOSED when the teacher closed it, even with an extension',
      { isClosed: true, ownDueDate: new Date('2026-10-11T12:00:00Z') },
      'CLOSED',
    ],
    [
      'is CLOSED when the teacher closed it, even if late work is allowed',
      { due_date: before, allowLateSubmissions: true, isClosed: true },
      'CLOSED',
    ],
  ])('%s', (_name, fields, expected) => {
    expect(closedReason(make(fields), now)).toBe(expected);
  });

  it('is what acceptsSubmissions reports', () => {
    expect(make({}).acceptsSubmissions).toBe(true);
    expect(make({ due_date: before }).acceptsSubmissions).toBe(false);
  });
});
