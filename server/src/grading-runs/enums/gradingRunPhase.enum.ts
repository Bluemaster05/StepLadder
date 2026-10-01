/** Which part of a grading run failed. */
export enum GradingRunPhaseEnum {
  /** Unzipping the submission and grader into the workspace. */
  PREPARE = 'PREPARE',
  /** Running the grader container. */
  RUN = 'RUN',
  /** Reading and validating out/out.json. */
  READ_OUTPUT = 'READ_OUTPUT',
}
