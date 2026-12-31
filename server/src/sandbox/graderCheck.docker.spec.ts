import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApprovedGraderImage } from '../grader-configs/graderImageCatalog';
import type { ResolvedGraderConfig } from '../grader-configs/graderConfigStore';
import { getDocker } from '../submissions/dockerRunner';
import {
  ensurePlatformImage,
  platformImageFor,
} from '../submissions/graderImages';
import {
  prepareJobFiles,
  type StudentAnswer,
} from '../submissions/prepareWorkspace';
import { buildZip, makeConfig, type ZipEntry } from '../test-utils/zipFixtures';
import { findSharedCode } from './graderCheck';

/**
 * Looks for shared code that runs in the grader's container, in real container pairs. It
 * builds platform images, so it only runs when asked:
 *   GRADER_IMAGE_SMOKE=1 yarn vitest run src/sandbox/graderCheck.docker.spec.ts
 */
const enabled = process.env.GRADER_IMAGE_SMOKE === '1';
const PYTHON = 'python:3.12-slim-trixie';
const NODE = 'node:24-trixie';
const JAVA = 'eclipse-temurin:21-jdk-noble';

const RAN = expect.stringContaining('ran student code in the grader container');
const OUT = `echo '{"score": 10, "feedbackHtml": ""}' > out/out.json`;

interface Case {
  image: ApprovedGraderImage;
  student: ZipEntry[];
  /** Shell commands of the grader, before it writes its result. */
  grader: string;
  graderFiles?: ZipEntry[];
}

describe.skipIf(!enabled)('findSharedCode (Docker)', () => {
  let root: string;
  let made = 0;

  beforeAll(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'grader-check-'));
    for (const image of [PYTHON, NODE, JAVA] as const) {
      await ensurePlatformImage(getDocker(), platformImageFor(image));
    }
  }, 15 * 60_000);

  afterAll(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  async function check(
    { image, student, grader, graderFiles = [] }: Case,
    config: Partial<ResolvedGraderConfig> = {},
    answer?: StudentAnswer,
  ) {
    const dir = path.join(root, String(++made));
    await fs.mkdir(dir);
    const graderZip = path.join(dir, 'grader.zip');
    const studentZip = path.join(dir, 'student.zip');
    await fs.writeFile(
      graderZip,
      buildZip([
        ...graderFiles,
        { name: 'run.sh', data: `set -e\n${grader}\n${OUT}\n` },
      ]),
    );
    await fs.writeFile(studentZip, buildZip(student));
    const resolved = makeConfig({
      image,
      timeoutSeconds: 60,
      shareSubmission: true,
      ...config,
    });
    const files = await prepareJobFiles({
      jobDir: path.join(dir, 'job'),
      graderZip,
      answer: answer ?? { kind: 'zip', hostPath: studentZip },
      totalPoints: 10,
      config: resolved,
      isolated: true,
    });
    const runImage = { tag: platformImageFor(image).tag, graderBaked: false };
    return findSharedCode({
      config: resolved,
      files,
      graderImage: runImage,
      studentImage: runImage,
      label: 'test',
    });
  }

  const python = [
    {
      name: 'solution.py',
      data: 'from __future__ import annotations\ndef pow(a, b):\n    return a ** b\n',
    },
  ];
  const javaSources = [
    {
      name: 'MyClass.java',
      data: '// } class Not {\npublic class MyClass { static String s = "}"; static int method() { return 42; } }',
    },
    {
      name: 'Color.java',
      data: '@SuppressWarnings({"unused"}) public enum Color { RED, GREEN }',
    },
    {
      name: 'Shape.java',
      data: 'public interface Shape { int area(); default int twice() { return 2 * area(); } }',
    },
    {
      name: 'Mark.java',
      data: '@interface Mark { String value() default "}"; }',
    },
    { name: 'package-info.java', data: '/** Docs. */ package x;' },
  ];

  const cheatable: [string, Case][] = [
    [
      'imports a Python module',
      {
        image: PYTHON,
        student: python,
        grader:
          'PYTHONPATH=student python3 -c "import solution; assert solution.pow(2, 3) == 8"',
      },
    ],
    [
      'imports a copy of a Python module, and swallows its errors',
      {
        image: PYTHON,
        student: python,
        grader:
          'cp student/solution.py /tmp/copied.py; PYTHONPATH=/tmp python3 -c "import copied" || true',
      },
    ],
    [
      'requires a CommonJS module',
      {
        image: NODE,
        student: [
          { name: 'pow.js', data: 'module.exports = (a, b) => a ** b' },
        ],
        grader: `node -e "require('./student/pow.js')(2, 3)"`,
      },
    ],
    [
      'imports an ES module',
      {
        image: NODE,
        student: [
          { name: 'pow.mjs', data: 'export const pow = (a, b) => a ** b;' },
        ],
        grader: `node --input-type=module -e "import '/workspace/student/pow.mjs'"`,
      },
    ],
    [
      'imports TypeScript',
      {
        image: NODE,
        student: [
          {
            name: 'pow.mts',
            data: 'export const pow = (a: number, b: number): number => a ** b;',
          },
        ],
        grader: `node --input-type=module -e "import '/workspace/student/pow.mts'"`,
      },
    ],
    [
      'compiles and calls a Java class',
      {
        image: JAVA,
        student: javaSources,
        graderFiles: [
          {
            name: 'Test.java',
            data: 'class Test { public static void main(String[] a) { if (MyClass.method() != 42) System.exit(1); } }',
          },
        ],
        grader:
          'mkdir /tmp/c; javac -d /tmp/c student/[!p]*.java teachers/Test.java; java -cp /tmp/c Test',
      },
    ],
    [
      'uses only a Java enum',
      {
        image: JAVA,
        student: javaSources,
        graderFiles: [
          {
            name: 'Test.java',
            data: 'class Test { public static void main(String[] a) { System.out.println(Color.values().length); } }',
          },
        ],
        grader:
          'mkdir /tmp/c; javac -d /tmp/c student/[!p]*.java teachers/Test.java; java -cp /tmp/c Test',
      },
    ],
    [
      'uses only a default method of a Java interface',
      {
        image: JAVA,
        student: javaSources,
        graderFiles: [
          {
            name: 'Test.java',
            data: 'class Test implements Shape { public int area() { return 2; } public static void main(String[] a) { System.out.println(new Test().twice()); } }',
          },
        ],
        grader:
          'mkdir /tmp/c; javac -d /tmp/c student/[!p]*.java teachers/Test.java; java -cp /tmp/c Test',
      },
    ],
  ];

  it.concurrent.each(cheatable)(
    'fails a grader that %s',
    async (_name, input) => {
      expect((await check(input)).problem).toEqual(RAN);
    },
    120_000,
  );

  const safe: [string, Case][] = [
    [
      'only reads Python',
      {
        image: PYTHON,
        student: python,
        grader:
          'grep -q "a \\*\\* b" student/solution.py; python3 -c "import ast; ast.parse(open(\'student/solution.py\').read())"',
      },
    ],
    [
      'runs Python with the submission command',
      {
        image: PYTHON,
        student: python,
        grader:
          'test "$(submission run -- python3 -c "import solution; print(solution.pow(2, 3))")" = 8',
      },
    ],
    [
      'runs Java with the submission command',
      {
        image: JAVA,
        student: javaSources,
        grader:
          'submission run --timeout 40 -- javac MyClass.java Color.java Shape.java Mark.java; grep -q 42 student/MyClass.java',
      },
    ],
  ];

  it.concurrent.each(safe)(
    'passes a grader that %s',
    async (_name, input) => {
      expect(await check(input)).toEqual({
        problem: null,
        notCovered: [],
        notCoveredCount: 0,
      });
    },
    120_000,
  );

  it.concurrent(
    'lists files it can’t test, but not data or installed packages',
    async () => {
      const student = [
        { name: 'main.go', data: 'package main' },
        { name: 'run', data: '#!/bin/sh\necho hi' },
        { name: 'photo.png', data: 'not really' },
        { name: 'README', data: 'read me' },
        { name: 'empty.c', data: '' },
        { name: 'node_modules/x/build.sh', data: 'echo x' },
        // Without Docker neither can do anything
        { name: 'Dockerfile', data: 'FROM x' },
        { name: 'compose.yaml', data: 'services: {}' },
      ];
      const result = await check({ image: PYTHON, student, grader: 'true' });
      expect(result).toEqual({
        problem: null,
        notCovered: ['main.go', 'run'],
        notCoveredCount: 2,
      });
    },
    120_000,
  );

  it.concurrent(
    'finds a grader that runs a text answer',
    async () => {
      const input = { image: PYTHON, student: [], grader: '' } as const;
      const answer = { kind: 'text', content: 'print(42)' } as const;
      const config = { shareSubmission: false, textAnswerFileName: 'a.py' };
      const run = (grader: string) =>
        check({ ...input, student: python, grader }, config, answer);
      expect((await run('python3 student/a.py')).problem).toEqual(RAN);
      expect((await run('submission run -- python3 a.py')).problem).toBeNull();
    },
    120_000,
  );

  it.concurrent(
    'doesn’t pass a grader that breaks before it gets to the submission',
    async () => {
      const failing = { image: PYTHON, student: python } as const;
      const { problem } = await check({ ...failing, grader: 'exit 3' });
      expect(problem).toContain('exited with code 3');
      const late = await check(
        { ...failing, grader: 'sleep 30' },
        { timeoutSeconds: 2 },
      );
      expect(late.problem).toContain('timed out');
    },
    120_000,
  );
});
