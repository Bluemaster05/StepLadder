/** What an isolated run's student container can reach (see submissions/gradingPair.ts). */
export enum StudentNetworkEnum {
  NONE = 'NONE',
  /** The grader container's network, so both have the same localhost. */
  GRADER = 'GRADER',
}
