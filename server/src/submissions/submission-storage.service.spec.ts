import { promises as fs } from 'fs';
import { Logger } from '@nestjs/common';
import os from 'os';
import path from 'path';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { SubmissionStorageService } from './submission-storage.service';
import { stub } from '../test-utils/stub';

describe('SubmissionStorageService', () => {
  let root: string;
  let dir: string;
  let service: SubmissionStorageService;
  const originalStorageDir = process.env.STORAGE_DIR;

  // Uploads arrive as temp files (see ZipUploadInterceptor)
  let uploadCount = 0;
  const upload = async (content: string) => {
    const tempPath = path.join(root, `upload-${++uploadCount}.upload`);
    await fs.writeFile(tempPath, content);
    return stub<Express.Multer.File>({ path: tempPath });
  };

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'submission-storage-'));
    dir = path.join(root, 'submissions');
    // The folder is read when the service is built
    process.env.STORAGE_DIR = root;
    service = new SubmissionStorageService();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    if (originalStorageDir === undefined) {
      delete process.env.STORAGE_DIR;
    } else {
      process.env.STORAGE_DIR = originalStorageDir;
    }
    await fs.rm(root, { recursive: true, force: true });
  });

  it('creates the folder on first save and names the file by step, user and time', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1234);

    const file = await upload('zip bytes');
    const name = await service.saveFile(file, 3, 7);

    expect(name).toBe('3_7_1234.zip');
    await expect(fs.readFile(path.join(dir, name), 'utf8')).resolves.toBe(
      'zip bytes',
    );
    // Moved, not copied
    await expect(fs.access(file.path)).rejects.toThrow();
  });

  it('keeps earlier attempts when the same student uploads again', async () => {
    vi.spyOn(Date, 'now').mockReturnValueOnce(1).mockReturnValueOnce(2);
    await service.saveFile(await upload('first'), 3, 7);
    await service.saveFile(await upload('second'), 3, 7);

    expect((await fs.readdir(dir)).sort()).toEqual(['3_7_1.zip', '3_7_2.zip']);
  });

  it('logs and carries on when the folder cannot be created', async () => {
    const error = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    vi.spyOn(fs, 'mkdir').mockRejectedValueOnce(new Error('EACCES'));

    await service.createBasePathIfNotExists();

    expect(error).toHaveBeenCalledWith(
      'Error creating base path for submissions',
      expect.stringContaining('EACCES'),
    );
  });
});
