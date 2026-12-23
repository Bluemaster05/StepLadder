/** A successful API reply. Tests only fill in the fields the code under test reads. */
export function ok<T>(data: unknown) {
  return { success: true as const, data: data as NonNullable<T>, error: null };
}

/** A failed API reply with the server's message. */
export function failed(message: string) {
  return { success: false as const, data: null, error: { message, code: '500' } };
}

/** A promise the test settles, to look at the screen while a request is going. */
export function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
