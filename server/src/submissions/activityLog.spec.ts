import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { gzipSync } from 'zlib';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  ActivityLogParser,
  diffSnapshots,
  MAX_SUMMARY_ITEMS,
  parseActivityLogFile,
  parseSnapshot,
  SECURITY_CALLS,
  traceSet,
  type SnapshotEntry,
  type WorkspaceSnapshot,
} from './activityLog';

// Real output of the platform image's strace for a small multi-process command (see
// grading-activity-log.md); it has calls split across lines by other processes
const SAMPLE = path.join(__dirname, '__fixtures__', 'strace-sample.log');

const snapshot = (
  entries: SnapshotEntry[],
  truncated = false,
): WorkspaceSnapshot => ({ entries, truncated });

describe('traceSet', () => {
  it('traces processes, network, file changes, permissions and security calls', () => {
    const calls = traceSet(false).split(',');
    expect(calls).toEqual(
      expect.arrayContaining([
        '%process',
        '%network',
        'unlinkat',
        'renameat2',
        'mkdir',
        'fchmodat',
        'fchownat',
        ...SECURITY_CALLS,
      ]),
    );
  });

  it('leaves out reads, writes and file opens by default', () => {
    const calls = traceSet(false).split(',');
    for (const call of ['read', 'write', 'openat', 'open', 'stat']) {
      expect(calls).not.toContain(call);
    }
  });

  it('adds file opens when asked', () => {
    expect(traceSet(true).split(',')).toEqual(
      expect.arrayContaining(['open', 'openat', 'openat2', 'creat']),
    );
  });
});

describe('parseSnapshot', () => {
  it('reads what the snapshot script writes', () => {
    expect(
      parseSnapshot(
        '{"truncated": false, "entries": [["a.txt", "file", 3, 100], ["d", "dir", 0, 5]]}',
      ),
    ).toEqual({
      truncated: false,
      entries: [
        ['a.txt', 'file', 3, 100],
        ['d', 'dir', 0, 5],
      ],
    });
  });

  it('drops malformed entries', () => {
    expect(
      parseSnapshot(
        '{"truncated": true, "entries": [["ok", "file", 1, 1], [1, 2], "x"]}',
      ),
    ).toEqual({ truncated: true, entries: [['ok', 'file', 1, 1]] });
  });

  it.each(['', 'not json', '[]', '{"entries": []}', '{"truncated": false}'])(
    'is null for %j',
    (raw) => {
      expect(parseSnapshot(raw)).toBeNull();
    },
  );
});

describe('diffSnapshots', () => {
  it('finds created, changed and deleted files', () => {
    const before = snapshot([
      ['kept.txt', 'file', 1, 100],
      ['changed.txt', 'file', 1, 100],
      ['resized.txt', 'file', 1, 100],
      ['gone.txt', 'file', 1, 100],
    ]);
    const after = snapshot([
      ['kept.txt', 'file', 1, 100],
      ['changed.txt', 'file', 1, 200],
      ['resized.txt', 'file', 9, 100],
      ['new.txt', 'file', 1, 300],
    ]);

    expect(diffSnapshots(before, after)).toEqual([
      { path: 'changed.txt', type: 'file', change: 'modified' },
      { path: 'gone.txt', type: 'file', change: 'deleted' },
      { path: 'new.txt', type: 'file', change: 'created' },
      { path: 'resized.txt', type: 'file', change: 'modified' },
    ]);
  });

  it("doesn't report a folder as changed just because its contents did", () => {
    const changes = diffSnapshots(
      snapshot([['dir', 'dir', 0, 1]]),
      snapshot([
        ['dir', 'dir', 0, 2],
        ['dir/new.txt', 'file', 1, 2],
      ]),
    );
    expect(changes).toEqual([
      { path: 'dir/new.txt', type: 'file', change: 'created' },
    ]);
  });

  it.each([
    ['file', 'dir'],
    ['dir', 'file'],
    ['file', 'link'],
  ] as const)('reports a %s replaced by a %s', (before, after) => {
    expect(
      diffSnapshots(
        snapshot([['out/out.json', before, 0, 1]]),
        snapshot([['out/out.json', after, 0, 1]]),
      ),
    ).toEqual([{ path: 'out/out.json', type: after, change: 'modified' }]);
  });

  it('reports a new or deleted folder', () => {
    expect(
      diffSnapshots(
        snapshot([['old', 'dir', 0, 1]]),
        snapshot([['made', 'dir', 0, 1]]),
      ),
    ).toEqual([
      { path: 'made', type: 'dir', change: 'created' },
      { path: 'old', type: 'dir', change: 'deleted' },
    ]);
  });

  it('calls nothing deleted when the second listing was cut short', () => {
    expect(
      diffSnapshots(
        snapshot([['maybe-later.txt', 'file', 1, 1]]),
        snapshot([], true),
      ),
    ).toEqual([]);
  });
});

describe('ActivityLogParser', () => {
  const parse = (...lines: string[]) => {
    const parser = new ActivityLogParser();
    for (const line of lines) parser.addLine(line);
    return parser.summary([], 'teachers', false);
  };

  it("leaves out the launcher's own exec, but not a later one", () => {
    const summary = parse(
      '10  12:00:00.000001 execve("/usr/bin/setpriv", ["/usr/bin/setpriv", "--reuid=1000"], 0x1 /* 3 vars */) = 0 <0.000100>',
      '10  12:00:00.000002 execve("/usr/bin/timeout", ["timeout", "45"], 0x1 /* 3 vars */) = 0 <0.000100>',
      '11  12:00:00.000003 execve("/usr/bin/setpriv", ["setpriv"], 0x1 /* 3 vars */) = 0 <0.000100>',
    );
    expect(summary.programs).toEqual([
      { detail: '/usr/bin/timeout', result: '0', count: 1 },
      { detail: '/usr/bin/setpriv', result: '0', count: 1 },
    ]);
  });

  it('keeps the first program of a log from before the launcher', () => {
    const summary = parse(
      '10  12:00:00.000001 execve("/usr/bin/timeout", ["timeout", "45"], 0x1 /* 3 vars */) = 0 <0.000100>',
    );
    expect(summary.programs.map((p) => p.detail)).toEqual(['/usr/bin/timeout']);
  });

  it('summarizes a real strace log', async () => {
    const parser = new ActivityLogParser();
    // Git may check the sample out with Windows line endings
    for (const line of (await fs.readFile(SAMPLE, 'utf8')).split(/\r?\n/)) {
      parser.addLine(line);
    }
    const summary = parser.summary([], 'teachers', false);

    const programs = summary.programs.map((p) => p.detail);
    expect(programs).toEqual(
      expect.arrayContaining([
        '/bin/bash',
        '/usr/local/bin/node',
        '/bin/ls',
        '/bin/rm',
      ]),
    );
    // Every exec that ran succeeded; failed PATH lookups aren't programs
    expect(summary.programs.every((p) => p.result === '0')).toBe(true);
    expect(summary.network).toContainEqual({
      detail: 'connect 10.1.2.3:80',
      result: '-1 ENETUNREACH',
      count: 1,
    });
    expect(summary.fileOperations).toContainEqual({
      detail: 'unlinkat teachers/secret.txt',
      result: '0',
      count: 1,
    });
    expect(summary.processesStarted).toBeGreaterThan(3);
    expect(summary.totalEvents).toBeGreaterThan(summary.processesStarted);
    expect(summary.incomplete).toBe(false);
  });

  it('joins a call split across lines by another process', () => {
    const summary = parse(
      '16    18:05:59.925120 execve("/bin/ls", ["ls"], 0x60 /* 9 vars */ <unfinished ...>',
      '15    18:05:59.925200 connect(3, {sa_family=AF_UNIX, sun_path="/x"}, 110) = 0 <0.1>',
      '16    18:05:59.925936 <... execve resumed>) = 0 <0.000786>',
    );
    expect(summary.programs).toEqual([
      { detail: '/bin/ls', result: '0', count: 1 },
    ]);
    expect(summary.network).toEqual([
      { detail: 'connect unix:/x', result: '0', count: 1 },
    ]);
    expect(summary.totalEvents).toBe(2);
  });

  it('counts only processes that were actually started', () => {
    const summary = parse(
      '1 0.1 clone(child_stack=NULL, flags=CLONE_CHILD_CLEARTID|SIGCHLD) = 42 <0.1>',
      '1 0.2 clone(child_stack=NULL, flags=SIGCHLD) = -1 EAGAIN (Resource temporarily unavailable) <0.1>',
      '1 0.3 vfork() = 43 <0.1>',
    );
    expect(summary.processesStarted).toBe(2);
    // Failed attempts are still events in the log
    expect(summary.totalEvents).toBe(3);
  });

  it('keeps only programs that actually started', () => {
    const summary = parse(
      '1 0.1 execve("/usr/local/sbin/bash", ["bash"], 0x1 /* 1 var */) = -1 ENOENT (No such file or directory) <0.1>',
      '1 0.2 execve("/bin/bash", ["bash"], 0x1 /* 1 var */) = 0 <0.1>',
    );
    expect(summary.programs).toEqual([
      { detail: '/bin/bash', result: '0', count: 1 },
    ]);
  });

  it('reads the result from the end of the line, not from inside an argument', () => {
    const summary = parse(
      '1 0.1 execve("/bin/sh", ["sh", "-c", "test $(wc -l < out.txt) = 3"], 0x1 /* 9 vars */) = 0 <0.0004>',
    );
    expect(summary.programs).toEqual([
      { detail: '/bin/sh', result: '0', count: 1 },
    ]);
  });

  it("can't be made to look successful by a file name", () => {
    const summary = parse(
      '1 0.1 unlinkat(AT_FDCWD, "x) = 0", 0) = -1 ENOENT (No such file or directory) <0.0001>',
    );
    expect(summary.fileOperations).toEqual([
      { detail: 'unlinkat x) = 0', result: '-1 ENOENT', count: 1 },
    ]);
  });

  it('counts repeats instead of listing them again', () => {
    const line =
      '7 0.1 unlinkat(AT_FDCWD, "tmp.txt", 0) = -1 ENOENT (No such file or directory) <0.1>';
    expect(parse(line, line, line).fileOperations).toEqual([
      { detail: 'unlinkat tmp.txt', result: '-1 ENOENT', count: 3 },
    ]);
  });

  it.each([
    [
      'connect(4, {sa_family=AF_INET6, sin6_port=htons(443), sin6_flowinfo=htonl(0), inet_pton(AF_INET6, "::1", &sin6_addr), sin6_scope_id=0}, 28) = 0',
      'connect [::1]:443',
    ],
    [
      'socket(AF_INET, SOCK_STREAM|SOCK_CLOEXEC, IPPROTO_IP) = 3',
      'socket AF_INET',
    ],
    [
      'bind(3, {sa_family=AF_UNIX, sun_path=@"abstract"}, 12) = 0',
      'bind unix:abstract',
    ],
    ['listen(3, 5) = 0', 'listen'],
  ])('describes the network call %s', (call, detail) => {
    expect(parse(`1 0.1 ${call} <0.1>`).network[0].detail).toBe(detail);
  });

  it('names both paths of a rename', () => {
    expect(
      parse(
        '1 0.1 renameat2(AT_FDCWD, "out/a.json", AT_FDCWD, "out/out.json", 0) = 0 <0.1>',
      ).fileOperations[0].detail,
    ).toBe('renameat2 out/a.json -> out/out.json');
  });

  it('sorts permission, security and file-open calls into their own lists', () => {
    const summary = parse(
      '1 0.1 fchmodat(AT_FDCWD, "run.sh", 0777) = 0 <0.1>',
      '1 0.2 unshare(CLONE_NEWUSER) = -1 EPERM (Operation not permitted) <0.1>',
      '1 0.3 openat(AT_FDCWD, "teachers/tests.js", O_RDONLY|O_CLOEXEC) = 17 <0.1>',
    );
    expect(summary.permissionChanges).toEqual([
      { detail: 'fchmodat run.sh', result: '0', count: 1 },
    ]);
    expect(summary.securityCalls).toEqual([
      { detail: 'unshare', result: '-1 EPERM', count: 1 },
    ]);
    expect(summary.fileOpens).toEqual([
      { detail: 'openat teachers/tests.js', result: '17', count: 1 },
    ]);
  });

  it('ignores signals, exits and lines it does not understand', () => {
    const summary = parse(
      '12 0.1 --- SIGCHLD {si_signo=SIGCHLD, si_code=CLD_EXITED} ---',
      '12 0.2 +++ exited with 0 +++',
      'strace: Process 12 attached',
      '',
    );
    expect(summary.totalEvents).toBe(0);
  });

  it('counts a call whose start was never seen by its resumed half', () => {
    const summary = parse('9 0.1 <... unlinkat resumed>) = 0 <0.1>');
    expect(summary.fileOperations).toEqual([
      { detail: 'unlinkat', result: '0', count: 1 },
    ]);
  });

  it('caps each list and says the summary is incomplete', () => {
    const parser = new ActivityLogParser();
    for (let i = 0; i <= MAX_SUMMARY_ITEMS; i++) {
      parser.addLine(`1 0.1 unlinkat(AT_FDCWD, "f${i}", 0) = 0 <0.1>`);
    }
    const summary = parser.summary([], 'teachers', false);
    expect(summary.fileOperations).toHaveLength(MAX_SUMMARY_ITEMS);
    expect(summary.incomplete).toBe(true);
    // Still counted, just not listed
    expect(summary.totalEvents).toBe(MAX_SUMMARY_ITEMS + 1);
  });

  it("flags changes in the grader's folder", () => {
    const summary = new ActivityLogParser().summary(
      [
        { path: 'teachers/tests.js', type: 'file', change: 'deleted' },
        { path: 'teachersX/other', type: 'file', change: 'created' },
        { path: 'out/out.json', type: 'file', change: 'created' },
      ],
      'teachers',
      false,
    );
    expect(summary.graderFilesChanged).toEqual(['teachers/tests.js']);
    expect(summary.workspaceChanges).toHaveLength(3);
  });

  it("flags nothing when the grader's folder is the whole workspace", () => {
    const summary = new ActivityLogParser().summary(
      [{ path: 'tests.js', type: 'file', change: 'deleted' }],
      '.',
      false,
    );
    expect(summary.graderFilesChanged).toEqual([]);
  });

  it('marks the summary incomplete when a snapshot was', () => {
    expect(
      new ActivityLogParser().summary([], 'teachers', true).incomplete,
    ).toBe(true);
  });
});

describe('parseActivityLogFile', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'activity-log-'));
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('reads a gzipped log line by line', async () => {
    const file = path.join(dir, 'run.log.gz');
    await fs.writeFile(file, gzipSync(await fs.readFile(SAMPLE)));

    const summary = (await parseActivityLogFile(file)).summary(
      [],
      'teachers',
      false,
    );
    expect(summary.network).toContainEqual(
      expect.objectContaining({ detail: 'connect 10.1.2.3:80' }),
    );
  });

  it('keeps what it read from a log cut off mid-file', async () => {
    const lines = Array.from(
      { length: 2000 },
      (_, i) => `1 0.1 unlinkat(AT_FDCWD, "f${i % 50}", 0) = 0 <0.1>`,
    ).join('\n');
    const gz = gzipSync(Buffer.from(lines));
    const file = path.join(dir, 'cut.log.gz');
    await fs.writeFile(file, gz.subarray(0, Math.floor(gz.length / 2)));

    const summary = (await parseActivityLogFile(file)).summary(
      [],
      'teachers',
      false,
    );
    expect(summary.totalEvents).toBeGreaterThan(0);
    expect(summary.totalEvents).toBeLessThan(2000);
  });
});
