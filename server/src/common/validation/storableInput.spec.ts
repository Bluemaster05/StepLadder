import { describe, expect, it } from 'vitest';
import { storable, unstorableInputReason } from './storableInput';

const nested = (depth: number): unknown =>
  JSON.parse('['.repeat(depth) + ']'.repeat(depth));

describe('unstorableInputReason', () => {
  it.each([
    undefined,
    null,
    5,
    'plain',
    '❤️ 😀 é \n\t',
    { a: [{ b: 'c' }], d: null },
    nested(20),
  ])('accepts %j', (input) => {
    expect(unstorableInputReason(input)).toBeNull();
  });

  it.each([
    'a\u0000b',
    'half \ud83d',
    '\ude00 half',
    { a: ['ok', { b: '\u0000' }] },
    { 'key\u0000': 1 },
  ])('refuses text Postgres cannot store: %j', (input) => {
    expect(unstorableInputReason(input)).toContain('unsupported characters');
  });

  it('refuses nesting that would overflow the stack', () => {
    expect(unstorableInputReason(nested(5_000))).toContain('nested');
  });
});

describe('storable', () => {
  it('takes out what Postgres cannot store and keeps the rest', () => {
    const createdAt = new Date();
    const value = {
      createdAt,
      message: 'a\u0000b ❤️',
      half: 'x\ud83d',
      meta: { list: ['c\u0000', 1, null], ['k\u0000ey']: true },
    };
    expect(storable(value)).toEqual({
      createdAt,
      message: 'ab ❤️',
      half: 'x�',
      meta: { list: ['c', 1, null], key: true },
    });
    expect(unstorableInputReason(storable(value))).toBeNull();
  });
});
