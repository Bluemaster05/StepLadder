/** Which process wrote a log entry. */
export enum LogSourceEnum {
  API = 'API',
  WORKER = 'WORKER',
  /** The sandbox process: grading playground runs and shells. */
  SANDBOX = 'SANDBOX',
}
