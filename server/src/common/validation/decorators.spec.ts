import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { IsOmittable, IsStorableDate, MaxLength } from './decorators';

class Dto {
  @MaxLength(3)
  @IsOmittable()
  text?: unknown;

  @IsStorableDate()
  @IsOmittable()
  date?: unknown;
}

const isValid = async (values: Partial<Dto>) =>
  (await validate(Object.assign(new Dto(), values))).length === 0;

describe('validation decorators', () => {
  it('lets a field be left out but not be null', async () => {
    await expect(isValid({})).resolves.toBe(true);
    await expect(isValid({ text: null })).resolves.toBe(false);
  });

  it.each([
    ['abc', true],
    ['abcd', false],
    // One character each to Postgres, though two in JavaScript
    ['😀😀😀', true],
    // Two each: the heart and its variation selector
    ['❤️', true],
    ['❤️❤️', false],
    [5, false],
  ])('counts characters like a varchar: %s', async (text, ok) => {
    await expect(isValid({ text })).resolves.toBe(ok);
  });

  it.each([
    ['2026-01-01T00:00:00Z', true],
    [new Date(), true],
    ['0001-01-01', true],
    ['9999-12-31T23:59:59.999Z', true],
    ['0000-12-31', false],
    ['9999-12-31T23:59:59-01:00', false],
    ['2026-W05-1', false],
    ['20260101', false],
    [new Date(NaN), false],
    [20260101, false],
  ])('accepts only dates Postgres can store: %s', async (date, ok) => {
    await expect(isValid({ date })).resolves.toBe(ok);
  });
});
