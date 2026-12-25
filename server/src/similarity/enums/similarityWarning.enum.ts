/** Why a step's scan shows fewer matches than its settings ask for. */
export enum SimilarityWarningEnum {
  /** Most of the class was over the threshold, so a higher one was used. */
  THRESHOLD_RAISED = 'THRESHOLD_RAISED',
  /** Most of the class handed in the same thing, so nothing was flagged. */
  TOO_SIMILAR = 'TOO_SIMILAR',
}
