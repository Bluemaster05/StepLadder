/**
 * Network access for the grading container. Student code runs in the same container as
 * the grader, so anything other than NONE gives the student's code that access too.
 * An enum so in-between options (e.g. only package registries) can be added later.
 */
export enum NetworkAccessEnum {
  NONE = 'NONE',
  FULL = 'FULL',
}
