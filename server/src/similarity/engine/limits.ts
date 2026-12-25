/**
 * Every limit that keeps similarity checks cheap, however big the uploads or the class.
 * docs/Similarity.md says what each one costs and how it was measured.
 */

/** Bump when tokenizing or fingerprinting changes, so stored fingerprints are made again. */
export const ENGINE_VERSION = 1;

// --- Reading a submission ---

/** Text files read from one submission; the rest are left out. */
export const MAX_FILES = 300;
/** A longer file is left out: nobody writes a megabyte of source by hand. */
export const MAX_FILE_BYTES = 1024 * 1024;
/** Text read from one submission in total. */
export const MAX_TOTAL_BYTES = 5 * 1024 * 1024;
/** Entries looked at in a zip's directory, which can list far more than it holds. */
export const MAX_ZIP_ENTRIES = 20_000;
export const MAX_ZIP_DIRECTORY_BYTES = 8 * 1024 * 1024;

// --- Fingerprints ---

/** Tokens per fingerprint, and how many neighbours each one is picked from. */
export const CODE_WINNOWING = { k: 16, w: 8 };
export const TEXT_WINNOWING = { k: 5, w: 4 };
/** Kept per submission (4 bytes each). About 90,000 tokens; longer work is sampled. */
export const MAX_FINGERPRINTS = 20_000;

// --- Comparing a step ---

export const DEFAULT_BOILERPLATE_PERCENT = 30;
export const DEFAULT_THRESHOLD_PERCENT = 70;
/**
 * Up to this many students sharing something never makes it starter code. Without it, two
 * students copying in a class of six would be a third of the class, and hide each other.
 */
export const MIN_BOILERPLATE_STUDENTS = 3;
/** Shared tokens below this say nothing: a few lines are bound to look alike. */
export const MIN_CODE_TOKENS = 60;
export const MIN_TEXT_TOKENS = 25;
/** An identical file only counts on its own when it has at least this many tokens. */
export const MIN_IDENTICAL_FILE_TOKENS = 100;
/** Strongest matches kept per student, so a step stores at most this many times its class. */
export const MAX_MATCHES_PER_STUDENT = 10;
/** Fingerprints compared in one scan; above this every submission is sampled. */
export const MAX_POSTINGS = 4_000_000;
/** Shared-fingerprint steps in one scan, which is what grows with the square of the class. */
export const MAX_PAIR_STEPS = 600_000_000;
/** Matches held in memory while scanning, before the weakest are dropped. */
export const MAX_CANDIDATE_PAIRS = 1_000_000;
/** One group holding more of the class than this means the threshold is too low. */
export const MAX_GROUP_SHARE = 0.6;
export const MIN_STUDENTS_FOR_GROUP_LIMIT = 10;
