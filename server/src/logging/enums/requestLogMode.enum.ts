/** Which API requests are saved to the request log. */
export enum RequestLogModeEnum {
  /** Requests that failed with a 5xx, logged an error, or that the client gave up on after a long wait. */
  ERRORS = 'ERRORS',
  /** Every request. */
  ALL = 'ALL',
}
