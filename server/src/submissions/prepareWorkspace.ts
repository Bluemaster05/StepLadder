import { promises as fs, createReadStream } from 'fs';
import * as path from 'path';
import * as unzipper from 'unzipper';
import * as os from 'os';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import {
  getGradingFilesDir,
  getSubmissionsDir,
} from '../common/functions/storagePaths';
import type { ResolvedGraderConfig } from '../grader-configs/graderConfigStore';

export function getJobDir(submissionId: number) {
  return path.join(os.tmpdir(), `submission-${submissionId}`);
}

/**
 * Unzip `zipPath` into `destDir`. Rejects (instead of crashing the process) if the zip is
 * missing or unreadable: `.pipe()` doesn't forward read-stream errors, and an unhandled
 * stream 'error' event kills Node, so the read stream gets its own listener.
 * Not stream.pipeline(): unzipper's Extract emits 'close' before 'finish', which pipeline()
 * reports as a premature close for many valid zips.
 */
async function extractZip(zipPath: string, destDir: string) {
  const read = createReadStream(zipPath);
  // unzipper's Extract skips entries whose path would land outside destDir (zip slip)
  const extract = unzipper.Extract({ path: destDir });
  const readFailed = new Promise<never>((_, reject) => {
    read.once('error', reject);
  });
  read.pipe(extract);
  // extract.promise() resolves once every file is written, and rejects on a corrupt zip
  await Promise.race([extract.promise(), readFailed]);
}

/** Where the job folder is mounted inside the grading container. */
export const CONTAINER_WORKSPACE = '/workspace';

/**
 * A config path (relative to the workspace) as a path on the host. Config paths are
 * validated when saved; this check keeps a bad value from escaping the job folder anyway.
 */
export function hostWorkspacePath(jobDir: string, relative: string): string {
  const resolved = path.resolve(jobDir, relative);
  const root = path.resolve(jobDir);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    throw new Error(`Config path "${relative}" is outside the workspace`);
  }
  return resolved;
}

/** A config path as the grader sees it inside the container. */
export function containerWorkspacePath(relative: string): string {
  return path.posix.join(CONTAINER_WORKSPACE, relative);
}

// A zip whose only entry is one folder is unpacked from inside that folder
async function unwrapSingleFolder(dir: string): Promise<void> {
  const items = await fs.readdir(dir);
  if (items.length !== 1) return;
  const nested = path.join(dir, items[0]);
  if (!(await fs.stat(nested)).isDirectory()) return;
  // Move the folder aside first, so a child with the folder's own name (app/app/...)
  // has somewhere to go
  const staging = path.join(dir, `.unwrap-${process.pid}-${Date.now()}`);
  await fs.rename(nested, staging);
  for (const item of await fs.readdir(staging)) {
    await fs.rename(path.join(staging, item), path.join(dir, item));
  }
  await fs.rmdir(staging);
  await unwrapSingleFolder(dir);
}

export interface WorkspaceJob {
  submissionId: number;
  type: SubmissionTypeEnum;
  content: string;
  graderFileName: string;
  totalPoints: number;
  config: ResolvedGraderConfig;
}

/**
 * Lay out the job folder the way the step's grader config describes: the grader's files,
 * the student's work, and the input JSON the grader reads. Any output or report file left
 * behind by the zips is removed, so only the grader can produce results.
 */
export async function prepareWorkspace(job: WorkspaceJob): Promise<string> {
  const { config } = job;
  const jobDir = getJobDir(job.submissionId);
  const at = (relative: string) => hostWorkspacePath(jobDir, relative);

  const studentDir = at(config.studentDir);
  const graderDir = at(config.graderDir);
  await fs.mkdir(studentDir, { recursive: true });
  await fs.mkdir(graderDir, { recursive: true });

  await extractZip(
    path.join(getGradingFilesDir(), path.basename(job.graderFileName)),
    graderDir,
  );
  if (config.unwrapSingleFolder) {
    await unwrapSingleFolder(graderDir);
  }

  const isText =
    job.type === SubmissionTypeEnum.PlainText ||
    job.type === SubmissionTypeEnum.RichText;
  if (isText) {
    await fs.writeFile(
      path.join(studentDir, config.textAnswerFileName),
      job.content,
    );
  }
  if (job.type === SubmissionTypeEnum.FileUpload) {
    // basename: stored file names are server-generated, never paths
    await extractZip(
      path.join(getSubmissionsDir(), path.basename(job.content)),
      studentDir,
    );
    if (config.unwrapSingleFolder) {
      await unwrapSingleFolder(studentDir);
    }
  }

  const input = {
    points: job.totalPoints,
    // Relative to the input file's folder, as before configs existed ("../student")
    studentWorkPath: path.posix.relative(
      path.posix.dirname(config.inputFilePath),
      config.studentDir,
    ),
    workspace: CONTAINER_WORKSPACE,
    paths: {
      student: containerWorkspacePath(config.studentDir),
      grader: containerWorkspacePath(config.graderDir),
      input: containerWorkspacePath(config.inputFilePath),
      output: containerWorkspacePath(config.outputFilePath),
      report: config.reportFilePath
        ? containerWorkspacePath(config.reportFilePath)
        : null,
      textAnswer: isText
        ? containerWorkspacePath(
            path.posix.join(config.studentDir, config.textAnswerFileName),
          )
        : null,
    },
  };
  const inputPath = at(config.inputFilePath);
  await fs.mkdir(path.dirname(inputPath), { recursive: true });
  await fs.writeFile(inputPath, JSON.stringify(input, null, 2));

  for (const resultFile of [config.outputFilePath, config.reportFilePath]) {
    if (!resultFile) continue;
    const resultPath = at(resultFile);
    await fs.rm(resultPath, { force: true, recursive: true });
    await fs.mkdir(path.dirname(resultPath), { recursive: true });
  }

  return jobDir;
}
