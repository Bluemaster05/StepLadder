// Config defaults live in the grading core, which the desktop grader app shares
export {
  APPROVED_GRADER_IMAGES,
  BUILT_IN_GRADER_CONFIG,
  DEFAULT_BUILD_LIMITS,
  DEFAULT_PLATFORM_LIMITS,
} from '@stepladder/grading-core';

/** A new step's upload limit; the teacher can change it, up to the platform maximum. */
export const DEFAULT_STEP_MAX_UPLOAD_MB = 50;
