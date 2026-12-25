import {
  DriverException,
  ForeignKeyConstraintViolationException,
  UniqueConstraintViolationException,
} from '@mikro-orm/core';
import { NotFoundException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { toErrorResponse } from './allExceptions.filter';

describe('toErrorResponse', () => {
  it('keeps the status of HTTP errors', () => {
    expect(toErrorResponse(new NotFoundException('gone'))).toMatchObject({
      status: 404,
      body: { message: 'gone' },
    });
  });

  it.each([
    new UniqueConstraintViolationException(new Error('duplicate key')),
    new ForeignKeyConstraintViolationException(new Error('violates key')),
  ])('replies 409 when another request got there first', (err) => {
    const { status, body } = toErrorResponse(err);
    expect(status).toBe(409);
    expect(body).toMatchObject({ statusCode: 409, error: 'Conflict' });
    // Nothing about the database
    expect(JSON.stringify(body)).not.toContain('key');
  });

  it.each([
    Object.assign(new Error('connect'), { code: 'ECONNREFUSED' }),
    Object.assign(new Error('terminating connection'), { code: '57P01' }),
    new DriverException(new Error('Connection terminated unexpectedly')),
  ])('replies 503 when the database cannot be reached', (err) => {
    expect(toErrorResponse(err)).toMatchObject({
      status: 503,
      body: { statusCode: 503 },
    });
  });

  it('still replies 500 to other database errors, which are bugs', () => {
    expect(
      toErrorResponse(new DriverException(new Error('syntax error'))),
    ).toEqual({
      status: 500,
      body: { statusCode: 500, message: 'Internal server error' },
    });
  });
});
