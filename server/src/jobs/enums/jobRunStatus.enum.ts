/** Where one run of a platform job is. */
export enum JobRunStatusEnum {
  RUNNING = 'RUNNING',
  SUCCEEDED = 'SUCCEEDED',
  /** It threw, or its process stopped before it finished. */
  FAILED = 'FAILED',
}
