import { readFileSync } from 'fs';
import * as path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  APPROVED_GRADER_IMAGES,
  type ApprovedGraderImage,
} from '../grader-configs/graderImageCatalog';
import { StudentNetworkEnum } from '../grader-configs/enums/studentNetwork.enum';
import { setupRecipe } from '../grader-images/graderImageRecipes';
import type { LabDto } from '../labs/dto/lab.dto';
import { getDocker } from '../submissions/dockerRunner';
import {
  ensurePlatformImage,
  platformImageFor,
} from '../submissions/graderImages';
import { findSharedCode } from '../sandbox/graderCheck';
import {
  buildLayer,
  DockerPairs,
  inGrader,
  type PairOptions,
} from '../test-utils/dockerPairs';
import type { ZipEntry } from '../test-utils/zipFixtures';
import { agentKitFiles } from './agentKit';

/**
 * Runs the examples in agent-docs/submission.md and the starter kit's grader as written, in
 * real containers. Like gradingPair.docker.spec.ts, it only runs when asked:
 *   GRADER_IMAGE_SMOKE=1 yarn vitest run src/agent-access/agentExamples.docker.spec.ts
 */
const enabled = process.env.GRADER_IMAGE_SMOKE === '1';
const PYTHON = 'python:3.12-slim-trixie';
const NODE = 'node:24-trixie';

const guide = readFileSync(
  path.resolve('agent-docs', 'submission.md'),
  'utf8',
).replaceAll('\r\n', '\n');
const blocks = [...guide.matchAll(/^```(\w+)\n([\s\S]*?)^```$/gm)].map(
  ([, language, code]) => ({ language, code }),
);
const isStudents = (code: string) => code.startsWith('def power');
const isSteps = (code: string) => code.startsWith('# steps.py');
const find = (test: (code: string) => boolean) =>
  blocks.find(({ code }) => test(code))?.code ?? '';

const STUDENT: ZipEntry[] = [
  { name: 'solution.py', data: find(isStudents) },
  {
    name: 'main.py',
    data: 'from solution import power\nprint(power(*map(int, input().split())))\n',
  },
  {
    name: 'report.py',
    data: 'open("report.csv", "w").write("name,total\\npen,3\\n")\n',
  },
  {
    name: 'stack.py',
    data: 'class Stack(list):\n    def push(self, item):\n        self.append(item)\n',
  },
  {
    name: 'server.js',
    data: "require('http').createServer((req, res) => res.end('OK')).listen(3000);\n",
  },
];

/** An example's imports at the top, and the rest wherever the language wants statements. */
function split(code: string): { top: string; body: string } {
  const lines = code.split('\n');
  const isTop = (line: string) => /^(import |#include |using )/.test(line);
  return {
    top: lines.filter(isTop).join('\n'),
    body: lines.filter((line) => !isTop(line)).join('\n'),
  };
}

interface Program {
  image: ApprovedGraderImage;
  files: (code: string) => Record<string, string>;
  command: string;
}

/** How to run each language's examples. Each prints whether it passed. */
const PROGRAMS: Record<string, Program> = {
  python: {
    image: PYTHON,
    files: (code) => ({
      'grade.py': `paths = {"grader": "teachers"}\n${code}\nprint(str(passed).lower())\n`,
      'steps.py': find(isSteps),
    }),
    command: 'python3 teachers/grade.py | tail -1',
  },
  js: {
    image: NODE,
    files: (code) => ({ 'grade.js': `${code}\nconsole.log(passed);\n` }),
    command: 'node teachers/grade.js',
  },
  ts: {
    image: NODE,
    files: (code) => ({ 'grade.mts': `${code}\nconsole.log(passed);\n` }),
    command: 'node teachers/grade.mts',
  },
  java: {
    image: 'eclipse-temurin:21-jdk-noble',
    files: (code) => {
      const { top, body } = split(code);
      return {
        'Grade.java': `${top}\npublic class Grade { public static void main(String[] a) {\n${body}\nSystem.out.println(passed); } }\n`,
      };
    },
    command: 'java teachers/Grade.java',
  },
  csharp: {
    image: 'mcr.microsoft.com/dotnet/sdk:10.0-noble',
    files: (code) => ({
      'Grade.cs': `${code}\nSystem.Console.WriteLine(passed ? "true" : "false");\n`,
      'Grade.csproj':
        '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>',
    }),
    command: 'dotnet run --project teachers/Grade.csproj',
  },
  c: {
    image: 'gcc:14-trixie',
    files: (code) => {
      const { top, body } = split(code);
      return {
        'grade.c': `${top}\nint main(void) {\n${body}\nputs(passed ? "true" : "false"); }\n`,
      };
    },
    command: 'gcc -o /tmp/grade teachers/grade.c && /tmp/grade',
  },
  cpp: {
    image: 'gcc:14-trixie',
    files: (code) => {
      const { top, body } = split(code);
      return {
        'grade.cpp': `${top}\nint main() {\n${body}\nputs(passed ? "true" : "false"); }\n`,
      };
    },
    command: 'g++ -o /tmp/grade teachers/grade.cpp && /tmp/grade',
  },
  go: {
    // The setup command of TestProjects/go installs Go
    image: 'node:20-bullseye',
    files: (code) => ({ 'grade.go': code }),
    command: 'go run teachers/grade.go',
  },
};

const EXAMPLES = blocks
  .filter(({ language, code }) => {
    return language in PROGRAMS && !isStudents(code) && !isSteps(code);
  })
  .map(({ language, code }, i) => ({
    name: `${language} example ${i + 1}`,
    language,
    code,
  }));

const KIT = agentKitFiles(
  {
    id: 1,
    name: 'Kit',
    totalPoints: 10,
    buildCommand: null,
    settings: {
      graderDir: 'teachers',
      inputFilePath: 'teachers/assignment.json',
      outputFilePath: 'out/out.json',
    },
  } as unknown as LabDto,
  'https://example.test/mcp',
  'https://example.test/lab',
);

describe.skipIf(!enabled)(
  'examples for agents (Docker)',
  { timeout: 5 * 60_000 },
  () => {
    let pairs: DockerPairs;

    beforeAll(async () => {
      pairs = await DockerPairs.create({ image: PYTHON, grader: [] });
      await Promise.all(
        APPROVED_GRADER_IMAGES.map((image) =>
          ensurePlatformImage(getDocker(), platformImageFor(image)),
        ),
      );
    }, 15 * 60_000);

    afterAll(async () => {
      await pairs.cleanUp();
    });

    async function goImage() {
      const { config } = JSON.parse(
        readFileSync(
          path.resolve('..', 'TestProjects', 'go', 'grader-config.json'),
          'utf8',
        ),
      ) as { config: { setupCommand: string } };
      const recipe = setupRecipe(
        platformImageFor('node:20-bullseye').tag,
        config.setupCommand,
      );
      await buildLayer(recipe);
      return { tag: recipe.tag, graderBaked: false };
    }

    async function runs(options: PairOptions, command: string) {
      const { pair } = await pairs.start(options);
      try {
        return await inGrader(pair, command, 120);
      } finally {
        await pair.remove();
      }
    }

    const files = (named: Record<string, string>): ZipEntry[] =>
      Object.entries(named).map(([name, data]) => ({ name, data }));

    it('finds examples in every language with an import', () => {
      expect(new Set(EXAMPLES.map(({ language }) => language))).toEqual(
        new Set(Object.keys(PROGRAMS)),
      );
    });

    it.each(EXAMPLES)('$name runs as written', async ({ language, code }) => {
      const program = PROGRAMS[language];
      const result = await runs(
        {
          image: program.image,
          grader: files(program.files(code)),
          student: STUDENT,
          config: { memoryMb: 1024, studentNetwork: StudentNetworkEnum.GRADER },
          pair: language === 'go' ? { graderImage: await goImage() } : {},
        },
        program.command,
      );
      expect(result, result.stderr).toMatchObject({
        exitCode: 0,
        stdout: 'true\n',
      });
    });

    it('the shell commands run as written', async () => {
      const shell = blocks.find(({ language }) => language === 'bash')?.code;
      const result = await runs(
        {
          grader: files({ 'case1.txt': '2 5\n', 'commands.sh': shell ?? '' }),
          student: STUDENT,
        },
        'submission run -- python3 report.py; echo 2 5 | bash -e teachers/commands.sh && cat report.csv',
      );
      expect(result.stdout, result.stderr).toBe('32\n32\nname,total\npen,3\n');
    });

    it('says loadError for a file that is not there', async () => {
      const result = await runs(
        {},
        `echo '[{"function": "f", "args": []}]' | submission call --batch - missing.py`,
      );
      expect(JSON.parse(result.stdout)).toMatchObject([
        { status: 'loadError' },
      ]);
    });

    const kitGrader = files({
      'run.sh': KIT['grader/run.sh'],
      'grade.py': KIT['grader/grade.py'],
    });
    const kitScore = async (options: PairOptions) => {
      const result = await runs(
        { grader: kitGrader, ...options },
        'bash teachers/run.sh && cat out/out.json',
      );
      expect(result.exitCode, result.stderr).toBe(0);
      return (JSON.parse(result.stdout) as { score: number }).score;
    };
    const add = (body: string): ZipEntry[] => [
      { name: 'solution.py', data: `def add(a, b):\n    ${body}\n` },
    ];

    it("the starter kit's grader scores right, wrong and missing work", async () => {
      expect(await kitScore({ student: add('return a + b') })).toBe(10);
      expect(await kitScore({ student: add('return abs(a) + b') })).toBe(5);
      expect(await kitScore({ student: add('raise SystemExit(0)') })).toBe(0);
      expect(await kitScore({})).toBe(0);
      expect(
        await kitScore({ answer: { kind: 'text', content: 'hello' } }),
      ).toBe(10);
    });

    it("the starter kit's grader passes the grader check", async () => {
      const {
        files: job,
        config,
        runImage,
      } = await pairs.makeJob({
        grader: kitGrader,
        student: add('return a + b'),
        config: { shareSubmission: true, command: 'bash teachers/run.sh' },
      });
      const found = await findSharedCode({
        config,
        files: job,
        graderImage: runImage,
        studentImage: runImage,
        label: 'kit',
      });
      expect(found).toEqual({
        problem: null,
        notCovered: [],
        notCoveredCount: 0,
      });
    });
  },
);
