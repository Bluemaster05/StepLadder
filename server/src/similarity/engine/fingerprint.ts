import { createHash } from 'crypto';
import type { ExtractedContent, TextKind } from './extractContent';
import { CODE_WINNOWING, MAX_FINGERPRINTS, TEXT_WINNOWING } from './limits';
import { concatHashes, countUpTo, sortUnique } from './sortedHashes';
import { TimeSlicer } from './timeSlicer';
import { tokenize } from './tokenizer';
import { winnow } from './winnowing';

export interface FingerprintedFile {
  path: string;
  /** Of the text without trailing spaces, so line endings don't matter. */
  sha256: string;
  tokens: number;
  /** How many of the submission's hashes are this file's; they are stored in file order. */
  hashCount: number;
}

export type ContentKind = TextKind | 'BINARY';

export interface SubmissionFingerprintData {
  /** What most of it is. BINARY has no text, and is only ever the same or not. */
  kind: ContentKind;
  /** The same for two submissions with the same content. Null when there is nothing. */
  contentSha256: string | null;
  tokenCount: number;
  files: FingerprintedFile[];
  /** Each file's hashes in turn, sorted within the file. */
  hashes: Uint32Array;
  /** Only the smallest hashes were kept, because there were too many. */
  isSampled: boolean;
  /** Some files were too big, or too many, to compare. */
  isPartial: boolean;
}

export const winnowingFor = (kind: TextKind) =>
  kind === 'CODE' ? CODE_WINNOWING : TEXT_WINNOWING;

const sha256 = (text: string) =>
  createHash('sha256').update(text).digest('hex');

function withoutTrailingSpaces(text: string): string {
  return text
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();
}

export async function fingerprint(
  content: ExtractedContent,
): Promise<SubmissionFingerprintData> {
  const slicer = new TimeSlicer();
  const files: FingerprintedFile[] = [];
  const perFile: Uint32Array[] = [];
  const tokensByKind = { CODE: 0, TEXT: 0 };

  for (const file of content.files) {
    if (slicer.isDue()) await slicer.pause();
    const { hashes: tokens } = tokenize(file);
    if (slicer.isDue()) await slicer.pause();
    const picked = winnow(tokens, winnowingFor(file.kind));
    const hashes = sortUnique(Uint32Array.from(picked, ({ hash }) => hash));
    tokensByKind[file.kind] += tokens.length;
    perFile.push(hashes);
    files.push({
      path: file.path,
      sha256: sha256(withoutTrailingSpaces(file.text)),
      tokens: tokens.length,
      hashCount: hashes.length,
    });
  }

  let isSampled = false;
  const all = sortUnique(concatHashes(perFile));
  if (all.length > MAX_FINGERPRINTS) {
    // The smallest hashes are a random pick, and the same pick in every submission, so
    // sampled ones can still be compared (see scoreStep)
    isSampled = true;
    const limit = all[MAX_FINGERPRINTS - 1];
    perFile.forEach((hashes, i) => {
      perFile[i] = hashes.subarray(0, countUpTo(hashes, limit));
      files[i].hashCount = perFile[i].length;
    });
  }

  const tokenCount = tokensByKind.CODE + tokensByKind.TEXT;
  const mainKind = tokensByKind.CODE >= tokensByKind.TEXT ? 'CODE' : 'TEXT';
  const fileHashes = files.map((file) => file.sha256).sort();
  return {
    kind: tokenCount === 0 ? 'BINARY' : mainKind,
    contentSha256:
      tokenCount === 0 ? content.binarySha256 : sha256(fileHashes.join('\n')),
    tokenCount,
    files,
    hashes: concatHashes(perFile),
    isSampled,
    isPartial: content.isPartial,
  };
}
