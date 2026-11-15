/** Which part of a grading run failed. */
export enum GradingRunPhaseEnum {
  /** Building or finding the image from the config's setup and build commands. */
  SETUP = 'SETUP',
  /** Unzipping the submission and grader into the workspace. */
  PREPARE = 'PREPARE',
  /** Running the grader container. */
  RUN = 'RUN',
  /** Reading and validating out/out.json. */
  READ_OUTPUT = 'READ_OUTPUT',
}
