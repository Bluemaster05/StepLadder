import { DriverException } from '@mikro-orm/core';

// Postgres shutting down, starting up or out of disk, memory or connections. SQLSTATE class
// 08 is left out: a NUL in a query gets 08P01 too
const POSTGRES_CODES = ['53100', '53200', '53300', '57P01', '57P02', '57P03'];
// A connection to Postgres or Redis failing
const NETWORK_CODES = [
  'ECONNREFUSED',
  'ECONNRESET',
  'ENOTFOUND',
  'EPIPE',
  'ETIMEDOUT',
];
// This server out of disk or file handles
const HOST_CODES = ['EMFILE', 'ENOSPC'];

function failedWith(exception: unknown, codes: string[]): boolean {
  if (!(exception instanceof Error)) return false;
  if ('code' in exception && typeof exception.code === 'string') {
    return codes.includes(exception.code);
  }
  // The driver gives a connection lost during a query no code
  return exception.message === 'Connection terminated unexpectedly';
}

/** Whether something failed because what the app needs is down or full, not over a bug. */
export function isUnavailable(exception: unknown): boolean {
  return failedWith(exception, [
    ...POSTGRES_CODES,
    ...NETWORK_CODES,
    ...HOST_CODES,
  ]);
}

/**
 * Whether a grading job failed because the database couldn't be reached. MikroORM doesn't
 * wrap every lost connection in its own error, but Docker's come from a socket file.
 */
export function isDatabaseUnavailable(exception: unknown): boolean {
  if (!failedWith(exception, [...POSTGRES_CODES, ...NETWORK_CODES])) {
    return false;
  }
  if (exception instanceof DriverException) return true;
  const isSocketFile =
    exception instanceof Error &&
    'address' in exception &&
    typeof exception.address === 'string' &&
    /[\\/]/.test(exception.address);
  return !isSocketFile;
}
