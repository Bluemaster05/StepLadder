import { ServiceUnavailableException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as argon2 from 'argon2';
import { hashPassword, MAX_WAITING, verifyPassword } from './passwordHash';

vi.mock('argon2', () => ({ hash: vi.fn(), verify: vi.fn() }));

describe('password hashing', () => {
  beforeEach(() => {
    vi.mocked(argon2.hash).mockReset();
    vi.mocked(argon2.verify).mockReset();
  });

  it('runs a few at once, makes the rest wait, and refuses when too many do', async () => {
    const finish: (() => void)[] = [];
    let running = 0;
    let most = 0;
    vi.mocked(argon2.hash).mockImplementation(async () => {
      most = Math.max(most, ++running);
      await new Promise<void>((resolve) => finish.push(resolve));
      running--;
      return 'hash';
    });

    const jobs = Array.from({ length: 3 + MAX_WAITING }, () =>
      hashPassword('pw'),
    );
    await expect(hashPassword('one too many')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    let done = false;
    void Promise.all(jobs).then(() => (done = true));
    while (!done) {
      finish.splice(0).forEach((resolve) => resolve());
      await new Promise((resolve) => setImmediate(resolve));
    }
    expect(most).toBe(3);
  });

  it('gives its place back after a failure', async () => {
    vi.mocked(argon2.hash).mockRejectedValue(new Error('no memory'));
    for (let i = 0; i < 10; i++) {
      await expect(hashPassword('pw')).rejects.toThrow('no memory');
    }
    vi.mocked(argon2.verify).mockResolvedValue(true);
    await expect(verifyPassword('hash', 'pw')).resolves.toBe(true);
  });
});
