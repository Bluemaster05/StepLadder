import { describe, it, expect } from 'vitest';
import { BUILT_IN_GRADER_CONFIG, DEFAULT_PLATFORM_LIMITS } from './defaults';
import { MAX_PATH_LENGTH } from './paths';
import {
  GRADER_CONFIG_FIELDS,
  type GraderConfigInput,
  MAX_COMMAND_LENGTH,
  MAX_NAME_LENGTH,
  MAX_NOTES_LENGTH,
  MAX_SETUP_COMMAND_LENGTH,
  validateGraderConfig,
} from './validateGraderConfig';

const limits = { maxGraderTimeoutSeconds: 600, maxGraderMemoryMb: 2048 };

const valid = (overrides: GraderConfigInput = {}): GraderConfigInput => ({
  ...BUILT_IN_GRADER_CONFIG,
  description: null,
  notes: null,
  setupCommand: null,
  ...overrides,
});

describe('validateGraderConfig', () => {
  it('accepts the built-in default config', () => {
    expect(validateGraderConfig(valid(), DEFAULT_PLATFORM_LIMITS)).toEqual([]);
  });

  it('accepts a config without the optional fields', () => {
    const config = valid();
    delete config.description;
    delete config.notes;
    delete config.setupCommand;
    delete config.reportFilePath;
    delete config.recordActivity;
    delete config.recordFileOpens;
    expect(validateGraderConfig(config, limits)).toEqual([]);
  });

  it('knows every field of the built-in config', () => {
    for (const key of Object.keys(BUILT_IN_GRADER_CONFIG)) {
      expect(GRADER_CONFIG_FIELDS).toContain(key);
    }
  });

  it('refuses unknown fields with the same words as the API', () => {
    expect(validateGraderConfig(valid({ owner: 3 }), limits)).toEqual([
      'property owner should not exist',
    ]);
  });

  it.each([
    ['name', 'Name'],
    ['image', 'Image'],
    ['command', 'Command'],
    ['studentDir', 'Student folder'],
    ['unwrapSingleFolder', 'Unwrap single folder'],
  ])('requires %s', (key, label) => {
    const config = valid();
    delete config[key];
    const errors = validateGraderConfig(config, limits);
    expect(errors.some((error) => error.startsWith(label))).toBe(true);
  });

  it.each([
    ['name', MAX_NAME_LENGTH, 'Name'],
    ['notes', MAX_NOTES_LENGTH, 'Notes'],
    ['setupCommand', MAX_SETUP_COMMAND_LENGTH, 'Setup command'],
    ['command', MAX_COMMAND_LENGTH, 'Command'],
  ])('caps %s at %i characters', (key, max, label) => {
    expect(
      validateGraderConfig(valid({ [key]: 'x'.repeat(max) }), limits),
    ).toEqual([]);
    expect(
      validateGraderConfig(valid({ [key]: 'x'.repeat(max + 1) }), limits),
    ).toContain(`${label} must be at most ${max} characters`);
  });

  it('reports a too-long path once, not twice', () => {
    const errors = validateGraderConfig(
      valid({ studentDir: 'a'.repeat(MAX_PATH_LENGTH + 1) }),
      limits,
    );
    expect(
      errors.filter((error) => error.includes('at most 200 characters')),
    ).toHaveLength(1);
  });

  it('refuses fields of the wrong type', () => {
    expect(
      validateGraderConfig(
        valid({ name: 5, recordActivity: 'yes', timeoutSeconds: '30' }),
        limits,
      ),
    ).toEqual([
      'Name must be text',
      'Record activity must be true or false',
      'Time limit must be a whole number of seconds',
    ]);
  });

  it('only allows approved images and known network settings', () => {
    expect(
      validateGraderConfig(
        valid({ image: 'ubuntu:latest', networkAccess: 'SOME' }),
        limits,
      ),
    ).toEqual([
      'Image must be one of: node:20-bullseye',
      'Network access must be one of: NONE, FULL',
    ]);
  });

  it.each([
    [{ timeoutSeconds: 0 }, 'Time limit must be at least 1 seconds'],
    [{ timeoutSeconds: 1.5 }, 'Time limit must be a whole number of seconds'],
    [{ memoryMb: 63 }, 'Memory limit must be at least 64 MB'],
  ])('enforces the minimums (%o)', (overrides, message) => {
    expect(validateGraderConfig(valid(overrides), limits)).toEqual([message]);
  });

  it('holds time and memory to the platform limits', () => {
    expect(
      validateGraderConfig(
        valid({ timeoutSeconds: 601, memoryMb: 4096 }),
        limits,
      ),
    ).toEqual([
      'Time limit can be at most 600 seconds (the platform maximum)',
      'Memory limit can be at most 2048 MB (the platform maximum)',
    ]);
    expect(
      validateGraderConfig(
        valid({ timeoutSeconds: 600, memoryMb: 2048 }),
        limits,
      ),
    ).toEqual([]);
  });

  it('reports path problems, then limits, then a blank name, as the API always has', () => {
    expect(
      validateGraderConfig(
        valid({ name: '   ', timeoutSeconds: 601, outputFilePath: '/abs' }),
        limits,
      ),
    ).toEqual([
      'Output file must be a relative path inside the workspace (use forward slashes, no leading /)',
      'Time limit can be at most 600 seconds (the platform maximum)',
      'Name is required',
    ]);
  });

  it('includes the path rules', () => {
    expect(
      validateGraderConfig(
        valid({ outputFilePath: 'student/out.json' }),
        limits,
      ),
    ).toEqual([
      "Output file can't be inside the student folder, or a student could supply it in their submission",
    ]);
  });
});
