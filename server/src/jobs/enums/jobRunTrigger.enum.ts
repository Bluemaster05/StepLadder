/** What started a run of a platform job. */
export enum JobRunTriggerEnum {
  /** Its schedule came due. */
  SCHEDULED = 'SCHEDULED',
  /** A platform admin pressed Run now. */
  MANUAL = 'MANUAL',
}
