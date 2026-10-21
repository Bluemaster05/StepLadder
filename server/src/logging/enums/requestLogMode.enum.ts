/** Which API requests are saved to the request log. */
export enum RequestLogModeEnum {
  /** Requests that failed with a 5xx, logged an error while they ran, or that the client abandoned. */
  ERRORS = 'ERRORS',
  /** Every request. */
  ALL = 'ALL',
}
