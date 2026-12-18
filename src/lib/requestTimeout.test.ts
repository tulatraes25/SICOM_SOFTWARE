import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequestTimeoutError, withRequestTimeout } from './requestTimeout';

afterEach(() => { vi.useRealTimers(); });

describe('withRequestTimeout', () => {
  it('resolves a timely response', async () => {
    const answer = await withRequestTimeout(Promise.resolve('done'), 1000, 'Sin respuesta');
    expect(answer).toBe('done');
  });

  it('preserves an immediate network error', async () => {
    await expect(withRequestTimeout(Promise.reject(new Error('Red desconectada')), 1000, 'Sin respuesta'))
      .rejects.toThrow('Red desconectada');
  });

  it('stops the spinner even when the network request never returns', async () => {
    vi.useFakeTimers();
    const stalled = new Promise<string>(() => {});
    const response = withRequestTimeout(stalled, 1500, 'Reintentá con una señal mejor');
    const assertion = expect(response).rejects.toBeInstanceOf(RequestTimeoutError);
    await vi.advanceTimersByTimeAsync(1500);
    await assertion;
  });

  it('ignores a late successful response after timeout', async () => {
    vi.useFakeTimers();
    let lateResolve!: (value: string) => void;
    const slow = new Promise<string>(resolve => { lateResolve = resolve; });
    const response = withRequestTimeout(slow, 500, 'Tiempo agotado');
    const assertion = expect(response).rejects.toThrow('Tiempo agotado');
    await vi.advanceTimersByTimeAsync(500);
    await assertion;
    lateResolve('late');
    await Promise.resolve();
  });
});
