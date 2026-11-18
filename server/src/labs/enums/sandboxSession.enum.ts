export enum SandboxSessionStatusEnum {
  /** Its image is being found or built and its workspace laid out. */
  STARTING = 'STARTING',
  /** The container is up; terminals can attach. */
  READY = 'READY',
  ENDED = 'ENDED',
}

export enum SandboxSessionEndReasonEnum {
  /** The teacher ended it, or opened another one. */
  USER = 'USER',
  /** No input or actions for too long. */
  IDLE = 'IDLE',
  /** Open for the longest a session may last. */
  MAX_AGE = 'MAX_AGE',
  /** The container stopped (e.g. the grader ran out of time and it was killed). */
  CONTAINER_STOPPED = 'CONTAINER_STOPPED',
  /** It couldn't start. */
  ERROR = 'ERROR',
  /** The sandbox process restarted and lost it. */
  SERVER_RESTART = 'SERVER_RESTART',
}

/** A session ends after this long without shell input or actions. */
export const SANDBOX_IDLE_MINUTES = 15;
/** And after this long no matter what. */
export const SANDBOX_MAX_MINUTES = 60;
/** Docker label on every session container, so leftovers can be found and removed. */
export const SANDBOX_SESSION_LABEL = 'stepladder.sandbox-session';
