/**
 * A grading failure whose message is safe to store on the submission and show
 * to students, teachers and TAs. Anything else thrown during grading is
 * recorded with a generic reason so internal details don't leak.
 */
export class GradingError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'GradingError';
  }
}

export function toGradingErrorReason(err: unknown): string {
  if (err instanceof GradingError) {
    return err.message;
  }
  return 'An unexpected error occurred while grading';
}
