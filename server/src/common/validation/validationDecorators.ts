import { applyDecorators } from '@nestjs/common';
import {
  isISO8601,
  buildMessage,
  IsInt,
  IsPositive,
  Max,
  registerDecorator,
  ValidateBy,
  ValidateIf,
  type ValidationOptions,
} from 'class-validator';

/** Maximum signed 32-bit integer accepted by Postgres INT4 columns. */
export const MAX_PG_INT = 2_147_483_647;

/** Maximum page number accepted by paged list endpoints. */
export const MAX_PAGE = 100_000;

export const MIN_VALID_YEAR = 1970;
export const MAX_VALID_YEAR = 9999;

/** Standard 4-digit calendar ISO 8601 date or date-time (rejects week/ordinal dates and 6-digit years). */
const ISO_CALENDAR_DATE_RE =
  /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/i;

/**
 * Marks a property as optional when omitted (`undefined`), while still validating
 * explicit `null` so non-nullable fields reject `null` with a 400 instead of reaching the DB.
 */
export function IsOptionalNotNull(): PropertyDecorator {
  return ValidateIf((_obj, value) => value !== undefined);
}

/** Trims leading and trailing whitespace on strings; leaves other types unchanged. */
export function trimString({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

/**
 * Parses numeric strings (from query params or multipart forms) without silently
 * coercing blank strings (`""`, `"   "`), booleans, or objects to `0` or `1`.
 */
export function toStrictNumber({ value }: { value: unknown }): unknown {
  if (value === undefined || value === null) return value;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '' ? Number.NaN : Number(trimmed);
  }
  return value;
}

/**
 * Parses nullable numeric fields sent via multipart form data, where `""` and `"null"`
 * mean `null`, while whitespace-only strings and non-numeric values fail validation.
 */
export function toNullableNumber({ value }: { value: unknown }): unknown {
  if (value === undefined) return undefined;
  if (value === null || value === '' || value === 'null') return null;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '' ? Number.NaN : Number(trimmed);
  }
  return value;
}

/**
 * Parses boolean strings (`"true"`, `"false"`) without silently ignoring or coercing
 * unrecognized strings like `"banana"`.
 */
export function toStrictBoolean({ value }: { value: unknown }): unknown {
  if (value === undefined || value === null) return value;
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  return value;
}

/** Whether a string is a valid calendar ISO 8601 date/time within Postgres-safe 4-digit years. */
export function isValidCalendarIsoString(value: string): boolean {
  if (!ISO_CALENDAR_DATE_RE.test(value)) return false;
  if (!isISO8601(value, { strict: true, strictSeparator: false })) return false;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return false;
  const year = parsed.getUTCFullYear();
  return year >= MIN_VALID_YEAR && year <= MAX_VALID_YEAR;
}

/**
 * Parses an ISO calendar date string into a `Date`, returning `NaN` for invalid or
 * out-of-range inputs so `@IsValidDate()` rejects them cleanly.
 */
export function toStrictDate({ value }: { value: unknown }): unknown {
  if (value === undefined || value === null) return value;
  if (value instanceof Date) return value;
  if (typeof value !== 'string') return Number.NaN;
  const trimmed = value.trim();
  if (!isValidCalendarIsoString(trimmed)) return Number.NaN;
  return new Date(trimmed);
}

/** Validates that a `Date` value is valid and within 4-digit years (1970–9999). */
export function IsValidDate(
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  return (object: object, propertyName: string | symbol) => {
    registerDecorator({
      name: 'isValidDate',
      target: object.constructor,
      propertyName: String(propertyName),
      options: validationOptions,
      validator: {
        validate(value: unknown) {
          if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
            return false;
          }
          const year = value.getUTCFullYear();
          return year >= MIN_VALID_YEAR && year <= MAX_VALID_YEAR;
        },
        defaultMessage(args) {
          return `${args?.property ?? 'date'} must be a valid date`;
        },
      },
    });
  };
}

/**
 * Validates that a string is a calendar ISO 8601 date/time that `Date` and Postgres can read.
 * Rejects ISO week dates (`2026-W01`), ordinal dates, invalid calendar days, and out-of-range years.
 */
export function IsValidIsoDate(
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  return (object: object, propertyName: string | symbol) => {
    registerDecorator({
      name: 'isValidIsoDate',
      target: object.constructor,
      propertyName: String(propertyName),
      options: validationOptions,
      validator: {
        validate(value: unknown) {
          return typeof value === 'string' && isValidCalendarIsoString(value);
        },
        defaultMessage(args) {
          return `${args?.property ?? 'date'} must be a valid date`;
        },
      },
    });
  };
}

/** Positive 32-bit whole number ID, suitable for database primary/foreign key fields. */
export function IsPositiveId(
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  return applyDecorators(
    IsInt(validationOptions),
    IsPositive(validationOptions),
    Max(MAX_PG_INT, validationOptions),
  );
}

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
