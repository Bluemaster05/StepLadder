import { ServiceUnavailableException } from '@nestjs/common';
import * as argon2 from 'argon2';

/**
 * Hashing a password takes 64 MB and a thread of the small pool that file reads and lookups
 * also use, and anyone can ask for it by signing in. So only a few run at once, the rest
 * wait their turn, and past MAX_WAITING they are refused.
 */
const MAX_RUNNING = 3;
export const MAX_WAITING = 200;

let running = 0;
const waiting: (() => void)[] = [];

async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (running >= MAX_RUNNING) {
    if (waiting.length >= MAX_WAITING) {
      throw new ServiceUnavailableException(
        'StepLadder is busy right now. Try again in a minute.',
      );
    }
    // Whoever finishes hands over their place, so `running` doesn't change
    await new Promise<void>((resolve) => waiting.push(resolve));
  } else {
    running++;
  }
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

export function hashPassword(password: string): Promise<string> {
  return inTurn(() => argon2.hash(password));
}

export function verifyPassword(
  hash: string,
  password: string,
): Promise<boolean> {
  return inTurn(() => argon2.verify(hash, password));
}
