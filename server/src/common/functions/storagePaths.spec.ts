import path from 'path';
import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  getGradingFilesDir,
  getStorageRoot,
  getSubmissionsDir,
} from './storagePaths';

describe('storagePaths', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe('getStorageRoot', () => {
    it('uses STORAGE_DIR when set, resolved to an absolute path', () => {
      vi.stubEnv('STORAGE_DIR', 'some/relative/dir');
      expect(getStorageRoot()).toBe(path.resolve('some/relative/dir'));
      expect(path.isAbsolute(getStorageRoot())).toBe(true);
    });

    it('keeps an absolute STORAGE_DIR as-is (normalized)', () => {
      const abs = path.resolve('/srv/shared/storage');
      vi.stubEnv('STORAGE_DIR', abs);
      expect(getStorageRoot()).toBe(abs);
    });

    it('prefers STORAGE_DIR over NODE_ENV=test', () => {
      vi.stubEnv('NODE_ENV', 'test');
      vi.stubEnv('STORAGE_DIR', 'custom');
      expect(getStorageRoot()).toBe(path.resolve('custom'));
    });

    it('defaults to ./storage-test when NODE_ENV is test', () => {
      vi.stubEnv('STORAGE_DIR', '');
      vi.stubEnv('NODE_ENV', 'test');
      expect(getStorageRoot()).toBe(path.resolve('storage-test'));
    });

    it.each(['development', 'production'])(
      'defaults to ./storage when NODE_ENV is %s',
      (env) => {
        vi.stubEnv('STORAGE_DIR', '');
        vi.stubEnv('NODE_ENV', env);
        expect(getStorageRoot()).toBe(path.resolve('storage'));
      },
    );
  });

  it('getSubmissionsDir is <root>/submissions', () => {
    vi.stubEnv('STORAGE_DIR', 'root-a');
    expect(getSubmissionsDir()).toBe(
      path.join(path.resolve('root-a'), 'submissions'),
    );
  });

  it('getGradingFilesDir is <root>/gradingfiles', () => {
    vi.stubEnv('STORAGE_DIR', 'root-b');
    expect(getGradingFilesDir()).toBe(
      path.join(path.resolve('root-b'), 'gradingfiles'),
    );
  });

  it('re-reads the environment on every call', () => {
    vi.stubEnv('STORAGE_DIR', 'first');
    const first = getSubmissionsDir();
    vi.stubEnv('STORAGE_DIR', 'second');
    expect(getSubmissionsDir()).not.toBe(first);
  });
});
