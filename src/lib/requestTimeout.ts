/** Bound UI waits so a stalled mobile request cannot leave the login spinner forever.
 * The underlying request may still finish; callers must ignore stale results. */
export class RequestTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RequestTimeoutError';
  }
}

export function withRequestTimeout<T>(
  operation: PromiseLike<T>,
  timeoutMs: number,
  message: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let finished = false;
    const timeout = setTimeout(() => {
      if (finished) return;
      finished = true;
      reject(new RequestTimeoutError(message));
    }, timeoutMs);

    Promise.resolve(operation).then(
      value => {
        if (finished) return;
        finished = true;
        clearTimeout(timeout);
        resolve(value);
      },
      error => {
        if (finished) return;
        finished = true;
        clearTimeout(timeout);
        reject(error);
      },
    );
  });
}
