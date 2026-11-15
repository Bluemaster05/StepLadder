import { promises as fs } from 'fs';
import * as path from 'path';
import * as os from 'os';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import {
  getGradingFilesDir,
  getSubmissionsDir,
} from '../common/functions/storagePaths';
import type { ResolvedGraderConfig } from '../grader-configs/graderConfigStore';
import { originalSubmissionFileName } from './submissionFiles';

export function getJobDir(submissionId: number) {
  return path.join(os.tmpdir(), `submission-${submissionId}`);
}

/** Where the grader works inside the container: a size-capped in-memory folder. */
export const CONTAINER_WORKSPACE = '/workspace';
/** The job folder below, mounted read-only. */
export const CONTAINER_JOB_INPUT = '/grading-input';
/** The zips, each mounted read-only and unpacked inside the container. */
export const CONTAINER_GRADER_ZIP = '/grading-files/grader.zip';
export const CONTAINER_STUDENT_ZIP = '/grading-files/student.zip';
/** A File step's upload, mounted read-only and copied into the student folder as is. */
export const CONTAINER_STUDENT_FILE = '/grading-files/student-file';

const INPUT_FILE_NAME = 'input.json';
const TEXT_ANSWER_FILE_NAME = 'answer.txt';

/**
 * A config path as the grader sees it inside the container. Config paths are validated
 * when saved; this check keeps a bad value from escaping the workspace anyway.
 */
export function containerWorkspacePath(relative: string): string {
  const resolved = path.posix.join(CONTAINER_WORKSPACE, relative);
  if (
    resolved !== CONTAINER_WORKSPACE &&
    !resolved.startsWith(`${CONTAINER_WORKSPACE}/`)
  ) {
    throw new Error(`Config path "${relative}" is outside the workspace`);
  }
  return resolved;
}

export interface WorkspaceJob {
  submissionId: number;
  type: SubmissionTypeEnum;
  content: string;
  graderFileName: string;
  totalPoints: number;
  config: ResolvedGraderConfig;
}

/** What the grading container is given: host paths, all mounted read-only. */
export interface JobFiles {
  /** Small files written here: the grader's input and any text answer. */
  jobDir: string;
  graderZip: string;
  studentZip: string | null;
  /** A File step's upload and the name it gets in the student folder. */
  studentFile: { hostPath: string; name: string } | null;
  hasTextAnswer: boolean;
}

/** Arguments for PREPARE_SCRIPT, which lays the workspace out inside the container. */
export function prepareScriptArgs(
  files: JobFiles,
  config: ResolvedGraderConfig,
  maxUnzippedBytes: number,
  maxEntries: number,
  // Who the workspace is handed to once it's laid out: the user the grader runs as
  owner: { uid: number; gid: number } | null,
  // Copy the grader from this folder in the image instead of unpacking its zip
  graderFrom: string | null = null,
) {
  return {
    workspace: CONTAINER_WORKSPACE,
    maxUnzippedBytes,
    maxEntries,
    owner,
    graderZip: graderFrom ? null : CONTAINER_GRADER_ZIP,
    graderFrom,
    studentZip: files.studentZip ? CONTAINER_STUDENT_ZIP : null,
    studentFile: files.studentFile
      ? {
          from: CONTAINER_STUDENT_FILE,
          to: path.posix.join(config.studentDir, files.studentFile.name),
        }
      : null,
    graderDir: config.graderDir,
    studentDir: config.studentDir,
    unwrapSingleFolder: config.unwrapSingleFolder,
    textAnswer: files.hasTextAnswer
      ? {
          from: path.posix.join(CONTAINER_JOB_INPUT, TEXT_ANSWER_FILE_NAME),
          to: path.posix.join(config.studentDir, config.textAnswerFileName),
        }
      : null,
    inputFrom: path.posix.join(CONTAINER_JOB_INPUT, INPUT_FILE_NAME),
    inputFilePath: config.inputFilePath,
    resultFiles: [config.outputFilePath, config.reportFilePath].filter(
      (file): file is string => !!file,
    ),
  };
}

/**
 * Writes the grader's input JSON (and a text answer) to the job folder and finds the zips.
 * Nothing is unzipped here: that happens inside the container, where a zip bomb can only
 * use up the container's own capped space.
 */
export async function prepareWorkspace(job: WorkspaceJob): Promise<JobFiles> {
  const { config } = job;
  const jobDir = getJobDir(job.submissionId);
  await fs.rm(jobDir, { recursive: true, force: true });
  await fs.mkdir(jobDir, { recursive: true });

  // basename: stored file names are server-generated, never paths
  const graderZip = path.join(
    getGradingFilesDir(),
    path.basename(job.graderFileName),
  );
  await fs.access(graderZip);

  let studentZip: string | null = null;
  if (job.type === SubmissionTypeEnum.FileUpload) {
    studentZip = path.join(getSubmissionsDir(), path.basename(job.content));
    await fs.access(studentZip);
  }

  let studentFile: JobFiles['studentFile'] = null;
  if (job.type === SubmissionTypeEnum.File) {
    const hostPath = path.join(getSubmissionsDir(), path.basename(job.content));
    await fs.access(hostPath);
    studentFile = { hostPath, name: originalSubmissionFileName(job.content) };
  }

  const hasTextAnswer =
    job.type === SubmissionTypeEnum.PlainText ||
    job.type === SubmissionTypeEnum.RichText;
  if (hasTextAnswer) {
    await fs.writeFile(path.join(jobDir, TEXT_ANSWER_FILE_NAME), job.content);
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
      studentFile: studentFile
        ? containerWorkspacePath(
            path.posix.join(config.studentDir, studentFile.name),
          )
        : null,
      textAnswer: hasTextAnswer
        ? containerWorkspacePath(
            path.posix.join(config.studentDir, config.textAnswerFileName),
          )
        : null,
    },
  };
  await fs.writeFile(
    path.join(jobDir, INPUT_FILE_NAME),
    JSON.stringify(input, null, 2),
  );

  return { jobDir, graderZip, studentZip, studentFile, hasTextAnswer };
}
