import { promises as fs } from 'fs';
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

  const upload = (content: string) =>
    stub<Express.Multer.File>({ buffer: Buffer.from(content) });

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

    const name = await service.saveFile(upload('zip bytes'), 3, 7);

    expect(name).toBe('3_7_1234.zip');
    await expect(fs.readFile(path.join(dir, name), 'utf8')).resolves.toBe(
      'zip bytes',
    );
  });

  it('keeps earlier attempts when the same student uploads again', async () => {
    vi.spyOn(Date, 'now').mockReturnValueOnce(1).mockReturnValueOnce(2);
    await service.saveFile(upload('first'), 3, 7);
    await service.saveFile(upload('second'), 3, 7);

    expect((await fs.readdir(dir)).sort()).toEqual(['3_7_1.zip', '3_7_2.zip']);
  });

  it('logs and carries on when the folder cannot be created', async () => {
    const error = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    vi.spyOn(fs, 'mkdir').mockRejectedValueOnce(new Error('EACCES'));

    await service.createBasePathIfNotExists();

    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('Error creating base path for submissions'),
    );
  });
});
