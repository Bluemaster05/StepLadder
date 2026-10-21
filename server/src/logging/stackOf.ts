/** A thrown value as the stack argument of logger.error(message, stack). */
export function stackOf(err: unknown): string {
  if (err instanceof Error) return err.stack ?? err.message;
  return String(err);
}
