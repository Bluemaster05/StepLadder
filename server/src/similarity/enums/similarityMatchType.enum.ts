/** Why two submissions were flagged. */
export enum SimilarityMatchTypeEnum {
  /** Everything in them is the same. */
  EXACT_MATCH = 'EXACT_MATCH',
  /** One whole file is the same, however different the rest is. */
  IDENTICAL_FILE = 'IDENTICAL_FILE',
  CODE_SIMILARITY = 'CODE_SIMILARITY',
  TEXT_SIMILARITY = 'TEXT_SIMILARITY',
  /** Course staff flagged it; no scan found it. */
  MANUAL = 'MANUAL',
}
