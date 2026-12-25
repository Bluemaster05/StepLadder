/** What students see of a published assignment until its open date. */
export enum BeforeOpenEnum {
  /** Nothing: it isn't in their lists and its page isn't found. */
  HIDE_ASSIGNMENT = 'HIDE_ASSIGNMENT',
  /** The title, due date, instructions and its own attachments, but none of the steps. */
  HIDE_STEPS = 'HIDE_STEPS',
}
