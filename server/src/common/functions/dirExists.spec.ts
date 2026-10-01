import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import dirExists from './dirExists';

describe('dirExists', () => {
  let tempDir: string;

  beforeAll(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dir-exists-spec-'));
    await fs.mkdir(path.join(tempDir, 'nested'));
    await fs.writeFile(path.join(tempDir, 'file.txt'), 'hello');
  });

  afterAll(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('returns true for an existing directory', async () => {
    await expect(dirExists(tempDir)).resolves.toBe(true);
  });

  it('returns true for a nested directory', async () => {
    await expect(dirExists(path.join(tempDir, 'nested'))).resolves.toBe(true);
  });

  it('returns false for a file', async () => {
    await expect(dirExists(path.join(tempDir, 'file.txt'))).resolves.toBe(
      false,
    );
  });

  it('returns false for a missing path', async () => {
    await expect(dirExists(path.join(tempDir, 'missing'))).resolves.toBe(false);
  });

  it('returns false for an empty path', async () => {
    await expect(dirExists('')).resolves.toBe(false);
  });
});
