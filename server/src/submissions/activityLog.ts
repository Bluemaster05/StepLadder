import { createReadStream } from 'fs';
import * as readline from 'readline';
import { Readable } from 'stream';
import { createGunzip } from 'zlib';

/** What happened to a run's activity log. */
export enum ActivityStatusEnum {
  /** The config doesn't record activity (or the grader never started). */
  NOT_REQUESTED = 'NOT_REQUESTED',
  RECORDED = 'RECORDED',
  /** The log hit its size limit; it covers the start of the run only. */
  TRUNCATED = 'TRUNCATED',
  /** The container was killed before the log could be read out of it. */
  LOST = 'LOST',
  /** Something went wrong recording or saving the log. */
  FAILED = 'FAILED',
}

// Kept to calls that say what a run did rather than how: reads and writes are left out,
// since they're most of a program's syscalls and tracing them is very slow
const PROCESS_CALLS = ['%process'];
const NETWORK_CALLS = ['%network'];
const FILE_CHANGE_CALLS = [
  'unlink',
  'unlinkat',
  'rename',
  'renameat',
  'renameat2',
  'mkdir',
  'mkdirat',
  'rmdir',
  'link',
  'linkat',
  'symlink',
  'symlinkat',
  'truncate',
];
const PERMISSION_CALLS = [
  'chmod',
  'fchmod',
  'fchmodat',
  'chown',
  'fchown',
  'lchown',
  'fchownat',
];
export const SECURITY_CALLS = [
  'ptrace',
  'mount',
  'umount2',
  'setns',
  'unshare',
  'bpf',
  'init_module',
  'finit_module',
  'kexec_load',
];
const FILE_OPEN_CALLS = ['open', 'openat', 'openat2', 'creat'];

/**
 * Traced runs start the command through this (see dropToGraderUser); its own exec, the
 * log's first program, is the platform's and is left out of the summary.
 */
export const GRADER_LAUNCHER = '/usr/bin/setpriv';

/** The strace -e trace= value for a run. */
export function traceSet(recordFileOpens: boolean): string {
  return [
    ...PROCESS_CALLS,
    ...NETWORK_CALLS,
    ...FILE_CHANGE_CALLS,
    ...PERMISSION_CALLS,
    ...SECURITY_CALLS,
    ...(recordFileOpens ? FILE_OPEN_CALLS : []),
  ].join(',');
}

// --- Workspace snapshot -----------------------------------------------------------------

/** Most entries a snapshot lists; a workspace with more is diffed on the first ones only. */
export const MAX_SNAPSHOT_ENTRIES = 20_000;

/**
 * Lists the workspace as JSON on stdout: { truncated, entries: [[path, type, size, ctime]] }.
 * ctime changes on every write, rename or permission change, and an unprivileged process
 * can't set it back, so comparing two snapshots shows every file the grader changed.
 */
export const SNAPSHOT_SCRIPT = String.raw`
import json, os, stat, sys
root, limit = sys.argv[1], int(sys.argv[2])
entries, truncated = [], False
for directory, subdirs, files in os.walk(root):
    for name in subdirs + files:
        if len(entries) >= limit:
            truncated = True
            break
        full = os.path.join(directory, name)
        try:
            info = os.lstat(full)
        except OSError:
            continue
        kind = "dir" if stat.S_ISDIR(info.st_mode) else "link" if stat.S_ISLNK(info.st_mode) else "file"
        entries.append([os.path.relpath(full, root), kind, info.st_size, info.st_ctime_ns])
    if truncated:
        break
json.dump({"truncated": truncated, "entries": entries}, sys.stdout)
`;

export type SnapshotEntry = [
  path: string,
  type: 'file' | 'dir' | 'link',
  size: number,
  ctimeNs: number,
];

export interface WorkspaceSnapshot {
  truncated: boolean;
  entries: SnapshotEntry[];
}

export interface WorkspaceChange {
  path: string;
  type: 'file' | 'dir' | 'link';
  change: 'created' | 'modified' | 'deleted';
}

/** Parse SNAPSHOT_SCRIPT's output, or null if it isn't what the script writes. */
export function parseSnapshot(raw: string): WorkspaceSnapshot | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'entries' in parsed &&
      Array.isArray(parsed.entries) &&
      'truncated' in parsed
    ) {
      return {
        truncated: parsed.truncated === true,
        entries: parsed.entries.filter(
          (entry): entry is SnapshotEntry =>
            Array.isArray(entry) &&
            entry.length === 4 &&
            typeof entry[0] === 'string',
        ),
      };
    }
  } catch {
    // Not JSON: treated like no snapshot
  }
  return null;
}

/** Everything created, changed or deleted between two snapshots, sorted by path. */
export function diffSnapshots(
  before: WorkspaceSnapshot,
  after: WorkspaceSnapshot,
): WorkspaceChange[] {
  const earlier = new Map(before.entries.map((entry) => [entry[0], entry]));
  const changes: WorkspaceChange[] = [];
  for (const [path, type, size, ctime] of after.entries) {
    const previous = earlier.get(path);
    earlier.delete(path);
    if (!previous) {
      changes.push({ path, type, change: 'created' });
    } else if (previous[1] !== type) {
      // Replaced by something of another kind, e.g. a file swapped for a folder
      changes.push({ path, type, change: 'modified' });
    } else if (previous[2] !== size || previous[3] !== ctime) {
      // A folder's ctime changes whenever something inside it does; the entries say what
      if (type !== 'dir') {
        changes.push({ path, type, change: 'modified' });
      }
    }
  }
  // Left over: in the first listing but not the second. If the second was cut short, a
  // missing entry may just be past its limit, so nothing is called deleted
  if (!after.truncated) {
    for (const [path, type] of earlier.values()) {
      changes.push({ path, type, change: 'deleted' });
    }
  }
  return changes.sort((a, b) => a.path.localeCompare(b.path));
}

// --- Log summary ------------------------------------------------------------------------

/** Each list in the summary keeps at most this many distinct entries. */
export const MAX_SUMMARY_ITEMS = 200;

export interface CountedEntry {
  /** What happened, e.g. a program path or "connect 10.0.0.1:80". */
  detail: string;
  /** The call's result, e.g. "0" or "-1 ENOENT". */
  result: string;
  count: number;
}

export interface ActivitySummary {
  /** Syscalls in the log (after filtering), counting each call once. */
  totalEvents: number;
  /** Processes and threads started (clone/fork/vfork). */
  processesStarted: number;
  /** Programs run (execve). */
  programs: CountedEntry[];
  /** Network calls: socket, connect, bind, listen, accept, send/recv. */
  network: CountedEntry[];
  /** Deletes, renames, new folders, links, truncation. */
  fileOperations: CountedEntry[];
  /** chmod/chown and friends. */
  permissionChanges: CountedEntry[];
  /** Calls listed in SECURITY_CALLS. */
  securityCalls: CountedEntry[];
  /** Files opened; only when the config records file opens. */
  fileOpens: CountedEntry[];
  /** Workspace files created, changed or deleted during the run. */
  workspaceChanges: WorkspaceChange[];
  /** Workspace changes inside the grader's own folder. */
  graderFilesChanged: string[];
  /**
   * True when a list hit MAX_SUMMARY_ITEMS or a snapshot hit its limit. The raw log may
   * have more syscall detail; workspace changes come from the snapshots, not the log.
   */
  incomplete: boolean;
}

type Category =
  | 'programs'
  | 'network'
  | 'fileOperations'
  | 'permissionChanges'
  | 'securityCalls'
  | 'fileOpens';

const CATEGORY_OF = new Map<string, Category>();
for (const [category, calls] of [
  [
    'network',
    [
      'socket',
      'connect',
      'bind',
      'listen',
      'accept',
      'accept4',
      'sendto',
      'sendmsg',
      'recvfrom',
      'recvmsg',
      'socketpair',
      'shutdown',
      'getsockopt',
      'setsockopt',
      'getsockname',
      'getpeername',
    ],
  ],
  ['fileOperations', FILE_CHANGE_CALLS],
  ['permissionChanges', PERMISSION_CALLS],
  ['securityCalls', SECURITY_CALLS],
  ['fileOpens', FILE_OPEN_CALLS],
] as const) {
  for (const call of calls) CATEGORY_OF.set(call, category);
}
const PROCESS_START_CALLS = new Set(['clone', 'clone3', 'fork', 'vfork']);

// "1234  12:00:00.123456 name(args) = result <0.000010>", or the resumed half of a call
const CALL_LINE = /^(\d+)\s+\S+\s+(?:<\.\.\. (\w+) resumed>(.*)|(\w+)\((.*))$/;
const UNFINISHED = /<unfinished \.\.\.>$/;
// The result at the end of the line: "= 0 <0.1>" or "= -1 ENOENT (No such file...) <0.1>".
// Anchored, since a quoted argument can itself contain ") = 3" (or a student's ") = 0")
const RESULT =
  /\)\s+=\s+(-?\w+)(?:\s+(E[A-Z0-9]+))?(?:\s+\([^)]*\))?(?:\s+<[\d.]+>)?$/;
const QUOTED = /"((?:[^"\\]|\\.)*)"/g;

function resultOf(rest: string): string {
  const match = RESULT.exec(rest);
  if (!match) return '?';
  return match[2] ? `${match[1]} ${match[2]}` : match[1];
}

function quoted(args: string): string[] {
  return [...args.matchAll(QUOTED)].map((m) => m[1]);
}

/** A readable description of a network call's target, from its arguments. */
function networkDetail(call: string, args: string): string {
  const inet = /sin_port=htons\((\d+)\).*?inet_addr\("([^"]+)"\)/.exec(args);
  if (inet) return `${call} ${inet[2]}:${inet[1]}`;
  const inet6 =
    /sin6_port=htons\((\d+)\).*?inet_pton\(AF_INET6, "([^"]+)"/.exec(args);
  if (inet6) return `${call} [${inet6[2]}]:${inet6[1]}`;
  const unix = /sun_path=@?"([^"]*)"/.exec(args);
  if (unix) return `${call} unix:${unix[1]}`;
  const family = /\b(AF_[A-Z0-9]+|PF_[A-Z0-9]+)/.exec(args);
  return family ? `${call} ${family[1]}` : call;
}

function detailOf(call: string, category: Category, args: string): string {
  if (category === 'network') return networkDetail(call, args);
  const paths = quoted(args);
  if (category === 'programs') return paths[0] ?? '?';
  if (paths.length === 0) return call;
  return `${call} ${paths.join(' -> ')}`;
}

class Counter {
  private readonly entries = new Map<string, CountedEntry>();
  full = false;

  add(detail: string, result: string) {
    const key = `${detail}\u0000${result}`;
    const existing = this.entries.get(key);
    if (existing) {
      existing.count++;
    } else if (this.entries.size < MAX_SUMMARY_ITEMS) {
      this.entries.set(key, { detail, result, count: 1 });
    } else {
      this.full = true;
    }
  }

  list(): CountedEntry[] {
    return [...this.entries.values()];
  }
}

/** Builds an ActivitySummary from strace -f output, one line at a time. */
export class ActivityLogParser {
  private totalEvents = 0;
  private processesStarted = 0;
  private readonly counters: Record<Category, Counter> = {
    programs: new Counter(),
    network: new Counter(),
    fileOperations: new Counter(),
    permissionChanges: new Counter(),
    securityCalls: new Counter(),
    fileOpens: new Counter(),
  };
  // Calls split across lines by another process's output: pid -> call name and first half
  private readonly pending = new Map<string, { call: string; args: string }>();
  private sawProgram = false;

  addLine(line: string): void {
    const match = CALL_LINE.exec(line);
    if (!match) return; // signals, exits, strace's own messages
    const [, pid, resumedCall, resumedRest, call, rest] = match;

    if (resumedCall) {
      const started = this.pending.get(pid);
      this.pending.delete(pid);
      this.record(resumedCall, `${started?.args ?? ''}${resumedRest}`);
      return;
    }
    if (UNFINISHED.test(rest)) {
      this.pending.set(pid, { call, args: rest.replace(UNFINISHED, '') });
      return;
    }
    this.record(call, rest);
  }

  private record(call: string, rest: string) {
    this.totalEvents++;
    if (PROCESS_START_CALLS.has(call)) {
      // A failed attempt (e.g. -1 EAGAIN at the process limit) started nothing
      if (!resultOf(rest).startsWith('-')) {
        this.processesStarted++;
      }
      return;
    }
    const category: Category | undefined =
      call === 'execve' || call === 'execveat'
        ? 'programs'
        : CATEGORY_OF.get(call);
    if (!category) return;
    const result = resultOf(rest);
    // Failed execs are mostly a shell trying each folder on PATH; only launches count
    if (category === 'programs' && result !== '0') return;
    const detail = detailOf(call, category, rest);
    if (category === 'programs' && !this.sawProgram) {
      this.sawProgram = true;
      if (detail === GRADER_LAUNCHER) return;
    }
    this.counters[category].add(detail, result);
  }

  summary(
    workspaceChanges: WorkspaceChange[],
    graderDir: string,
    snapshotsIncomplete: boolean,
  ): ActivitySummary {
    const graderPrefix = graderDir === '.' ? '' : `${graderDir}/`;
    const changes = workspaceChanges.slice(0, MAX_SUMMARY_ITEMS);
    return {
      totalEvents: this.totalEvents,
      processesStarted: this.processesStarted,
      programs: this.counters.programs.list(),
      network: this.counters.network.list(),
      fileOperations: this.counters.fileOperations.list(),
      permissionChanges: this.counters.permissionChanges.list(),
      securityCalls: this.counters.securityCalls.list(),
      fileOpens: this.counters.fileOpens.list(),
      workspaceChanges: changes,
      // A grader folder of "." is the whole workspace, so there's nothing to single out
      graderFilesChanged: workspaceChanges
        .filter((c) => graderPrefix !== '' && c.path.startsWith(graderPrefix))
        .map((c) => c.path)
        .slice(0, MAX_SUMMARY_ITEMS),
      incomplete:
        snapshotsIncomplete ||
        workspaceChanges.length > MAX_SUMMARY_ITEMS ||
        Object.values(this.counters).some((counter) => counter.full),
    };
  }
}

// More than the folder logs are written to can hold. A log is made around a student's
// program, so one that unpacks to more isn't read to the end
const MAX_UNPACKED_LOG_BYTES = 128 * 1024 * 1024;

async function* upTo(
  source: AsyncIterable<Buffer>,
  maxBytes: number,
): AsyncGenerator<Buffer> {
  let bytes = 0;
  for await (const chunk of source) {
    bytes += chunk.length;
    if (bytes > maxBytes) return;
    yield chunk;
  }
}

/**
 * Parse a saved, gzipped log. A log cut off at its size limit ends mid-stream; whatever
 * was read up to there still counts.
 */
export async function parseActivityLogFile(
  gzPath: string,
  parser = new ActivityLogParser(),
): Promise<ActivityLogParser> {
  const file = createReadStream(gzPath);
  const input = Readable.from(
    upTo(file.pipe(createGunzip()), MAX_UNPACKED_LOG_BYTES),
  );
  const lines = readline.createInterface({ input, crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      parser.addLine(line);
    }
  } catch {
    // A truncated gzip ends with an error after the last complete data
  } finally {
    file.destroy();
  }
  return parser;
}
