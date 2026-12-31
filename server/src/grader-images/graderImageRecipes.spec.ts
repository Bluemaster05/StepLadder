import { describe, expect, it } from 'vitest';
import { platformImageFor } from '../submissions/graderImages';
import { APPROVED_GRADER_IMAGES } from '../grader-configs/graderConfigDefaults';
import { GraderImageKindEnum } from './enums/graderImageBuild.enum';
import {
  DOCKER_INSTALL_COMMAND,
  GRADER_IMAGE_DIR,
  IMAGE_HOME,
  isPlatformTag,
  planImages,
  topLayer,
  type ImagePlanConfig,
} from './graderImageRecipes';

const platformTag = platformImageFor(APPROVED_GRADER_IMAGES[0]).tag;
const ZIP_A = 'a'.repeat(64);
const ZIP_B = 'b'.repeat(64);

function config(overrides: Partial<ImagePlanConfig> = {}): ImagePlanConfig {
  return {
    image: APPROVED_GRADER_IMAGES[0],
    setupCommand: null,
    buildCommand: null,
    unwrapSingleFolder: true,
    ...overrides,
  };
}

describe('planImages', () => {
  it('uses the platform image when there is no setup or build command', () => {
    const plan = planImages(
      config({ setupCommand: '  ', buildCommand: '' }),
      ZIP_A,
    );
    expect(plan).toEqual({
      platformTag,
      setup: null,
      grader: null,
      usesSetupImages: false,
    });
    expect(topLayer(plan)).toBeNull();
  });

  it('builds a setup image on the platform image, as one exec-form RUN', () => {
    const plan = planImages(
      config({ setupCommand: 'apt-get update\napt-get install -y x' }),
      ZIP_A,
    );
    expect(plan.grader).toBeNull();
    expect(plan.setup).toMatchObject({
      kind: GraderImageKindEnum.SETUP,
      parentTag: platformTag,
      zipSha256: null,
    });
    expect(plan.setup?.tag).toMatch(/^stepladder-setup:[0-9a-f]{16}$/);
    const lines = plan.setup?.dockerfile.split('\n') ?? [];
    expect(lines[0]).toBe(`FROM ${platformTag}`);
    // The newline stays inside the JSON string, so the Dockerfile keeps one RUN line
    expect(lines).toContain(
      'RUN ["bash","-e","-c","apt-get update\\napt-get install -y x"]',
    );
    expect(topLayer(plan)).toBe(plan.setup);
  });

  it('gives the build command a home folder kept in the grader image', () => {
    const plan = planImages(
      config({
        setupCommand: 'pip install --user x',
        buildCommand: 'go mod download',
      }),
      ZIP_A,
    );
    // Runs override HOME with /tmp but keep these, so per-user installs are found offline
    const grader = plan.grader?.dockerfile ?? '';
    expect(grader).toContain(`ENV HOME=${IMAGE_HOME}`);
    expect(grader).toContain(`PYTHONUSERBASE=${IMAGE_HOME}/.local`);
    expect(grader).toContain(`GOPATH=${IMAGE_HOME}/go`);
    expect(grader).toContain(`${IMAGE_HOME}/.local/bin:`);
    // Setup runs as root and installs system-wide; its per-user paths stay the default
    expect(plan.setup?.dockerfile).not.toContain('PYTHONUSERBASE');
    // The grader user can write to it during the build command
    expect(grader.indexOf(`chown -R 1000:1000 ${IMAGE_HOME}`)).toBeLessThan(
      grader.indexOf('USER node'),
    );
  });

  it('builds the grader on the setup image when there is one', () => {
    const plan = planImages(
      config({ setupCommand: 'apt-get install -y x', buildCommand: 'npm ci' }),
      ZIP_A,
    );
    expect(plan.grader).toMatchObject({
      kind: GraderImageKindEnum.GRADER,
      parentTag: plan.setup?.tag,
      zipSha256: ZIP_A,
    });
    expect(plan.grader?.tag).toMatch(/^stepladder-build:[0-9a-f]{16}$/);
    expect(plan.grader?.dockerfile).toContain(`WORKDIR ${GRADER_IMAGE_DIR}`);
    expect(plan.grader?.dockerfile).toContain('USER node');
    // The submission imports are there before the build command, and only in grader images
    expect(plan.grader?.dockerfile).toMatch(
      /COPY imports [\s\S]*ENV PYTHONPATH=[\s\S]*USER node[\s\S]*RUN/,
    );
    expect(plan.setup?.dockerfile ?? '').not.toContain('imports');
    expect(plan.grader?.dockerfile).toContain(
      'RUN ["bash","-e","-c","npm ci"]',
    );
    expect(topLayer(plan)).toBe(plan.grader);
  });

  it('builds the grader on the platform image without a setup command', () => {
    const plan = planImages(config({ buildCommand: 'make' }), ZIP_A);
    expect(plan.setup).toBeNull();
    expect(plan.grader?.parentTag).toBe(platformTag);
    expect(plan.usesSetupImages).toBe(true);
  });

  it('has no grader image until the step has a grading file', () => {
    const plan = planImages(config({ buildCommand: 'make' }), null);
    expect(plan.grader).toBeNull();
    expect(plan.usesSetupImages).toBe(true);
  });

  it('changes a tag only when one of its inputs changes', () => {
    const base = planImages(
      config({ setupCommand: 'install', buildCommand: 'build' }),
      ZIP_A,
    );
    const same = planImages(
      config({ setupCommand: ' install ', buildCommand: 'build' }),
      ZIP_A,
    );
    expect(same.setup?.tag).toBe(base.setup?.tag);
    expect(same.grader?.tag).toBe(base.grader?.tag);

    // A new zip or build command: new grader image, same setup image
    const newZip = planImages(
      config({ setupCommand: 'install', buildCommand: 'build' }),
      ZIP_B,
    );
    expect(newZip.setup?.tag).toBe(base.setup?.tag);
    expect(newZip.grader?.tag).not.toBe(base.grader?.tag);
    const newBuild = planImages(
      config({ setupCommand: 'install', buildCommand: 'build2' }),
      ZIP_A,
    );
    expect(newBuild.grader?.tag).not.toBe(base.grader?.tag);
    const unwrap = planImages(
      config({
        setupCommand: 'install',
        buildCommand: 'build',
        unwrapSingleFolder: false,
      }),
      ZIP_A,
    );
    expect(unwrap.grader?.tag).not.toBe(base.grader?.tag);

    // A new setup command changes both, since the grader image is built on it
    const newSetup = planImages(
      config({ setupCommand: 'install2', buildCommand: 'build' }),
      ZIP_A,
    );
    expect(newSetup.setup?.tag).not.toBe(base.setup?.tag);
    expect(newSetup.grader?.tag).not.toBe(base.grader?.tag);
  });

  it('installs Docker in a setup image when the config allows it, before the setup command', () => {
    const dockerOnly = planImages(config({ allowDocker: true }), null);
    expect(dockerOnly.usesSetupImages).toBe(true);
    expect(dockerOnly.setup?.parentTag).toBe(platformTag);
    const lines = dockerOnly.setup?.dockerfile.split('\n') ?? [];
    expect(lines).toEqual([
      `FROM ${platformTag}`,
      `RUN ${JSON.stringify(['bash', '-e', '-c', DOCKER_INSTALL_COMMAND])}`,
      '',
    ]);

    const both = planImages(
      config({ allowDocker: true, setupCommand: 'install' }),
      null,
    );
    const bothLines = both.setup?.dockerfile.split('\n') ?? [];
    expect(bothLines[1]).toContain('docker.io');
    expect(bothLines[2]).toBe('RUN ["bash","-e","-c","install"]');

    // Turning Docker on or off gives a different image
    const without = planImages(config({ setupCommand: 'install' }), null);
    expect(without.setup?.tag).not.toBe(both.setup?.tag);
  });

  it('refuses images that are not approved', () => {
    expect(() => planImages(config({ image: 'ubuntu:latest' }), null)).toThrow(
      /not approved/,
    );
  });
});

describe('isPlatformTag', () => {
  it('tells platform images from setup and grader builds', () => {
    expect(isPlatformTag(platformTag)).toBe(true);
    expect(isPlatformTag('stepladder-setup:0123456789abcdef')).toBe(false);
    expect(isPlatformTag('stepladder-build:0123456789abcdef')).toBe(false);
  });
});
