import { readFileSync } from 'fs';
import * as path from 'path';
import { describe, it, expect } from 'vitest';
import { GRADING_CORE_VERSION } from './version';

describe('GRADING_CORE_VERSION', () => {
  it('matches the package version', () => {
    const pkg: unknown = JSON.parse(
      readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'),
    );
    expect(pkg).toMatchObject({ version: GRADING_CORE_VERSION });
  });
});
