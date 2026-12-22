import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs helper
import { fetchRetry, retryPause } from './net.mjs';

const res = (status: number, headers: Record<string, string> = {}) => ({ status, ok: status >= 200 && status < 300, headers: new Headers(headers) });
const noWait = async () => {};

describe('Midway of Madness network requests', () => {
  it('tries again after a 5xx and a network error, then returns the answer', async () => {
    const answers: (() => unknown)[] = [() => res(502), () => { throw new TypeError('fetch failed'); }, () => res(200)];
    let calls = 0;
    const r = await fetchRetry('u', {}, { fetchImpl: async () => answers[calls++](), wait: noWait });
    expect(r.status).toBe(200);
    expect(calls).toBe(3);
  });

  it('a 404 is an answer, not a hiccup: returned at once', async () => {
    let calls = 0;
    const r = await fetchRetry('u', {}, { fetchImpl: async () => { calls++; return res(404); }, wait: noWait });
    expect(r.status).toBe(404);
    expect(calls).toBe(1);
  });

  it('gives up after the last try with the reason', async () => {
    await expect(fetchRetry('u', {}, { tries: 2, fetchImpl: async () => { throw new TypeError('fetch failed'); }, wait: noWait })).rejects.toThrow(/no answer from u after 2 tries: fetch failed/);
  });

  it('every request has a timeout', async () => {
    let signal: AbortSignal | undefined;
    await fetchRetry('u', {}, { fetchImpl: async (_: string, init: RequestInit) => { signal = init.signal ?? undefined; return res(200); }, wait: noWait });
    expect(signal).toBeInstanceOf(AbortSignal);
  });

  it('waits as long as Retry-After asks, at most a minute', () => {
    expect(retryPause(0, res(429, { 'retry-after': '7' }))).toBe(7000);
    expect(retryPause(0, res(429, { 'retry-after': '3600' }))).toBe(60_000);
    expect(retryPause(5, null)).toBe(15_000);
  });
});
