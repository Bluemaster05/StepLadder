// The kind lives in the grading core, which builds the images
export { GraderImageKindEnum } from '@stepladder/grading-core';

export enum GraderImageBuildStatusEnum {
  QUEUED = 'QUEUED',
  BUILDING = 'BUILDING',
  READY = 'READY',
  FAILED = 'FAILED',
}
