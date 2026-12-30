import { promises as fs } from 'fs';
import * as path from 'path';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import {
  getGradingFilesDir,
  getJobTempDir,
  getSubmissionsDir,
} from '../common/functions/storagePaths';
import type { ResolvedGraderConfig } from '../grader-configs/graderConfigStore';
import { originalSubmissionFileName } from './submissionFiles';

export function getJobDir(submissionId: number, runId?: number) {
  return path.join(
    getJobTempDir(),
    runId !== undefined
      ? `submission-${submissionId}-run-${runId}`
      : `submission-${submissionId}`,
  );
}

/** Where the grader works inside the container: a size-capped in-memory folder. */
export const CONTAINER_WORKSPACE = '/workspace';
/**
 * A folder only root can open. The job folder's read-only mount sits inside it, so the
 * workspace's copy of the input file is the only one the grader user can reach, and a grader
 * that deletes it after reading leaves none for the student's program to find.
 */
export const CONTAINER_JOB_INPUT_PARENT = '/grading-input';
/** The job folder below, mounted read-only. */
export const CONTAINER_JOB_INPUT = `${CONTAINER_JOB_INPUT_PARENT}/job`;
/** The zips, each mounted read-only and unpacked inside the container. */
export const CONTAINER_GRADER_ZIP = '/grading-files/grader.zip';
export const CONTAINER_STUDENT_ZIP = '/grading-files/student.zip';
/** A File step's upload, mounted read-only and copied into the student folder as is. */
export const CONTAINER_STUDENT_FILE = '/grading-files/student-file';
/** A text answer, in a student container, which isn't given the rest of the job folder. */
export const CONTAINER_STUDENT_TEXT = '/grading-files/answer.txt';

const INPUT_FILE_NAME = 'input.json';
export const TEXT_ANSWER_FILE_NAME = 'answer.txt';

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
  runId?: number;
  type: SubmissionTypeEnum;
  content: string;
  graderFileName: string;
  totalPoints: number;
  config: ResolvedGraderConfig;
  /** See JobFilesInput. */
  isolated?: boolean;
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
    studentReadOnly: false,
    preparedMark: null as string | null,
  };
}

/**
 * Arguments for PREPARE_SCRIPT in a student container (see gradingPair.ts): the submission
 * alone, with nothing of the grader's, its input file or its results.
 */
export function studentPrepareScriptArgs(
  ...args: [
    files: JobFiles,
    config: ResolvedGraderConfig,
    maxUnzippedBytes: number,
    maxEntries: number,
    owner: { uid: number; gid: number } | null,
  ]
) {
  const all = prepareScriptArgs(...args);
  return {
    ...all,
    graderZip: null,
    graderFrom: null,
    graderDir: null,
    inputFrom: null,
    inputFilePath: null,
    resultFiles: [],
    textAnswer: all.textAnswer && {
      ...all.textAnswer,
      from: CONTAINER_STUDENT_TEXT,
    },
  };
}

/** A student answer, as host paths or text. */
export type StudentAnswer =
  | { kind: 'zip'; hostPath: string }
  | { kind: 'file'; hostPath: string; name: string }
  | { kind: 'text'; content: string }
  | { kind: 'none' };

export interface JobFilesInput {
  /** A folder of this run's own; emptied first. */
  jobDir: string;
  /** The grader zip on this machine. */
  graderZip: string;
  answer: StudentAnswer;
  totalPoints: number;
  config: ResolvedGraderConfig;
  /**
   * The run uses a GradingPair, so unless the config shares the submission, the grader isn't
   * given the student's files and its input mustn't point to one. A text answer is only data,
   * so it still is.
   */
  isolated?: boolean;
}

/**
 * Writes the grader's input JSON (and a text answer) to the job folder and finds the zips.
 * Nothing is unzipped here: that happens inside the container, where a zip bomb can only
 * use up the container's own capped space.
 */
export async function prepareWorkspace(job: WorkspaceJob): Promise<JobFiles> {
  // basename: stored file names are server-generated, never paths
  const graderZip = path.join(
    getGradingFilesDir(),
    path.basename(job.graderFileName),
  );
  let answer: StudentAnswer;
  if (job.type === SubmissionTypeEnum.FileUpload) {
    answer = {
      kind: 'zip',
      hostPath: path.join(getSubmissionsDir(), path.basename(job.content)),
    };
  } else if (job.type === SubmissionTypeEnum.File) {
    answer = {
      kind: 'file',
      hostPath: path.join(getSubmissionsDir(), path.basename(job.content)),
      name: originalSubmissionFileName(job.content),
    };
  } else if (
    job.type === SubmissionTypeEnum.PlainText ||
    job.type === SubmissionTypeEnum.RichText
  ) {
    answer = { kind: 'text', content: job.content };
  } else {
    answer = { kind: 'none' };
  }
  return prepareJobFiles({
    jobDir: getJobDir(job.submissionId, job.runId),
    graderZip,
    answer,
    totalPoints: job.totalPoints,
    config: job.config,
    isolated: job.isolated,
  });
}

/** prepareWorkspace for an answer given as host paths, e.g. a playground sample. */
export async function prepareJobFiles(job: JobFilesInput): Promise<JobFiles> {
  const { config, jobDir, answer } = job;
  await fs.rm(jobDir, { recursive: true, force: true });
  await fs.mkdir(jobDir, { recursive: true });

  const graderZip = job.graderZip;
  await fs.access(graderZip);

  let studentZip: string | null = null;
  let studentFile: JobFiles['studentFile'] = null;
  let hasTextAnswer = false;
  if (answer.kind === 'zip') {
    studentZip = answer.hostPath;
    await fs.access(studentZip);
  } else if (answer.kind === 'file') {
    await fs.access(answer.hostPath);
    studentFile = { hostPath: answer.hostPath, name: answer.name };
  } else if (answer.kind === 'text') {
    hasTextAnswer = true;
    await fs.writeFile(
      path.join(jobDir, TEXT_ANSWER_FILE_NAME),
      answer.content,
    );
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
      studentFile:
        studentFile && (!job.isolated || config.shareSubmission)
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
