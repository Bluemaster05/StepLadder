/** A queued playground run. The run row holds everything else. */
export interface LabRunJobData {
  runId: number;
  /** Set while the job waits for its grader image to build. */
  imageWaitSince?: number;
  requestId?: string;
}

export const LAB_RUNS_QUEUE = 'lab-runs';
