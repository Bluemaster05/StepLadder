import { SubmissionTypeEnum } from '../../submission-type/enums/SubmissionType.enum';

export interface GradingJobData {
  type: SubmissionTypeEnum;
  content: string; //either text content or file path depending on type.
  instructorCodeName: string; //code provided by instructor for grading.
  submissionId: number;
  // The GradingRun this job records into. Missing on jobs queued before runs existed.
  runId?: number;
  // X-Request-Id of the API request that queued it, so the worker's logs link back to it
  requestId?: string;
  // When the job first waited for its grader image to be built (ms since epoch)
  imageWaitSince?: number;
  /** When the job first waited for the step's grader to pass its check. */
  checkWaitSince?: number;
}
