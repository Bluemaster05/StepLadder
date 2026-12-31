import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import * as path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  APPROVED_GRADER_IMAGES,
  type ApprovedGraderImage,
} from '../grader-configs/graderImageCatalog';
import { planImages } from '../grader-images/graderImageRecipes';
import { buildLayer, DockerPairs, inGrader } from '../test-utils/dockerPairs';
import { buildZip, type ZipEntry } from '../test-utils/zipFixtures';
import { getDocker } from './dockerRunner';
import { ensurePlatformImage, platformImageFor } from './graderImages';

/**
 * The same grader, written with each language's `submission` import. Like
 * gradingPair.docker.spec.ts, it only runs when asked:
 *   GRADER_IMAGE_SMOKE=1 yarn vitest run src/submissions/submissionImports.docker.spec.ts
 */
const enabled = process.env.GRADER_IMAGE_SMOKE === '1';

const fixture = (name: string, as = name): ZipEntry => ({
  name: as,
  data: readFileSync(
    path.join(__dirname, '__fixtures__', 'imports', name),
    'utf8',
  ).replaceAll('\r\n', '\n'),
});

interface ImportCase {
  language: string;
  images: readonly ApprovedGraderImage[];
  files: string[];
  /** Run in the grader's folder. */
  build?: string;
  command: string;
}

const NODE_IMAGES = ['node:20-bullseye', 'node:24-trixie'] as const;
const JAVA = 'eclipse-temurin:21-jdk-noble';
const DOTNET = 'mcr.microsoft.com/dotnet/sdk:10.0-noble';

const IMPORTS: ImportCase[] = [
  {
    language: 'Python',
    images: APPROVED_GRADER_IMAGES,
    files: ['grade.py'],
    command: 'python3 teachers/grade.py',
  },
  {
    language: 'JavaScript',
    images: NODE_IMAGES,
    files: ['grade.cjs'],
    command: 'node teachers/grade.cjs',
  },
  {
    language: 'TypeScript',
    images: ['node:24-trixie'],
    files: ['grade.mts'],
    command: 'node teachers/grade.mts',
  },
  {
    language: 'Java',
    images: [JAVA],
    files: ['Grade.java'],
    build: 'javac Grade.java',
    command: 'java -cp "teachers:$CLASSPATH" Grade',
  },
  {
    language: 'Java without a build',
    images: [JAVA],
    files: ['Grade.java'],
    command: 'java teachers/Grade.java',
  },
  {
    language: 'C#',
    images: [DOTNET],
    files: ['Grade.cs', 'Grade.csproj'],
    build: 'dotnet build -o built',
    command: 'dotnet teachers/built/Grade.dll',
  },
  {
    language: 'F#',
    images: [DOTNET],
    files: ['Grade.fs', 'Grade.fsproj'],
    build: 'dotnet build -o built',
    command: 'dotnet teachers/built/Grade.dll',
  },
  {
    language: 'C',
    images: ['gcc:14-trixie', 'node:20-bullseye'],
    files: ['grade.c'],
    build: 'gcc -Wall -Wextra -Werror -Wno-unused-result -o grade grade.c',
    command: 'teachers/grade',
  },
  {
    language: 'C++',
    images: ['gcc:14-trixie'],
    files: ['grade.cpp'],
    build: 'g++ -std=c++20 -Wall -Wextra -Werror -o grade grade.cpp',
    command: 'teachers/grade',
  },
];

const CASES = IMPORTS.flatMap((options) =>
  options.images.map((image) => ({ ...options, image })),
);

const CHECKS = [
  'call',
  'failure',
  'get',
  'list',
  'put',
  'run',
  'server',
  'text',
  'thrown',
  'timeout',
  'uploaded',
];

describe.skipIf(!enabled)(
  'the submission imports (Docker)',
  { timeout: 5 * 60_000 },
  () => {
    let pairs: DockerPairs;

    beforeAll(async () => {
      pairs = await DockerPairs.create({
        image: 'python:3.12-slim-trixie',
        grader: [],
      });
      await Promise.all(
        APPROVED_GRADER_IMAGES.map((image) =>
          ensurePlatformImage(getDocker(), platformImageFor(image)),
        ),
      );
    }, 15 * 60_000);

    afterAll(async () => {
      await pairs.cleanUp();
    });

    /** The checks that pass, as the grader prints them. */
    async function grade(options: (typeof CASES)[number], solution: string) {
      const { pair } = await pairs.start({
        image: options.image,
        grader: options.files.map((name) => fixture(name)),
        student: [fixture(solution, 'solution.py'), fixture('server.py')],
        config: { memoryMb: 1024 },
      });
      try {
        const result = await inGrader(
          pair,
          [
            ...(options.build ? [`(cd teachers && ${options.build}) >&2`] : []),
            options.command,
          ].join(' && '),
          120,
        );
        if (result.exitCode !== 0) throw new Error(result.stderr);
        const checks = JSON.parse(result.stdout) as Record<string, boolean>;
        expect(Object.keys(checks).sort()).toEqual(CHECKS);
        return CHECKS.filter((name) => checks[name]);
      } finally {
        await pair.remove();
      }
    }

    it.each(CASES)(
      '$language in $image gives the same score as the others',
      async (options) => {
        expect(await grade(options, 'solution.py')).toEqual(CHECKS);
        // Only what doesn't depend on the student's solution
        expect(await grade(options, 'cheat.py')).toEqual([
          'failure',
          'put',
          'server',
          'timeout',
          'uploaded',
        ]);
      },
    );

    it.each(
      CASES.filter(
        ({ build, image }) => build !== undefined && image !== NODE_IMAGES[0],
      ),
    )(
      'has the $language import while a grader is built',
      async ({ image, files, build, command }) => {
        const zip = buildZip(files.map((name) => fixture(name)));
        const plan = planImages(
          { image, buildCommand: build, unwrapSingleFolder: true },
          createHash('sha256').update(zip).digest('hex'),
        );
        await buildLayer(plan.grader!, zip);
        const { pair } = await pairs.start({
          image,
          student: [fixture('solution.py'), fixture('server.py')],
          pair: { graderImage: { tag: plan.grader!.tag, graderBaked: true } },
        });
        try {
          const result = await inGrader(pair, command, 60);
          expect(result.stderr).not.toContain('error');
          const checks = JSON.parse(result.stdout) as Record<string, boolean>;
          expect(CHECKS.filter((name) => checks[name])).toEqual(CHECKS);
        } finally {
          await pair.remove();
          await getDocker().getImage(plan.grader!.tag).remove();
        }
      },
    );
  },
);
