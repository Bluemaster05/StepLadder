/** Text, numbers, true and false, null, and lists and plain objects of them. */
export type Json =
  | string
  | number
  | boolean
  | null
  | Json[]
  | { [key: string]: Json };

/**
 * What `call` gives when the function returned nothing that can be compared. It equals no
 * expected value, but it isn't false either: compare results with `===`.
 */
export declare class Failed {
  /**
   * Why: threw, timedOut, notFound, badArguments, compileError, loadError, unsupportedValue,
   * exited, signaled, notStarted or lost.
   */
  readonly status: string;
  /** The type of the error the student's code threw, such as "RangeError". */
  readonly error: string | null;
  /** More about it. The student's code can choose the words. */
  readonly message: string | null;
  toString(): string;
}

export interface Limits {
  /** In seconds; null for no limit. */
  timeout?: number | null;
  /** Bytes kept of each of stdout and stderr (1 MB if not given). */
  maxOutput?: number;
}

export interface CommandOptions extends Limits {
  /** A folder, relative to the submission. */
  cwd?: string;
  /** Extra environment variables. */
  env?: Record<string, string>;
}

export interface RunOptions extends CommandOptions {
  /** For its standard input. */
  input?: string | Uint8Array;
}

export interface Result {
  /** What it printed, up to the limit. */
  stdout: string;
  stderr: string;
  /** exited, signaled, timedOut, notStarted, lost, or stopped by the grader. */
  status: string;
  /** Null unless it exited by itself. */
  exitCode: number | null;
  /** Such as "SIGSEGV". */
  signal: string | null;
  timedOut: boolean;
  /** In seconds. */
  duration: number | null;
  stdoutTruncated: boolean;
  stderrTruncated: boolean;
}

/**
 * A command started with `start`. Its output is read in the background, so it never waits
 * for the grader.
 */
export interface Running {
  readonly running: boolean;
  /** The lines it prints, until it ends: `for await (const line of server.stdout)`. */
  readonly stdout: AsyncIterable<string>;
  /** The next line, or null if none came within `timeout` seconds (10) or it ended. */
  readLine(timeout?: number | null): Promise<string | null>;
  /** Wait until it ends. */
  wait(): Promise<Result>;
  /** Stop it, if it is still running. */
  stop(): Promise<Result>;
}

/** Works with the student's code, which runs in a container of its own. */
export declare const submission: {
  /**
   * Run a command as the student and wait for it (at most 10 seconds unless `timeout` says
   * otherwise). Text goes to the shell; a list is a program and its arguments.
   */
  run(command: string | string[], options?: RunOptions): Result;
  /** Start a command, such as a server, without waiting for it. */
  start(command: string | string[], options?: CommandOptions): Running;
  /**
   * Call a function in the student's code: `submission.call('solution.ts', 'power', 2, 5) === 32`.
   * Gives what it returned, or a Failed.
   */
  call(file: string, name: string, ...args: Json[]): Json | Failed;
  /**
   * Make many calls in one program, which is faster than one at a time. The time limit is for
   * all of them, and a call that crashes or runs out of time fails the ones after it too.
   */
  callMany(
    file: string,
    calls: [name: string, args?: Json[]][],
    options?: Limits,
  ): (Json | Failed)[];
  /** The type of the error a call ended with, or null if the student's code threw none. */
  thrown(result: Json | Failed): string | null;
  /** Copy a file of the grader's to a path in the submission. */
  put(file: string, path: string): void;
  /**
   * Copy a file the student's code made to the grader. Throws if there is none, it is larger
   * than `maxSize` bytes (10 MB) or it was uploaded by the student.
   */
  get(path: string, file: string, options?: { maxSize?: number }): void;
};
