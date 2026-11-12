import { describe, it, expect } from 'vitest';
import { BUILT_IN_GRADER_CONFIG } from './defaults';
import {
  GRADER_CONFIG_EXPORT_FORMAT,
  GRADER_CONFIG_EXPORT_VERSION,
  parseGraderConfigExport,
} from './exportFormat';

const limits = { maxGraderTimeoutSeconds: 600, maxGraderMemoryMb: 2048 };

const file = (overrides: Record<string, unknown> = {}) => ({
  format: GRADER_CONFIG_EXPORT_FORMAT,
  version: GRADER_CONFIG_EXPORT_VERSION,
  exportedAt: '2026-11-12T10:00:00.000Z',
  config: { ...BUILT_IN_GRADER_CONFIG },
  ...overrides,
});

describe('parseGraderConfigExport', () => {
  it('reads a valid file', () => {
    expect(parseGraderConfigExport(file(), limits)).toEqual({
      ok: true,
      file: file(),
    });
  });

  it('reads a file without exportedAt', () => {
    const parsed = parseGraderConfigExport(
      file({ exportedAt: undefined }),
      limits,
    );
    expect(parsed.ok).toBe(true);
  });

  it.each([null, [], 'text', 3])(
    'refuses %j, which is not an object',
    (json) => {
      expect(parseGraderConfigExport(json, limits)).toEqual({
        ok: false,
        errors: ['The file must contain a JSON object'],
      });
    },
  );

  it('checks the format and version with the same words as the API', () => {
    expect(
      parseGraderConfigExport(file({ format: 'other', version: 2 }), limits),
    ).toEqual({
      ok: false,
      errors: [
        'format must be "stepladder-grader-config"',
        'version must be 1',
      ],
    });
  });

  it('refuses a file without a config object', () => {
    expect(parseGraderConfigExport(file({ config: 'x' }), limits)).toEqual({
      ok: false,
      errors: ['config must be an object'],
    });
  });

  it('checks the config like saving one', () => {
    expect(
      parseGraderConfigExport(
        file({ config: { ...BUILT_IN_GRADER_CONFIG, timeoutSeconds: 601 } }),
        limits,
      ),
    ).toEqual({
      ok: false,
      errors: ['Time limit can be at most 600 seconds (the platform maximum)'],
    });
  });
});
