/**
 * Whether this server collects feedback about StepLadder. Off unless
 * USER_FEEDBACK_ENABLED=true, since it's for whoever develops StepLadder, not for schools
 * running their own copy.
 */
export function userFeedbackEnabled(): boolean {
  return process.env.USER_FEEDBACK_ENABLED === 'true';
}
