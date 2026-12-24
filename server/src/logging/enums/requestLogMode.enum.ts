/** Which API requests are saved to the request log. */
export enum RequestLogModeEnum {
  /** Requests that failed with a 5xx, logged an error, or were slow. */
  ERRORS = 'ERRORS',
  /** Every request. */
  ALL = 'ALL',
}
