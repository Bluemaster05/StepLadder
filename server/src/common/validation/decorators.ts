import {
  buildMessage,
  Max,
  ValidateBy,
  ValidateIf,
  type ValidationOptions,
} from 'class-validator';

/** The largest number a Postgres integer column holds. */
export const MAX_DB_INT = 2_147_483_647;

/** At most what a Postgres integer column holds. */
export const IsWithinDbInt = () => Max(MAX_DB_INT);

/**
 * The field may be left out, but not sent as null. @IsOptional() lets null through as well,
 * which fails on save when the column isn't nullable.
 */
export const IsOmittable = () =>
  ValidateIf((_object: object, value: unknown) => value !== undefined);

/**
 * At most `max` characters, counted the way Postgres counts a varchar's. class-validator's
 * own leaves out emoji variation selectors, so it accepts "❤️" titles too long for the column.
 */
export function MaxLength(
  max: number,
  options?: ValidationOptions,
): PropertyDecorator {
  return ValidateBy(
    {
      name: 'maxLength',
      constraints: [max],
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && Array.from(value).length <= max,
        defaultMessage: buildMessage(
          (each) =>
            `${each}$property must be shorter than or equal to $constraint1 characters`,
          options,
        ),
      },
    },
    options,
  );
}

/** The dates that survive the trip to Postgres and back. */
export const MIN_DATE = new Date('0001-01-01T00:00:00.000Z');
const MAX_DATE = new Date('9999-12-31T23:59:59.999Z');

/**
 * A Date, or a string that makes one, in the years 1 to 9999. @IsISO8601() also accepts
 * forms Date can't read, such as "2026-W05-1".
 */
export function IsStorableDate(options?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: 'isStorableDate',
      validator: {
        validate: (value: unknown) => {
          if (!(value instanceof Date) && typeof value !== 'string') {
            return false;
          }
          const date = new Date(value);
          return date >= MIN_DATE && date <= MAX_DATE;
        },
        defaultMessage: buildMessage(
          (each) => `${each}$property must be a valid date`,
          options,
        ),
      },
    },
    options,
  );
}
