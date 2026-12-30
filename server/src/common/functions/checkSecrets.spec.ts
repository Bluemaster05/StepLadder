import { readFileSync } from 'fs';
import path from 'path';
import { parse } from 'dotenv';
import { describe, expect, it } from 'vitest';
import { checkSecrets } from './checkSecrets';

const good = {
  NODE_ENV: 'production',
  JWT_SECRET: 'a'.repeat(64),
  CSRF_SECRET: 'b'.repeat(64),
};

describe('checkSecrets', () => {
  it('accepts long, different secrets', () => {
    expect(() => checkSecrets(good)).not.toThrow();
  });

  it.each([
    ['missing', undefined, 'is not set'],
    ['short', 'secret', 'is shorter than 32 characters'],
  ])('refuses a %s secret', (_name, value, problem) => {
    expect(() => checkSecrets({ ...good, JWT_SECRET: value })).toThrow(problem);
    expect(() => checkSecrets({ ...good, CSRF_SECRET: value })).toThrow(
      problem,
    );
  });

  it('refuses the values in the repo', () => {
    const published = parse(
      readFileSync(path.join(__dirname, '../../../.env.test')),
    );
    for (const name of ['JWT_SECRET', 'CSRF_SECRET']) {
      expect(() => checkSecrets({ ...good, [name]: published[name] })).toThrow(
        'is the example value',
      );
    }
  });

  it('refuses the same value for both', () => {
    expect(() =>
      checkSecrets({ ...good, CSRF_SECRET: good.JWT_SECRET }),
    ).toThrow('must be different');
  });

  it('leaves development alone', () => {
    expect(() => checkSecrets({ NODE_ENV: 'develop' })).not.toThrow();
  });
});
