/**
 * Event name dispatched when any submission has been graded or updated.
 */
export const SUBMISSION_GRADED_EVENT = 'submission-graded';
export const SUBMISSION_GRADED_STORAGE_KEY = 'last_submission_graded_at';

/**
 * Dispatches a DOM event and writes to localStorage so all open assignment dashboards
 * (both in the current window and across browser tabs) immediately update
 * their needs-grading badge counts.
 */
export function notifySubmissionGraded(subId?: number): void {
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent(SUBMISSION_GRADED_EVENT, { detail: { submissionId: subId } })
      );
      localStorage.setItem(SUBMISSION_GRADED_STORAGE_KEY, Date.now().toString());
    } catch {
      // Ignore if localStorage is disabled or restricted
    }
  }
}

