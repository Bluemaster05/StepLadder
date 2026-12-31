import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { promisify } from 'util';
import { execFile } from 'child_process';
import type { ApprovedGraderImage } from '../grader-configs/graderImageCatalog';
import type { ResolvedGraderConfig } from '../grader-configs/graderConfigStore';
import {
  BUILD_EXTRACT_NAME,
  BUILD_IMPORTS_NAME,
  BUILD_ZIP_NAME,
  type LayerRecipe,
} from '../grader-images/graderImageRecipes';
import { platformImageFor } from '../submissions/graderImages';
import { writeImports } from '../submissions/graderTools';
import { GRADER_EXTRACT_SCRIPT } from '../submissions/prepareScript';
import { GradingPair, type GradingPairInput } from '../submissions/gradingPair';
import {
  prepareJobFiles,
  type StudentAnswer,
} from '../submissions/prepareWorkspace';
import { buildZip, makeConfig, type ZipEntry } from './zipFixtures';

export interface PairOptions {
  image?: ApprovedGraderImage;
  grader?: ZipEntry[];
  student?: ZipEntry[];
  answer?: StudentAnswer;
  config?: Partial<ResolvedGraderConfig>;
  pair?: Partial<GradingPairInput>;
}

/** Starts grading pairs in real containers, for the Docker tests. */
export class DockerPairs {
  private made = 0;

  private constructor(
    /** A folder for the tests' own files too, removed by cleanUp. */
    readonly root: string,
    private readonly defaults: {
      image: ApprovedGraderImage;
      grader: ZipEntry[];
    },
  ) {}

  static async create(defaults: {
    image: ApprovedGraderImage;
    grader: ZipEntry[];
  }): Promise<DockerPairs> {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'grading-pair-'));
    return new DockerPairs(root, defaults);
  }

  async cleanUp() {
    await fs.rm(this.root, { recursive: true, force: true });
  }

  /** The host side of a run: its zips and job folder. */
  async makeJob(options: PairOptions, isolated = true) {
    const dir = path.join(this.root, String(++this.made));
    await fs.mkdir(dir);
    const graderZip = path.join(dir, 'grader.zip');
    const studentZip = path.join(dir, 'student.zip');
    await fs.writeFile(
      graderZip,
      buildZip(options.grader ?? this.defaults.grader),
    );
    await fs.writeFile(
      studentZip,
      buildZip(options.student ?? [{ name: 'hello.txt', data: 'hello' }]),
    );
    const image = options.image ?? this.defaults.image;
    const config = makeConfig({
      image,
      memoryMb: 256,
      timeoutSeconds: 60,
      ...options.config,
    });
    const files = await prepareJobFiles({
      jobDir: path.join(dir, 'job'),
      graderZip,
      answer: options.answer ?? { kind: 'zip', hostPath: studentZip },
      totalPoints: 10,
      config,
      isolated,
    });
    const runImage = { tag: platformImageFor(image).tag, graderBaked: false };
    return { files, config, runImage };
  }

  async start(options: PairOptions = {}) {
    const { files, config, runImage } = await this.makeJob(options);
    const pair = await GradingPair.start({
      files,
      config,
      graderImage: runImage,
      studentImage: runImage,
      ...options.pair,
    });
    try {
      await pair.prepare();
    } catch (err) {
      await pair.remove();
      throw err;
    }
    return { pair, config };
  }
}

/** Build a setup or grader image as GraderImageBuilder does, without its database rows. */
export async function buildLayer(recipe: LayerRecipe, graderZip?: Buffer) {
  const context = await fs.mkdtemp(path.join(os.tmpdir(), 'grader-layer-'));
  try {
    await fs.writeFile(path.join(context, 'Dockerfile'), recipe.dockerfile);
    if (graderZip) {
      await fs.writeFile(path.join(context, BUILD_ZIP_NAME), graderZip);
      await fs.writeFile(
        path.join(context, BUILD_EXTRACT_NAME),
        GRADER_EXTRACT_SCRIPT,
      );
      await writeImports(path.join(context, BUILD_IMPORTS_NAME));
    }
    await promisify(execFile)('docker', [
      'build',
      '--quiet',
      '--tag',
      recipe.tag,
      context,
    ]);
  } finally {
    await fs.rm(context, { recursive: true, force: true });
  }
}

/** Run a shell command as the grader would, in its container's workspace. */
export const inGrader = (pair: GradingPair, command: string, seconds = 40) =>
  pair.grader.runCommand(command, seconds, '/workspace', 256 * 1024);
