import { BadRequestException } from '@nestjs/common';
import type { ValidationError } from 'class-validator';
import { CreateAssignmentDto } from '../../assignments/dto/create-assignment.dto';
import { UpdateCourseDto } from '../../courses/dto/update-course.dto';
import {
  createValidationPipe,
  formatValidationErrors,
  humanizeFieldName,
  unusableInput,
} from './validationExceptionFactory';

describe('validationExceptionFactory', () => {
  it('looks for NULs without walking the gaps of a list with a huge index in it', () => {
    const list: unknown[] = [];
    list[4_000_000_000] = 'a\0';
    const started = Date.now();
    expect(unusableInput({ list })).toHaveLength(1);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('humanizes known labels, snake_case, and camelCase property names', () => {
    expect(humanizeFieldName('title')).toBe('Title');
    expect(humanizeFieldName('due_date')).toBe('Due date');
    expect(humanizeFieldName('visableToStudents')).toBe('Publish to students');
    expect(humanizeFieldName('custom_field_name')).toBe('Custom field name');
    expect(humanizeFieldName('someOtherProp')).toBe('Some other prop');
  });

  it('formats maxLength, minLength, required, numeric, and date constraints into readable sentences', () => {
    const errors: ValidationError[] = [
      {
        property: 'title',
        constraints: {
          maxLength: 'title must be shorter than or equal to 50 characters',
        },
      },
      {
        property: 'due_date',
        constraints: {
          isIso8601: 'due_date must be a valid ISO 8601 date string',
        },
      },
      {
        property: 'sequence_number',
        constraints: {
          max: 'sequence_number must not be greater than 999999',
          isInt: 'sequence_number must be an integer number',
        },
      },
      {
        property: 'firstName',
        constraints: {
          isNotEmpty: 'firstName should not be empty',
        },
      },
      {
        property: 'password',
        constraints: {
          minLength: 'password must be longer than or equal to 6 characters',
        },
      },
      {
        property: 'name',
        constraints: {
          minLength: 'name must be longer than or equal to 1 characters',
        },
      },
      {
        property: 'extraField',
        constraints: {
          whitelistValidation: 'property extraField should not exist',
        },
      },
    ];

    expect(formatValidationErrors(errors)).toEqual([
      'Title must be 50 characters or fewer.',
      'Due date must be a valid date.',
      'Sequence number must be a whole number.',
      'First name is required.',
      'Password must be at least 6 characters.',
      'Name is required.',
      'Unexpected field "extraField".',
    ]);
  });

  it('preserves explicit custom DTO messages verbatim', () => {
    const errors: ValidationError[] = [
      {
        property: 'format',
        constraints: {
          isIn: 'format must be "stepladder-grader-config"',
        },
      },
    ];
    // Starts with `format `, so check explicit non-default messages:
    expect(
      formatValidationErrors([
        {
          property: 'config',
          constraints: {
            isObject: 'Configuration payload must be an object',
          },
        },
      ]),
    ).toEqual(['Configuration payload must be an object']);

    expect(formatValidationErrors(errors)).toEqual([
      'Format must be "stepladder-grader-config".',
    ]);
  });

  it('flattens nested validation errors', () => {
    const errors: ValidationError[] = [
      {
        property: 'settings',
        children: [
          {
            property: 'memoryMb',
            constraints: {
              min: 'memoryMb must not be less than 64',
            },
          },
        ],
      },
    ];

    expect(formatValidationErrors(errors)).toEqual([
      'Memory limit must be at least 64.',
    ]);
  });

  it('formats real DTO validation errors through createValidationPipe().transform()', async () => {
    const pipe = createValidationPipe();

    const assignmentErr = await pipe
      .transform(
        { title: 'A'.repeat(51), course_id: 1, due_date: 'not-a-date' },
        { type: 'body', metatype: CreateAssignmentDto },
      )
      .catch((err: unknown) => err);

    expect(assignmentErr).toBeInstanceOf(BadRequestException);
    expect((assignmentErr as BadRequestException).getResponse()).toEqual({
      statusCode: 400,
      error: 'Bad Request',
      message: [
        'Title must be 50 characters or fewer.',
        'Due date must be a valid date.',
      ],
    });

    const blankTitleErr = await pipe
      .transform(
        { title: '   ', course_id: 1 },
        { type: 'body', metatype: CreateAssignmentDto },
      )
      .catch((err: unknown) => err);

    expect(blankTitleErr).toBeInstanceOf(BadRequestException);
    expect((blankTitleErr as BadRequestException).getResponse()).toEqual({
      statusCode: 400,
      error: 'Bad Request',
      message: ['Title is required.'],
    });

    const courseErr = await pipe
      .transform(
        { sequence_number: 1_000_000, year: 2026.5 },
        { type: 'body', metatype: UpdateCourseDto },
      )
      .catch((err: unknown) => err);

    expect(courseErr).toBeInstanceOf(BadRequestException);
    expect((courseErr as BadRequestException).getResponse()).toEqual({
      statusCode: 400,
      error: 'Bad Request',
      message: [
        'Sequence number must be at most 999,999.',
        'Year must be a whole number.',
      ],
    });
  });
});
