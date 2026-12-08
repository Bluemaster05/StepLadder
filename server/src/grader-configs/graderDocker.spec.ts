import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkDockerSettings,
  DEFAULT_DOCKER_DISK_MB,
  graderDockerDiskLimitMb,
  graderDockerEnabled,
  MAX_DOCKER_IMAGES,
  normalizeDockerImages,
  parseDockerImages,
} from './graderDocker';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('graderDockerEnabled', () => {
  it('is on only when GRADER_DOCKER_ENABLED is "true"', () => {
    vi.stubEnv('GRADER_DOCKER_ENABLED', '');
    expect(graderDockerEnabled()).toBe(false);
    vi.stubEnv('GRADER_DOCKER_ENABLED', '1');
    expect(graderDockerEnabled()).toBe(false);
    vi.stubEnv('GRADER_DOCKER_ENABLED', 'true');
    expect(graderDockerEnabled()).toBe(true);
  });
});

describe('graderDockerDiskLimitMb', () => {
  it('defaults to 10 GB and takes a positive whole number from the env', () => {
    vi.stubEnv('GRADER_DOCKER_DISK_MB', '');
    expect(graderDockerDiskLimitMb()).toBe(DEFAULT_DOCKER_DISK_MB);
    vi.stubEnv('GRADER_DOCKER_DISK_MB', '2048');
    expect(graderDockerDiskLimitMb()).toBe(2048);
    vi.stubEnv('GRADER_DOCKER_DISK_MB', '-5');
    expect(graderDockerDiskLimitMb()).toBe(DEFAULT_DOCKER_DISK_MB);
  });
});

describe('parseDockerImages', () => {
  it('splits on lines, spaces and commas, dropping blanks and repeats', () => {
    expect(parseDockerImages(' postgres:17\n\nredis:7, postgres:17 ')).toEqual([
      'postgres:17',
      'redis:7',
    ]);
    expect(parseDockerImages(null)).toEqual([]);
    expect(parseDockerImages('   ')).toEqual([]);
  });
});

describe('normalizeDockerImages', () => {
  it('saves one image per line, or null for none', () => {
    expect(normalizeDockerImages('postgres:17, redis:7', true)).toBe(
      'postgres:17\nredis:7',
    );
    expect(normalizeDockerImages(' \n ', true)).toBeNull();
    expect(normalizeDockerImages(undefined, true)).toBeNull();
  });

  it('drops the images when Docker is off', () => {
    expect(normalizeDockerImages('postgres:17', false)).toBeNull();
  });
});

describe('checkDockerSettings', () => {
  it('has nothing to say when Docker is off', () => {
    expect(checkDockerSettings({})).toEqual([]);
    expect(
      checkDockerSettings({ allowDocker: false, dockerImages: ' ' }),
    ).toEqual([]);
  });

  it('accepts a request that turns Docker off but keeps the old images', () => {
    // An API update is merged onto the saved config, so the images are still there
    vi.stubEnv('GRADER_DOCKER_ENABLED', 'false');
    expect(
      checkDockerSettings({ allowDocker: false, dockerImages: 'postgres:17' }),
    ).toEqual([]);
  });

  it('refuses Docker when the server does not offer it', () => {
    vi.stubEnv('GRADER_DOCKER_ENABLED', 'false');
    expect(checkDockerSettings({ allowDocker: true })).toEqual([
      expect.stringContaining('not available on this server'),
    ]);
  });

  it('accepts usual image names when the server offers Docker', () => {
    vi.stubEnv('GRADER_DOCKER_ENABLED', 'true');
    expect(
      checkDockerSettings({
        allowDocker: true,
        dockerImages: [
          'postgres:17',
          'redis',
          'mcr.microsoft.com/mssql/server:2022-latest',
          'ghcr.io/owner/app:v1.2',
          'localhost:5000/team/app:latest',
        ].join('\n'),
      }),
    ).toEqual([]);
  });

  it('refuses images pinned by digest, which a run could not find', () => {
    vi.stubEnv('GRADER_DOCKER_ENABLED', 'true');
    const digest = 'sha256:' + 'a'.repeat(64);
    expect(
      checkDockerSettings({
        allowDocker: true,
        dockerImages: `postgres@${digest}\npostgres:17@${digest}`,
      }),
    ).toEqual([
      `"postgres@${digest}" is pinned by digest; use a tag instead, e.g. postgres:17`,
      `"postgres:17@${digest}" is pinned by digest; use a tag instead, e.g. postgres:17`,
    ]);
  });

  it('lists bad names, too many images and the activity log', () => {
    vi.stubEnv('GRADER_DOCKER_ENABLED', 'true');
    const many = Array.from(
      { length: MAX_DOCKER_IMAGES + 1 },
      (_, i) => `img${i}`,
    );
    expect(
      checkDockerSettings({
        allowDocker: true,
        recordActivity: true,
        dockerImages: [...many, 'Postgres:17', 'bad;rm'].join('\n'),
      }),
    ).toEqual([
      'Record activity can’t be used together with Docker',
      `At most ${MAX_DOCKER_IMAGES} Docker images can be listed`,
      '"Postgres:17" is not a valid Docker image name',
      '"bad;rm" is not a valid Docker image name',
    ]);
  });
});
