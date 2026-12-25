import { SimilarityMatchTypeEnum } from '../enums/similarityMatchType.enum';
import { SimilarityWarningEnum } from '../enums/similarityWarning.enum';
import type { SubmissionFingerprintData } from './fingerprint';
import { Groups } from './groups';
import {
  MAX_CANDIDATE_PAIRS,
  MAX_GROUP_SHARE,
  MAX_MATCHES_PER_STUDENT,
  MAX_PAIR_STEPS,
  MAX_POSTINGS,
  MIN_BOILERPLATE_STUDENTS,
  MIN_CODE_TOKENS,
  MIN_IDENTICAL_FILE_TOKENS,
  MIN_STUDENTS_FOR_GROUP_LIMIT,
  MIN_TEXT_TOKENS,
} from './limits';
import { countUpTo, includesHash, sortUnique } from './sortedHashes';
import { TimeSlicer } from './timeSlicer';

export interface StudentWork extends Pick<
  SubmissionFingerprintData,
  'kind' | 'contentSha256' | 'tokenCount' | 'files' | 'hashes' | 'isSampled'
> {
  solutionId: number;
}

export interface SimilarPair {
  /** Always the lower of the two ids. */
  solutionA: number;
  solutionB: number;
  matchType: SimilarityMatchTypeEnum;
  /** How much of the shorter submission is in the other, in percent. */
  score: number;
  /** How much of both together is shared, in percent. */
  overlap: number;
  /** Roughly how many tokens they share, starter code left out. */
  matchedTokens: number;
}

export interface StepScores {
  pairs: SimilarPair[];
  /** The threshold used: higher than asked for when most of the class was over that one. */
  appliedThreshold: number;
  warning: SimilarityWarningEnum | null;
  /**
   * Students whose work is nearly all shared by much of the class, so there was nothing left
   * to compare: the starter code handed in as it was, or one solution that went around.
   */
  mostlySharedCount: number;
  /** Hashes too many students share to mean anything, sorted. */
  boilerplate: Uint32Array;
  /** Hashes above this were left out of the comparison. */
  hashLimit: number;
}

export const NO_HASH_LIMIT = 0xffffffff;

/** Hash and student in one sortable number. A step never has this many students. */
const STUDENT_SLOTS = 2 ** 20;

/** Submissions sharing something count as sharing starter code above this many. */
export function boilerplateCutoff(students: number, percent: number): number {
  return Math.max(
    MIN_BOILERPLATE_STUDENTS,
    Math.floor((students * percent) / 100),
  );
}

export const minTokensFor = (kind: StudentWork['kind']) =>
  kind === 'TEXT' ? MIN_TEXT_TOKENS : MIN_CODE_TOKENS;

/** What two submissions share, from how many hashes each has once starter code is left out. */
export function measure(shared: number, ownA: number, ownB: number) {
  const percent = (part: number, whole: number) =>
    whole === 0 ? 0 : Math.min(100, Math.floor((100 * part) / whole));
  return {
    score: percent(shared, Math.min(ownA, ownB)),
    overlap: percent(2 * shared, ownA + ownB),
  };
}

/** Matches found so far, as columns: there can be far more of them than are kept. */
class Candidates {
  private a: number[] = [];
  private b: number[] = [];
  private score: number[] = [];
  private overlap: number[] = [];
  private tokens: number[] = [];
  /** Matches below this are no longer collected. */
  floor: number;

  constructor(threshold: number) {
    this.floor = threshold;
  }

  add(a: number, b: number, score: number, overlap: number, tokens: number) {
    if (score < this.floor) return;
    if (this.a.length >= MAX_CANDIDATE_PAIRS) {
      if (this.floor >= 100) return;
      this.raiseFloor();
      if (score < this.floor) return;
    }
    this.a.push(a);
    this.b.push(b);
    this.score.push(score);
    this.overlap.push(overlap);
    this.tokens.push(tokens);
  }

  private raiseFloor() {
    while (this.floor < 100 && this.a.length >= MAX_CANDIDATE_PAIRS) {
      this.floor = Math.min(100, this.floor + 5);
      const kept = this.score
        .map((score, i) => (score >= this.floor ? i : -1))
        .filter((i) => i >= 0);
      const keep = (column: number[]) => kept.map((i) => column[i]);
      this.a = keep(this.a);
      this.b = keep(this.b);
      this.overlap = keep(this.overlap);
      this.tokens = keep(this.tokens);
      this.score = keep(this.score);
    }
  }

  list(): Match[] {
    return this.a.map((a, i) => ({
      a,
      b: this.b[i],
      score: this.score[i],
      overlap: this.overlap[i],
      tokens: this.tokens[i],
      strength: this.score[i],
      type: null,
    }));
  }
}

interface Match {
  /** Places in the list of students, a before b. */
  a: number;
  b: number;
  score: number;
  overlap: number;
  tokens: number;
  /** What the threshold is checked against: 100 for the same content, whatever the score. */
  strength: number;
  /** Null for a match by fingerprints. */
  type: SimilarityMatchTypeEnum | null;
}

/** Every hash with the students who have it, in hash order. */
interface HashIndex {
  /** Where each hash's students start in `students`; one longer than the hashes. */
  starts: Uint32Array;
  hashes: Uint32Array;
  /** Sorted within each hash. */
  students: Uint32Array;
}

async function buildIndex(
  own: Uint32Array[],
  slicer: TimeSlicer,
): Promise<HashIndex> {
  const total = own.reduce((sum, hashes) => sum + hashes.length, 0);
  const keys = new Float64Array(total);
  const at = new Uint32Array(own.length);
  // Sorted a slice of the hash range at a time, so no single sort holds up the process
  const SLICES = 64;
  let filled = 0;
  for (let slice = 1; slice <= SLICES; slice++) {
    const sliceStart = filled;
    const upTo = slice === SLICES ? NO_HASH_LIMIT : slice * (2 ** 32 / SLICES);
    for (let student = 0; student < own.length; student++) {
      const hashes = own[student];
      let i = at[student];
      while (i < hashes.length && hashes[i] <= upTo) {
        keys[filled++] = hashes[i++] * STUDENT_SLOTS + student;
      }
      at[student] = i;
    }
    keys.subarray(sliceStart, filled).sort();
    if (slicer.isDue()) await slicer.pause();
  }

  const students = new Uint32Array(total);
  const starts: number[] = [];
  const hashes: number[] = [];
  let previous = -1;
  for (let i = 0; i < total; i++) {
    const hash = Math.floor(keys[i] / STUDENT_SLOTS);
    students[i] = keys[i] - hash * STUDENT_SLOTS;
    if (hash !== previous) {
      starts.push(i);
      hashes.push(hash);
      previous = hash;
    }
    if ((i & 0xffff) === 0 && slicer.isDue()) await slicer.pause();
  }
  starts.push(total);
  return {
    starts: Uint32Array.from(starts),
    hashes: Uint32Array.from(hashes),
    students,
  };
}

/**
 * Compares everyone's work on a step. Two students are only compared through the fingerprints
 * they share, found in an index, so students with nothing in common cost nothing.
 *
 * Work is bounded whatever comes in: above MAX_POSTINGS or MAX_PAIR_STEPS only the smallest
 * hashes are compared, which is a random sample and the same one for every student.
 */
export async function scoreStep(
  work: readonly StudentWork[],
  options: { boilerplatePercent: number; thresholdPercent: number },
): Promise<StepScores> {
  const slicer = new TimeSlicer();
  const cutoff = boilerplateCutoff(work.length, options.boilerplatePercent);

  // --- Each student's hashes, and how far up they go ---

  const perStudent = Math.floor(MAX_POSTINGS / Math.max(1, work.length));
  const own: Uint32Array[] = [];
  // A student's hashes are complete up to here. Pairs are compared up to the lower of the two
  const limits = new Float64Array(work.length).fill(NO_HASH_LIMIT);
  for (const [i, item] of work.entries()) {
    let hashes = sortUnique(item.hashes.slice());
    if (item.isSampled && hashes.length > 0) {
      limits[i] = hashes[hashes.length - 1];
    }
    if (hashes.length > perStudent) {
      hashes = hashes.subarray(0, perStudent);
      limits[i] = hashes[perStudent - 1];
    }
    own.push(hashes);
    if (slicer.isDue()) await slicer.pause();
  }

  // --- Which hashes are starter code, and which are worth following ---

  const index = await buildIndex(own, slicer);
  const boilerplate: number[] = [];
  let hashLimit = NO_HASH_LIMIT;
  let pairSteps = 0;
  let usedHashes = index.hashes.length;
  for (let h = 0; h < index.hashes.length; h++) {
    const sharedBy = index.starts[h + 1] - index.starts[h];
    if (sharedBy > cutoff) {
      boilerplate.push(index.hashes[h]);
      continue;
    }
    pairSteps += (sharedBy * (sharedBy - 1)) / 2;
    if (pairSteps > MAX_PAIR_STEPS && h > 0) {
      usedHashes = h;
      hashLimit = index.hashes[h - 1];
      break;
    }
  }
  const boilerplateHashes = Uint32Array.from(boilerplate);

  // The hashes that count for each student, and their places in the index
  const counted: number[][] = work.map(() => []);
  let nextBoilerplate = 0;
  for (let h = 0; h < usedHashes; h++) {
    if (boilerplateHashes[nextBoilerplate] === index.hashes[h]) {
      nextBoilerplate++;
      continue;
    }
    for (let p = index.starts[h]; p < index.starts[h + 1]; p++) {
      counted[index.students[p]].push(h);
    }
    if ((h & 0x3fff) === 0 && slicer.isDue()) await slicer.pause();
  }
  const limitAsPlace = limits.map(
    (limit) => countUpTo(index.hashes, Math.min(limit, hashLimit)) - 1,
  );
  /** How many counted hashes a student has among those both students are complete up to. */
  const comparable = (student: number, other: number) => {
    const places = counted[student];
    const last = limitAsPlace[other];
    if (places.length === 0 || places[places.length - 1] <= last) {
      return places.length;
    }
    let low = 0;
    let high = places.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (places[middle] <= last) low = middle + 1;
      else high = middle;
    }
    return low;
  };
  // How many tokens one compared hash stands for: more when only a sample is compared
  const tokensPerHash = work.map((item, i) => {
    const compared = countUpTo(own[i], hashLimit);
    return compared === 0 ? 0 : item.tokenCount / compared;
  });
  /** Tokens behind the hashes a pair shares, by the one that was sampled the most. */
  const tokensFor = (hashes: number, a: number, b: number) => {
    const perHash =
      limitAsPlace[a] < limitAsPlace[b]
        ? tokensPerHash[a]
        : limitAsPlace[b] < limitAsPlace[a]
          ? tokensPerHash[b]
          : Math.min(tokensPerHash[a], tokensPerHash[b]);
    return Math.round(hashes * perHash);
  };

  // --- Count what each pair shares, one student at a time ---

  const candidates = new Candidates(options.thresholdPercent);
  const shared = new Uint32Array(work.length);
  const touched: number[] = [];
  let steps = 0;
  for (let a = 0; a < work.length; a++) {
    for (const h of counted[a]) {
      // Students are sorted, so the ones after `a` are at the end
      for (let p = index.starts[h + 1] - 1; index.students[p] > a; p--) {
        const b = index.students[p];
        if (shared[b]++ === 0) touched.push(b);
        steps++;
      }
      if (steps > 500_000) {
        steps = 0;
        if (slicer.isDue()) await slicer.pause();
      }
    }
    for (const b of touched) {
      const { score, overlap } = measure(
        shared[b],
        comparable(a, b),
        comparable(b, a),
      );
      const tokens = tokensFor(shared[b], a, b);
      const enough = Math.min(
        minTokensFor(work[a].kind),
        minTokensFor(work[b].kind),
      );
      if (tokens >= enough) candidates.add(a, b, score, overlap, tokens);
      shared[b] = 0;
    }
    touched.length = 0;
  }

  // --- The same content, or one of the files the same ---

  const matches = new Map(
    candidates.list().map((match) => [match.a * work.length + match.b, match]),
  );
  if (slicer.isDue()) await slicer.pause();
  const mark = (a: number, b: number, type: SimilarityMatchTypeEnum) => {
    const [low, high] = a < b ? [a, b] : [b, a];
    const key = low * work.length + high;
    const known = matches.get(key);
    if (known) {
      if (type === SimilarityMatchTypeEnum.EXACT_MATCH) known.type = type;
      return;
    }
    const isExact = type === SimilarityMatchTypeEnum.EXACT_MATCH;
    const { shared, tokens } = isExact
      ? { shared: 0, tokens: 0 }
      : sharedBetween(low, high);
    const { score, overlap } = isExact
      ? { score: 100, overlap: 100 }
      : measure(shared, comparable(low, high), comparable(high, low));
    matches.set(key, {
      a: low,
      b: high,
      score,
      overlap,
      tokens,
      strength: 100,
      type,
    });
  };
  const sharedBetween = (a: number, b: number) => {
    let count = 0;
    const other = counted[b];
    let j = 0;
    for (const h of counted[a]) {
      while (j < other.length && other[j] < h) j++;
      if (other[j] === h) count++;
    }
    return { shared: count, tokens: tokensFor(count, a, b) };
  };
  /** Pairs up a group sharing something, without making every pair of a big one. */
  const markGroup = (group: number[], type: SimilarityMatchTypeEnum) => {
    for (let i = 0; i < group.length; i++) {
      const last = Math.min(group.length, i + 1 + MAX_MATCHES_PER_STUDENT);
      for (let j = i + 1; j < last; j++) mark(group[i], group[j], type);
    }
  };

  const byContent = new Map<string, number[]>();
  const byFile = new Map<string, number[]>();
  for (const [i, item] of work.entries()) {
    // Fingerprints find the same text by themselves; this only says it's all the same
    if (item.contentSha256 && (item.kind === 'BINARY' || counted[i].length > 0))
      push(byContent, `${item.kind}:${item.contentSha256}`, i);
    let at = 0;
    const seen = new Set<string>();
    for (const file of item.files) {
      const hashes = item.hashes.subarray(at, at + file.hashCount);
      at += file.hashCount;
      if (
        file.tokens < MIN_IDENTICAL_FILE_TOKENS ||
        seen.has(file.sha256) ||
        !hasOwnCode(file, hashes, boilerplateHashes)
      )
        continue;
      seen.add(file.sha256);
      push(byFile, file.sha256, i);
    }
    if (slicer.isDue()) await slicer.pause();
  }
  for (const group of byContent.values()) {
    if (group.length < 2 || group.length > cutoff) continue;
    if (work[group[0]].kind === 'BINARY') {
      markGroup(group, SimilarityMatchTypeEnum.EXACT_MATCH);
    } else {
      for (let i = 0; i < group.length; i++) {
        for (let j = i + 1; j < group.length; j++) {
          const known = matches.get(group[i] * work.length + group[j]);
          if (known) known.type = SimilarityMatchTypeEnum.EXACT_MATCH;
        }
      }
    }
  }
  for (const group of byFile.values()) {
    if (group.length < 2 || group.length > cutoff) continue;
    markGroup(group, SimilarityMatchTypeEnum.IDENTICAL_FILE);
    if (slicer.isDue()) await slicer.pause();
  }

  // --- Keep the strongest ---

  const { kept, threshold, warning } = withinGroupLimit(
    [...matches.values()],
    work.length,
    Math.max(options.thresholdPercent, candidates.floor),
    options.thresholdPercent,
  );
  const mostlySharedCount = work.filter((item, i) => {
    const enough = minTokensFor(item.kind);
    return (
      item.tokenCount >= enough &&
      Math.round(counted[i].length * tokensPerHash[i]) < enough
    );
  }).length;
  return {
    mostlySharedCount,
    pairs: strongest(kept, work.length).map((match) => {
      const [solutionA, solutionB] = [match.a, match.b]
        .map((i) => work[i].solutionId)
        .sort((x, y) => x - y);
      return {
        solutionA,
        solutionB,
        matchType:
          match.type ??
          (work[match.a].kind === 'TEXT' && work[match.b].kind === 'TEXT'
            ? SimilarityMatchTypeEnum.TEXT_SIMILARITY
            : SimilarityMatchTypeEnum.CODE_SIMILARITY),
        score: match.score,
        overlap: match.overlap,
        matchedTokens: match.tokens,
      };
    }),
    appliedThreshold: threshold,
    warning,
    boilerplate: boilerplateHashes,
    hashLimit,
  };
}

function push<K>(map: Map<K, number[]>, key: K, value: number) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/** Whether enough of a file is the student's own, rather than starter code left as it was. */
function hasOwnCode(
  file: StudentWork['files'][number],
  hashes: Uint32Array,
  boilerplate: Uint32Array,
): boolean {
  if (hashes.length === 0) return false;
  let ownHashes = 0;
  for (const hash of hashes) if (!includesHash(boilerplate, hash)) ownHashes++;
  return (ownHashes / hashes.length) * file.tokens >= MIN_IDENTICAL_FILE_TOKENS;
}

/**
 * When most of the class ends up in one group, the threshold is too low for this step (a
 * short exercise everyone solves alike). Raises it until groups mean something again.
 */
function withinGroupLimit(
  matches: Match[],
  students: number,
  threshold: number,
  askedFor: number,
): {
  kept: Match[];
  threshold: number;
  warning: SimilarityWarningEnum | null;
} {
  const largest = Math.floor(students * MAX_GROUP_SHARE);
  for (let current = threshold; ; current = Math.min(100, current + 5)) {
    const kept = matches.filter((match) => match.strength >= current);
    const groups = new Groups();
    for (const { a, b } of kept) groups.join(a, b);
    if (
      students < MIN_STUDENTS_FOR_GROUP_LIMIT ||
      groups.largestSize() <= largest
    ) {
      return {
        kept,
        threshold: current,
        warning:
          current > askedFor ? SimilarityWarningEnum.THRESHOLD_RAISED : null,
      };
    }
    if (current >= 100) {
      return {
        kept: [],
        threshold: current,
        warning: SimilarityWarningEnum.TOO_SIMILAR,
      };
    }
  }
}

/** Each student's strongest matches. A pair stays if it is among the strongest of either. */
function strongest(matches: Match[], students: number): Match[] {
  const sorted = [...matches].sort(
    (x, y) =>
      y.strength - x.strength ||
      y.score - x.score ||
      y.overlap - x.overlap ||
      y.tokens - x.tokens ||
      x.a - y.a ||
      x.b - y.b,
  );
  const counts = new Uint32Array(students);
  return sorted.filter(({ a, b }) => {
    const isKept =
      counts[a] < MAX_MATCHES_PER_STUDENT ||
      counts[b] < MAX_MATCHES_PER_STUDENT;
    counts[a]++;
    counts[b]++;
    return isKept;
  });
}
