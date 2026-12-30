import type { ExtractedFile, TextKind } from './extractContent';
import {
  type SubmissionFingerprintData,
  winnowingFor,
  type FingerprintedFile,
} from './fingerprint';
import { measure } from './scoreStep';
import { concatHashes, includesHash, sortUnique } from './sortedHashes';
import { TimeSlicer } from './timeSlicer';
import { tokenize, type TokenStream } from './tokenizer';
import { kgramHashes, winnow } from './winnowing';

/** What a step's last scan treated as starter code. */
export interface Boilerplate {
  hashes: Uint32Array;
  /** Hashes above this weren't looked at. */
  hashLimit: number;
}

export interface FilePair {
  fileA: string;
  fileB: string;
  /** How much of the shorter file is in the other, in percent, starter code left out. */
  score: number;
  /** Roughly how many tokens they share, starter code left out. */
  matchedTokens: number;
  isIdentical: boolean;
}

/** Runs of lines that are the same on both sides. */
export interface LineRange {
  /** From 1, both included. */
  start: number;
  end: number;
  /** The same number on both sides says which ranges belong together. */
  block: number;
  /** Shared by much of the class, so it says nothing about these two. */
  isCommon: boolean;
}

interface OwnFile {
  file: FingerprintedFile;
  /** Without starter code, sorted. */
  hashes: Uint32Array;
}

function ownFiles(
  work: SubmissionFingerprintData,
  boilerplate: Uint32Array,
): OwnFile[] {
  let at = 0;
  return work.files.map((file) => {
    const hashes = work.hashes.subarray(at, at + file.hashCount);
    at += file.hashCount;
    return {
      file,
      hashes: hashes.filter((hash) => !includesHash(boilerplate, hash)),
    };
  });
}

function sharedCount(a: Uint32Array, b: Uint32Array): number {
  let count = 0;
  let j = 0;
  for (const hash of a) {
    while (j < b.length && b[j] < hash) j++;
    if (j < b.length && b[j] === hash) count++;
  }
  return count;
}

/** The score of one pair, worked out the way a scan does it. */
export function scorePair(
  a: SubmissionFingerprintData,
  b: SubmissionFingerprintData,
  { hashes: boilerplate, hashLimit }: Boilerplate,
): { score: number; overlap: number } {
  if (a.contentSha256 !== null && a.contentSha256 === b.contentSha256) {
    return { score: 100, overlap: 100 };
  }
  const limitOf = (work: SubmissionFingerprintData) =>
    work.isSampled
      ? work.hashes.reduce((max, h) => Math.max(max, h), 0)
      : hashLimit;
  const limit = Math.min(hashLimit, limitOf(a), limitOf(b));
  const own = (work: SubmissionFingerprintData) =>
    sortUnique(
      concatHashes(ownFiles(work, boilerplate).map(({ hashes }) => hashes)),
    ).filter((hash) => hash <= limit);
  const [ownA, ownB] = [own(a), own(b)];
  return measure(sharedCount(ownA, ownB), ownA.length, ownB.length);
}

/**
 * Which files of two submissions match: every file of A with the file of B it shares the most
 * with, most shared first. Files with nothing in common are left out.
 */
export async function pairFiles(
  a: SubmissionFingerprintData,
  b: SubmissionFingerprintData,
  boilerplate: Uint32Array,
): Promise<FilePair[]> {
  const slicer = new TimeSlicer();
  const [filesA, filesB] = [ownFiles(a, boilerplate), ownFiles(b, boilerplate)];
  // Which files of B have each hash, so files are only compared when they share something
  const inB = new Map<number, number[]>();
  for (const [j, { hashes }] of filesB.entries()) {
    for (const hash of hashes) {
      const files = inB.get(hash);
      if (files) files.push(j);
      else inB.set(hash, [j]);
    }
  }
  const pairs: FilePair[] = [];
  for (const { file, hashes } of filesA) {
    if (slicer.isDue()) await slicer.pause();
    const shared = new Map<number, number>();
    for (const hash of hashes) {
      for (const j of inB.get(hash) ?? []) {
        shared.set(j, (shared.get(j) ?? 0) + 1);
      }
    }
    let best = filesB.findIndex((other) => other.file.sha256 === file.sha256);
    if (best === -1) {
      for (const [j, count] of shared) {
        const most = shared.get(best) ?? 0;
        if (
          count > most ||
          (count === most && filesB[j].file.path === file.path)
        )
          best = j;
      }
    }
    if (best === -1) continue;
    const other = filesB[best];
    const isIdentical = other.file.sha256 === file.sha256;
    const count = shared.get(best) ?? 0;
    pairs.push({
      fileA: file.path,
      fileB: other.file.path,
      score: isIdentical
        ? 100
        : measure(count, hashes.length, other.hashes.length).score,
      matchedTokens:
        file.hashCount === 0
          ? 0
          : Math.round((count * file.tokens) / file.hashCount),
      isIdentical,
    });
  }
  return pairs.sort(
    (x, y) =>
      y.matchedTokens - x.matchedTokens ||
      y.score - x.score ||
      (x.fileA < y.fileA ? -1 : 1),
  );
}

/** Tokens that are part of what much of the class shares. */
function commonTokens(
  tokens: Uint32Array,
  kind: TextKind,
  { hashes, hashLimit }: Boilerplate,
): Uint8Array {
  const { k, w } = winnowingFor(kind);
  const common = new Uint8Array(tokens.length);
  if (hashes.length === 0) return common;
  let isCommon = false;
  // The first and last few tokens are in no pick, and go with the nearest one
  let from = 0;
  for (const { hash, position } of winnow(tokens, { k, w })) {
    // Hashes above the limit weren't looked at, so go by the last one that was
    if (hash <= hashLimit) isCommon = includesHash(hashes, hash);
    if (isCommon) common.fill(1, from, position + k);
    from = position + k;
  }
  if (isCommon) common.fill(1, from);
  return common;
}

/** The same run of tokens may start at this many places before the rest are ignored. */
const MAX_STARTS = 8;

interface TokenRun {
  a: number;
  b: number;
  length: number;
}

/** Longest runs of tokens both have, going through B from the start. */
async function sharedRuns(
  a: Uint32Array,
  b: Uint32Array,
  k: number,
  slicer: TimeSlicer,
): Promise<TokenRun[]> {
  const startsInA = new Map<number, number[]>();
  const hashesOfA = kgramHashes(a, k);
  for (let i = 0; i < hashesOfA.length; i++) {
    const starts = startsInA.get(hashesOfA[i]);
    if (!starts) startsInA.set(hashesOfA[i], [i]);
    else if (starts.length < MAX_STARTS) starts.push(i);
    if ((i & 0x1fff) === 0 && slicer.isDue()) await slicer.pause();
  }
  const hashesOfB = kgramHashes(b, k);
  const runs: TokenRun[] = [];
  let at = 0;
  while (at < hashesOfB.length) {
    let best: TokenRun | null = null;
    for (const start of startsInA.get(hashesOfB[at]) ?? []) {
      let length = 0;
      while (
        start + length < a.length &&
        at + length < b.length &&
        a[start + length] === b[at + length]
      )
        length++;
      if (length >= k && length > (best?.length ?? 0)) {
        best = { a: start, b: at, length };
      }
    }
    if (best) runs.push(best);
    at += best?.length ?? 1;
    if (slicer.isDue()) await slicer.pause();
  }
  return runs;
}

/** Blank and comment lines between two lines of a run that still belong to it. */
const MAX_GAP_LINES = 200;

/** One side of a run as line ranges, split where it goes in or out of starter code. */
function rangesOf(
  stream: TokenStream,
  common: Uint8Array,
  runs: { from: number; length: number }[],
): LineRange[] {
  // A line can hold the end of one run and the start of another; the first to claim it wins,
  // and a line with anything of the student's own isn't starter code
  const byLine = new Map<number, { block: number; isCommon: boolean }>();
  for (const [block, { from, length }] of runs.entries()) {
    let previous = 0;
    for (let i = from; i < from + length; i++) {
      const line = stream.lines[i];
      const known = byLine.get(line);
      if (!known) byLine.set(line, { block, isCommon: common[i] === 1 });
      else if (!common[i]) known.isCommon = false;
      // Blank and comment lines inside a run belong to it
      if (previous > 0 && line - previous <= MAX_GAP_LINES) {
        for (let gap = previous + 1; gap < line; gap++) {
          if (!byLine.has(gap)) {
            byLine.set(gap, { block, isCommon: common[i] === 1 });
          }
        }
      }
      previous = line;
    }
  }
  const ranges: LineRange[] = [];
  for (const line of [...byLine.keys()].sort((x, y) => x - y)) {
    const { block, isCommon } = byLine.get(line)!;
    const last = ranges.at(-1);
    if (
      last &&
      last.end === line - 1 &&
      last.block === block &&
      last.isCommon === isCommon
    ) {
      last.end = line;
    } else {
      ranges.push({ start: line, end: line, block, isCommon });
    }
  }
  return ranges;
}

/** Long enough to read, short enough for two side by side. */
const PROSE_WIDTH = 80;

/**
 * Breaks paragraphs into lines, so a copied sentence is marked by itself and not with the
 * whole paragraph around it.
 */
export function wrapProse(text: string): string {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      if (line !== '' && line.length + word.length >= PROSE_WIDTH) {
        lines.push(line);
        line = word;
      } else {
        line = line === '' ? word : `${line} ${word}`;
      }
    }
    lines.push(line);
  }
  return lines.join('\n');
}

/** Finds the lines two files share, whatever order they are in. */
export async function compareFiles(
  a: ExtractedFile,
  b: ExtractedFile,
  boilerplate: Boilerplate,
): Promise<{ a: LineRange[]; b: LineRange[] }> {
  const slicer = new TimeSlicer();
  const streamA = tokenize(a);
  const streamB = tokenize(b);
  if (slicer.isDue()) await slicer.pause();
  const kind: TextKind =
    a.kind === 'TEXT' && b.kind === 'TEXT' ? 'TEXT' : 'CODE';
  const runs = await sharedRuns(
    streamA.hashes,
    streamB.hashes,
    winnowingFor(kind).k,
    slicer,
  );
  return {
    a: rangesOf(
      streamA,
      commonTokens(streamA.hashes, a.kind, boilerplate),
      runs.map((run) => ({ from: run.a, length: run.length })),
    ),
    b: rangesOf(
      streamB,
      commonTokens(streamB.hashes, b.kind, boilerplate),
      runs.map((run) => ({ from: run.b, length: run.length })),
    ),
  };
}
