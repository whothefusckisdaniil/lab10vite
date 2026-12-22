/**
 * fetch for the Midway of Madness jobs: every request has a timeout, and a
 * network error, a 5xx or a 429 is tried again after a pause (Retry-After
 * when the server gives one). One hiccup of raw.githubusercontent.com, the
 * game's CDN or OpenDota used to fail the whole twice-daily run, and a request
 * that never answered held it until the workflow's limit killed it.
 * Any other answer (200, 404…) is returned as it is, for the caller to judge.
 */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const RETRY_PAUSES = [2_000, 5_000, 15_000];

/** Pause before try i+1: the server's Retry-After (seconds, at most a minute), else the schedule. */
export function retryPause(i, res, pauses = RETRY_PAUSES) {
  const after = Number(res?.headers?.get?.('retry-after'));
  if (Number.isFinite(after) && after > 0) return Math.min(after, 60) * 1000;
  return pauses[Math.min(i, pauses.length - 1)];
}

export const retryable = (status) => status === 429 || status >= 500;

export async function fetchRetry(url, init = {}, { tries = RETRY_PAUSES.length + 1, timeoutMs = 30_000, pauses = RETRY_PAUSES, fetchImpl = fetch, wait = sleep } = {}) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
      if (!retryable(res.status) || i + 1 >= tries) return res;
      last = new Error(`${res.status} ${url}`);
      await wait(retryPause(i, res, pauses));
    } catch (e) {
      last = e;
      if (i + 1 >= tries) break;
      await wait(retryPause(i, null, pauses));
    }
  }
  throw new Error(`no answer from ${url} after ${tries} tries: ${last?.message ?? last}`);
}
