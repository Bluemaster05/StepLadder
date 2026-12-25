import { createReadStream, promises as fs } from 'fs';
import * as path from 'path';
import { createGunzip } from 'zlib';
import { createHash } from 'crypto';
import { extract, type Header } from 'tar-stream';
import { createTwoFilesPatch } from 'diff';
import { getLabRunDir } from '../common/functions/storagePaths';

/**
 * Workspace checkpoints: a gzipped tar of /workspace taken during a playground run, so a
 * teacher can see exactly what the grader started with and what it left behind.
 */
export const CHECKPOINTS = [
  { name: 'before', label: 'Before the grader ran' },
  { name: 'after', label: 'After the grader ran' },
] as const;
export type CheckpointName = (typeof CHECKPOINTS)[number]['name'];

export function isCheckpointName(value: string): value is CheckpointName {
  return CHECKPOINTS.some((c) => c.name === value);
}

/** Largest checkpoint kept, gzipped. A bigger workspace is cut off there. */
export const MAX_CHECKPOINT_BYTES = 50 * 1024 * 1024;
/** Entries listed from one checkpoint. */
export const MAX_CHECKPOINT_ENTRIES = 20_000;
/** Files bigger than this aren't hashed or diffed. */
const MAX_HASHED_BYTES = 8 * 1024 * 1024;
/** Most of one file shown in the viewer. */
export const MAX_VIEWED_BYTES = 1024 * 1024;
/** Comparing two files with little in common takes far longer the bigger they are. */
const DIFF_TIMEOUT_MS = 1000;

/** What a lab run records about each checkpoint it took. */
export interface CheckpointRecord {
  name: CheckpointName;
  bytes: number;
  truncated: boolean;
}

export function checkpointPath(runId: number, name: CheckpointName): string {
  return path.join(getLabRunDir(runId), `checkpoint-${name}.tar.gz`);
}

export type CheckpointEntryType = 'file' | 'dir' | 'link' | 'other';

export interface CheckpointEntry {
  path: string;
  type: CheckpointEntryType;
  size: number;
  mode: number;
  /** sha256 of a file's contents; null for anything else or a file too big to hash. */
  hash: string | null;
  /** Where a symlink points. */
  linkTarget: string | null;
}

export interface CheckpointTree {
  entries: CheckpointEntry[];
  /** The tar was cut off or had more entries than are listed. */
  incomplete: boolean;
}

/** "./a/b" → "a/b"; the root itself → "". */
function entryPath(name: string): string {
  return name
    .replace(/^\.\/?/, '')
    .replace(/\/+$/, '')
    .split('/')
    .filter((part) => part !== '' && part !== '.')
    .join('/');
}

function entryType(header: Header): CheckpointEntryType {
  if (header.type === 'file' || header.type === 'contiguous-file')
    return 'file';
  if (header.type === 'directory') return 'dir';
  if (header.type === 'symlink' || header.type === 'link') return 'link';
  return 'other';
}

/**
 * Walk a checkpoint's entries in order. `onEntry` gets each header and its body stream,
 * which it must read or drain, and returns false to stop early. A cut-off or damaged
 * tar ends the walk where it breaks; the result then says it was incomplete.
 */
async function walk(
  file: string,
  onEntry: (header: Header, body: AsyncIterable<unknown>) => Promise<boolean>,
): Promise<{ complete: boolean }> {
  const tar = extract();
  const source = createReadStream(file);
  const gunzip = createGunzip();
  return new Promise((resolve) => {
    let done = false;
    const finish = (complete: boolean) => {
      if (done) return;
      done = true;
      source.destroy();
      gunzip.destroy();
      tar.destroy();
      resolve({ complete });
    };
    tar.on('entry', (header, stream, next) => {
      onEntry(header, stream)
        .then((keepGoing) => {
          if (keepGoing) next();
          else finish(true);
        })
        .catch(() => finish(false));
    });
    tar.on('finish', () => finish(true));
    tar.on('error', () => finish(false));
    gunzip.on('error', () => finish(false));
    source.on('error', () => finish(false));
    source.pipe(gunzip).pipe(tar);
  });
}

async function drain(stream: AsyncIterable<unknown>): Promise<void> {
  for await (const chunk of stream) void chunk;
}

/** Read up to `limit` bytes of an entry's body (draining the rest), and its sha256. */
async function readBody(
  stream: AsyncIterable<unknown>,
  limit: number,
): Promise<{ content: Buffer; total: number; hash: string }> {
  const chunks: Buffer[] = [];
  const hash = createHash('sha256');
  let kept = 0;
  let total = 0;
  for await (const raw of stream) {
    const chunk = Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw));
    hash.update(chunk);
    total += chunk.length;
    if (kept < limit) {
      const part = chunk.subarray(0, limit - kept);
      chunks.push(part);
      kept += part.length;
    }
  }
  return { content: Buffer.concat(chunks), total, hash: hash.digest('hex') };
}

export async function readCheckpointTree(
  file: string,
): Promise<CheckpointTree> {
  const entries: CheckpointEntry[] = [];
  let overflow = false;
  const { complete } = await walk(file, async (header, body) => {
    const p = entryPath(header.name);
    const type = entryType(header);
    let hash: string | null = null;
    if (type === 'file' && (header.size ?? 0) <= MAX_HASHED_BYTES) {
      hash = (await readBody(body, 0)).hash;
    } else {
      await drain(body);
    }
    if (p === '') return true;
    if (entries.length >= MAX_CHECKPOINT_ENTRIES) {
      overflow = true;
      return false;
    }
    entries.push({
      path: p,
      type,
      size: type === 'file' ? (header.size ?? 0) : 0,
      mode: header.mode ?? 0,
      hash,
      linkTarget: type === 'link' ? (header.linkname ?? null) : null,
    });
    return true;
  });
  entries.sort((a, b) => a.path.localeCompare(b.path));
  return { entries, incomplete: !complete || overflow };
}

export interface CheckpointFile {
  path: string;
  size: number;
  /** Only the first MAX_VIEWED_BYTES are returned. */
  truncated: boolean;
  /** Looks like binary data (has a NUL byte), so no text is returned. */
  binary: boolean;
  content: string | null;
}

function looksBinary(content: Buffer): boolean {
  return content.subarray(0, 8192).includes(0);
}

/** One file's contents from a checkpoint, or null when it has no such file. */
export async function readCheckpointFile(
  file: string,
  wanted: string,
  limit = MAX_VIEWED_BYTES,
): Promise<CheckpointFile | null> {
  const target = entryPath(wanted);
  let found: CheckpointFile | null = null;
  await walk(file, async (header, body) => {
    if (entryPath(header.name) !== target || entryType(header) !== 'file') {
      await drain(body);
      return true;
    }
    const { content, total } = await readBody(body, limit);
    const binary = looksBinary(content);
    found = {
      path: target,
      size: total,
      truncated: total > content.length,
      binary,
      content: binary ? null : content.toString('utf8'),
    };
    return false;
  });
  return found;
}

export type CheckpointChangeKind = 'added' | 'removed' | 'changed';

export interface CheckpointChange {
  path: string;
  type: CheckpointEntryType;
  change: CheckpointChangeKind;
}

/** What differs between two checkpoint trees, by path. */
export function diffTrees(
  from: CheckpointEntry[],
  to: CheckpointEntry[],
): CheckpointChange[] {
  const before = new Map(from.map((e) => [e.path, e]));
  const after = new Map(to.map((e) => [e.path, e]));
  const changes: CheckpointChange[] = [];
  for (const [p, entry] of after) {
    const old = before.get(p);
    if (!old) {
      changes.push({ path: p, type: entry.type, change: 'added' });
    } else if (
      old.type !== entry.type ||
      old.size !== entry.size ||
      old.hash !== entry.hash ||
      old.linkTarget !== entry.linkTarget ||
      // A file too big to hash may have changed without changing size
      (entry.type === 'file' && entry.hash === null)
    ) {
      // Directories only "change" in mode, which the tree doesn't compare
      if (entry.type !== 'dir' || old.type !== 'dir') {
        changes.push({ path: p, type: entry.type, change: 'changed' });
      }
    }
  }
  for (const [p, entry] of before) {
    if (!after.has(p)) {
      changes.push({ path: p, type: entry.type, change: 'removed' });
    }
  }
  return changes.sort((a, b) => a.path.localeCompare(b.path));
}

export interface CheckpointFileDiff {
  path: string;
  /** A unified diff, or null when either side is binary or too big to compare. */
  patch: string | null;
  reason: string | null;
}

/** A unified diff of one file between two checkpoints. A missing side counts as empty. */
export async function diffCheckpointFile(
  fromFile: string,
  toFile: string,
  wanted: string,
  labels: { from: string; to: string },
): Promise<CheckpointFileDiff> {
  const [a, b] = await Promise.all([
    readCheckpointFile(fromFile, wanted),
    readCheckpointFile(toFile, wanted),
  ]);
  const target = entryPath(wanted);
  if (!a && !b) {
    return {
      path: target,
      patch: null,
      reason: 'Neither checkpoint has this file',
    };
  }
  if (a?.binary || b?.binary) {
    return { path: target, patch: null, reason: 'Binary file' };
  }
  if (a?.truncated || b?.truncated) {
    return {
      path: target,
      patch: null,
      reason: `Larger than ${MAX_VIEWED_BYTES / 1024 / 1024} MB`,
    };
  }
  const patch = createTwoFilesPatch(
    `${labels.from}/${target}`,
    `${labels.to}/${target}`,
    a?.content ?? '',
    b?.content ?? '',
    undefined,
    undefined,
    { context: 3, timeout: DIFF_TIMEOUT_MS },
  );
  if (patch === undefined) {
    return {
      path: target,
      patch: null,
      reason: 'Too many differences to compare',
    };
  }
  return { path: target, patch, reason: null };
}

/** Whether a checkpoint file exists on disk. */
export async function checkpointExists(file: string): Promise<boolean> {
  return fs
    .access(file)
    .then(() => true)
    .catch(() => false);
}
