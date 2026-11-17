/** What a playground sample hands the grader, like a step's submission type. */
export enum LabSampleKindEnum {
  /** A zip of code, unpacked into the student folder. */
  ZIP = 'ZIP',
  /** One file, kept as uploaded. */
  FILE = 'FILE',
  /** A text answer, written to the config's text answer file. */
  TEXT = 'TEXT',
}
