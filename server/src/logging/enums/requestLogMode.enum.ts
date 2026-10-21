/** Which API requests are saved to the request log. */
export enum RequestLogModeEnum {
  /** Requests that failed with a 5xx, or that logged an error while they ran. */
  ERRORS = 'ERRORS',
  /** Every request. */
  ALL = 'ALL',
}
