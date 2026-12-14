import type { WrappedMatchRow } from './stats';

/**
 * The player's full year from our server (api/wrapped-history.ts → STRATZ):
 * what OpenDota is missing for players it does not track. Pages of 100
 * matches, oldest first; while the server is busy the page waits in line and
 * says where it stands.
 *
 * Progress is honest: the share of the year (up to now) the loaded matches
 * reach — matches come oldest first, so the last one's date says how far.
 */

export type HistoryEvent =
  /** `share` 0..1 of the year covered, `loaded` matches so far. */
  | { kind: 'progress'; share: number; loaded: number }
  /** In line: `position` players ahead (≥ 1). */
  | { kind: 'queue'; position: number };

/**
 * `full`: every page; `hidden`: the player hides their data; `unavailable`:
 * this deployment has no history server; `failed`: it broke; `skipped`:
 * stopped before the end (the pages so far still count).
 */
export type HistoryStatus = 'full' | 'hidden' | 'unavailable' | 'failed' | 'skipped';

export interface HistoryInput {
  accountId: number;
  /** The year's period, unix seconds (to = the latest end; capped at now). */
  from: number;
  to: number;
  nowSec: number;
  onEvent?: (e: HistoryEvent) => void;
  /** Aborted = stop (a new load replaced this one); the pages so far come back. */
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

const MAX_PAGES = 60;
const RETRIES = 3;

/** One page request may take this long; then it counts as a failure (retried, then given up). */
export const PAGE_TIMEOUT_MS = 30_000;

/** `run` with a signal that aborts on the caller's signal or after `ms`. */
async function withTimeout<T>(ms: number, outer: AbortSignal | undefined, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  const t = setTimeout(stop, ms);
  outer?.addEventListener('abort', stop, { once: true });
  try {
    return await run(ctl.signal);
  } finally {
    clearTimeout(t);
    outer?.removeEventListener('abort', stop);
  }
}

const wait = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve) => {
  if (signal?.aborted) return resolve();
  const t = setTimeout(done, ms);
  function done() { clearTimeout(t); signal?.removeEventListener('abort', done); resolve(); }
  signal?.addEventListener('abort', done, { once: true });
});

export const newTicket = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 20);

export async function loadFullHistory(input: HistoryInput): Promise<{ status: HistoryStatus; rows: WrappedMatchRow[] }> {
  const { accountId, from, signal } = input;
  const fetchImpl = input.fetchImpl ?? fetch;
  const sleep = input.sleep ?? wait;
  const until = Math.max(from + 1, Math.min(input.to, input.nowSec));
  const ticket = newTicket();
  const rows: WrappedMatchRow[] = [];
  let failures = 0;
  input.onEvent?.({ kind: 'progress', share: 0, loaded: 0 });

  for (let page = 0; page < MAX_PAGES;) {
    if (signal?.aborted) return { status: 'skipped', rows };
    let res: Response;
    try {
      res = await withTimeout(PAGE_TIMEOUT_MS, signal, (sig) => fetchImpl(`/api/wrapped-history?account=${accountId}&page=${page}&ticket=${ticket}`, { signal: sig }));
    } catch {
      if (signal?.aborted) return { status: 'skipped', rows };
      if (++failures > RETRIES) return { status: 'failed', rows };
      await sleep(2000 * failures, signal);
      continue;
    }
    // no history server here (503 by design; 404 or a page instead of JSON: a
    // deployment without it, the dev server) — OpenDota alone, no retries
    if (res.status === 503 || res.status === 404 || (res.ok && !/json/i.test(res.headers.get('content-type') ?? ''))) return { status: 'unavailable', rows };
    if (res.status === 429) {
      let body: { queue?: number; retryAfter?: number } = {};
      try { body = await res.json(); } catch { /* keep defaults */ }
      input.onEvent?.({ kind: 'queue', position: Math.max(1, Math.round(body.queue ?? 1)) });
      await sleep(Math.min(60, Math.max(2, body.retryAfter ?? 5)) * 1000, signal);
      continue;
    }
    let body: { rows?: WrappedMatchRow[]; full?: boolean; hidden?: boolean };
    try {
      if (!res.ok) throw new Error(String(res.status));
      body = await res.json();
    } catch {
      if (signal?.aborted) return { status: 'skipped', rows };
      if (++failures > RETRIES) return { status: 'failed', rows };
      await sleep(2000 * failures, signal);
      continue;
    }
    failures = 0;
    if (body.hidden) return { status: 'hidden', rows: [] };
    const got = Array.isArray(body.rows) ? body.rows : [];
    rows.push(...got);
    const last = got.length ? got[got.length - 1].start_time : null;
    const share = !body.full ? 1 : last != null ? Math.min(0.99, Math.max(0, (last - from) / (until - from))) : 0;
    input.onEvent?.({ kind: 'progress', share, loaded: rows.length });
    if (!body.full) return { status: 'full', rows };
    page++;
  }
  return { status: 'full', rows };
}
