import { promises as fs } from 'fs';
import path from 'path';
import {
  fixtureHash,
  loadRecordedResults,
  RECORDINGS,
  recordingKey,
  SEED_DATA_DIR,
} from './fixtures';
import { seedProfileFromEnv } from './profile';

describe('seed fixtures', () => {
  it('has a recorded result for every recording, made from the current files', async () => {
    const recorded = await loadRecordedResults();
    const stale: string[] = [];
    for (const { grader, case: caseId } of RECORDINGS) {
      const key = recordingKey(grader, caseId);
      const run = recorded[key];
      if (!run || run.fixtureHash !== (await fixtureHash(grader, caseId))) {
        stale.push(key);
      }
    }
    // Fix by running "yarn seed:record" (needs Docker), then commit seed-data/recorded/
    expect(stale).toEqual([]);
  });

  it('keeps fixture files on LF line endings', async () => {
    // A CRLF run.sh or grade.py breaks bash and python in the grading container, and
    // changes the zips, so the recordings would look stale
    const withCrlf: string[] = [];
    for (const dir of ['graders', 'submissions']) {
      const root = path.join(SEED_DATA_DIR, dir);
      for (const entry of await fs.readdir(root, { recursive: true })) {
        const file = path.join(root, entry);
        if ((await fs.stat(file)).isFile()) {
          const text = await fs.readFile(file, 'utf8');
          if (text.includes('\r\n')) withCrlf.push(entry);
        }
      }
    }
    expect(withCrlf).toEqual([]);
  });
});

describe('seedProfileFromEnv', () => {
  it('defaults to medium and accepts any case', () => {
    expect(seedProfileFromEnv(undefined)).toBe('medium');
    expect(seedProfileFromEnv('')).toBe('medium');
    expect(seedProfileFromEnv(' Large ')).toBe('large');
  });

  it('only adds demo accounts outside production', () => {
    expect(seedProfileFromEnv(undefined, 'production')).toBe('base');
    expect(seedProfileFromEnv('base', 'production')).toBe('base');
    expect(() => seedProfileFromEnv('medium', 'production')).toThrow(
      /demo accounts/,
    );
  });

  it('rejects unknown profiles', () => {
    expect(() => seedProfileFromEnv('huge')).toThrow(/small, medium, large/);
  });
});
