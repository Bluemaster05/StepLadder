import { describe, expect, it } from 'vitest';
import { isOpen } from './assignment-opening.rule';
import { Assignment } from './entities/assignment.entity';

describe('isOpen', () => {
  const now = new Date('2026-10-10T12:00:00Z');

  it.each<[string, Partial<Assignment>, boolean]>([
    ['without an open date', {}, true],
    ['when the open date was cleared', { open_date: null }, true],
    ['at the open date itself', { open_date: now }, true],
    [
      'before the open date',
      { open_date: new Date('2026-10-10T12:00:01Z') },
      false,
    ],
  ])('%s', (_name, fields, expected) => {
    expect(isOpen(Object.assign(new Assignment(), fields), now)).toBe(expected);
  });

  it('is part of acceptsSubmissions', () => {
    const assignment = Object.assign(new Assignment(), {
      open_date: new Date(Date.now() + 60_000),
    });
    expect(assignment.isOpen).toBe(false);
    expect(assignment.acceptsSubmissions).toBe(false);
  });
});
