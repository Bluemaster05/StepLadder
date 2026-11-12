/** Which layer an image build makes. */
export enum GraderImageKindEnum {
  /** The platform image plus the config's setup command. */
  SETUP = 'SETUP',
  /** A setup (or platform) image plus one grader zip, unpacked and built. */
  GRADER = 'GRADER',
}

export enum GraderImageBuildStatusEnum {
  QUEUED = 'QUEUED',
  BUILDING = 'BUILDING',
  READY = 'READY',
  FAILED = 'FAILED',
}
