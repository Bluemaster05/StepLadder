import { DriverException } from '@mikro-orm/core';
import { describe, expect, it } from 'vitest';
import { isDatabaseUnavailable, isUnavailable } from './isUnavailable';

const failure = (props: object, message = 'failed') =>
  Object.assign(new Error(message), props);

describe('isUnavailable', () => {
  it.each([
    [failure({ code: '57P01' }), true, true],
    [failure({ code: 'ECONNREFUSED', address: '127.0.0.1' }), true, true],
    [failure({}, 'Connection terminated unexpectedly'), true, true],
    [new DriverException(failure({ code: 'ECONNRESET' })), true, true],
    // Docker's socket, not the database
    [
      failure({ code: 'ECONNREFUSED', address: '/var/run/docker.sock' }),
      true,
      false,
    ],
    [failure({ code: 'ENOSPC' }), true, false],
    [failure({ code: '23505' }), false, false],
    [failure({}), false, false],
    ['ECONNREFUSED', false, false],
  ])('%s: %s, database: %s', (err, unavailable, database) => {
    expect(isUnavailable(err)).toBe(unavailable);
    expect(isDatabaseUnavailable(err)).toBe(database);
  });
});
