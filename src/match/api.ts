import { MODEL_VERSION, type MatchModel } from './model';
import { normalizeMatch, type RawMatch } from './normalize';

/**
 * OpenDota from the browser (it sends CORS headers for any origin). Limits
 * are per viewer IP (60 / minute, ~3000 / day without a key), so the site
 * itself spends nothing. Matches are cached in localStorage (last few).
 */
const API = 'https://api.opendota.com/api';
const CACHE_KEY = 'lp.matches';
/** Older keys, removed on the first read. */
const OLD_KEYS = ['lp.matches.v1'];
const CACHE_MAX = 6;

export type MatchErrorKind = 'notFound' | 'rateLimit' | 'network' | 'server';
export class MatchError extends Error {
  constructor(public kind: MatchErrorKind) { super(kind); }
}

type Cached = { at: number; v?: number; model: MatchModel };

/** Cached matches of the current model version only (an older shape would crash the slides). */
function readCache(): Record<string, Cached> {
  try {
    for (const k of OLD_KEYS) localStorage.removeItem(k);
    const all = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as Record<string, Cached>;
    return Object.fromEntries(Object.entries(all).filter(([, c]) => c?.v === MODEL_VERSION && c.model?.players?.length));
  } catch {
    return {};
  }
}

export function clearMatchCache() {
  try { for (const k of [CACHE_KEY, ...OLD_KEYS]) localStorage.removeItem(k); } catch { /* ignore */ }
}

function writeCache(model: MatchModel) {
  try {
    const all = readCache();
    all[model.id] = { at: Date.now(), v: MODEL_VERSION, model };
    const keep = Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, CACHE_MAX);
    localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(keep)));
  } catch { /* storage full or blocked: no cache */ }
}

export function cachedMatch(id: number): MatchModel | null {
  return readCache()[id]?.model ?? null;
}

/** Give up on a request after this long (OpenDota down = Cloudflare waits ~20 s). */
export const FETCH_TIMEOUT_MS = 15000;

/**
 * A failed request: offline → our network; online → OpenDota itself (when it is
 * down, Cloudflare's error page has no CORS header, so the browser only shows a
 * "CORS" failure and the status is unreadable).
 */
function failedKind(): MatchErrorKind {
  return typeof navigator !== 'undefined' && navigator.onLine === false ? 'network' : 'server';
}

function timeoutSignal(): AbortSignal | undefined {
  return typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(FETCH_TIMEOUT_MS) : undefined;
}

async function get<T>(path: string): Promise<T> {
  let res: Response;
  try { res = await fetch(`${API}${path}`, { signal: timeoutSignal() }); } catch { throw new MatchError(failedKind()); }
  if (res.status === 429) throw new MatchError('rateLimit');
  if (res.status === 404) throw new MatchError('notFound');
  if (!res.ok) throw new MatchError(res.status >= 500 ? 'server' : 'notFound');
  return res.json() as Promise<T>;
}

/**
 * The match, from cache when it is already parsed (a parsed match never
 * changes). An unparsed one is fetched again: it may have been parsed since.
 */
export async function fetchMatch(id: number, heroKeyOf: (heroId: number) => string | undefined, opts: { fresh?: boolean; noStale?: boolean } = {}): Promise<MatchModel> {
  const hit = cachedMatch(id);
  if (hit?.parsed && !opts.fresh) return hit;
  try {
    const raw = await get<RawMatch & { error?: string }>(`/matches/${id}`);
    if (!raw || raw.error || !raw.players?.length) throw new MatchError('notFound');
    const model = normalizeMatch(raw, heroKeyOf);
    writeCache(model);
    return model;
  } catch (e) {
    // over the limit or offline: an older copy is better than nothing
    if (hit && !opts.noStale && e instanceof MatchError && (e.kind === 'rateLimit' || e.kind === 'network' || e.kind === 'server')) return hit;
    throw e;
  }
}

/**
 * Ask OpenDota to download and parse the replay. Returns its job id when it
 * gives one (the queue can then be asked whether the job is still there).
 */
export async function requestParse(id: number): Promise<number | null> {
  let res: Response;
  try { res = await fetch(`${API}/request/${id}`, { method: 'POST', signal: timeoutSignal() }); } catch { throw new MatchError(failedKind()); }
  if (res.status === 429) throw new MatchError('rateLimit');
  if (!res.ok) throw new MatchError('server');
  try {
    const body = (await res.json()) as { job?: { jobId?: number } } | null;
    return typeof body?.job?.jobId === 'number' ? body.job.jobId : null;
  } catch {
    return null;
  }
}

/** Whether the parse job is still queued or running; null when the queue cannot say. */
export async function parseJobPending(jobId: number): Promise<boolean | null> {
  try {
    const res = await fetch(`${API}/request/${jobId}`, { signal: timeoutSignal() });
    if (!res.ok) return null;
    const body = (await res.json()) as unknown;
    return body != null && typeof body === 'object';
  } catch {
    return null;
  }
}

/** Pauses between polls while a parse runs (seconds); the last repeats. */
export const POLL_STEPS = [5, 10, 20, 30];
export const POLL_LIMIT_MS = 5 * 60 * 1000;
/** This many failed polls in a row: the service is down, stop waiting and say so. */
export const POLL_MAX_FAILURES = 3;
/** The job left the queue but the match is still not parsed this many polls in a row: the parse failed. */
export const POLL_MAX_DONE_UNPARSED = 2;

export function pollDelay(attempt: number): number {
  return POLL_STEPS[Math.min(attempt, POLL_STEPS.length - 1)] * 1000;
}

/** How a wait for a parse ended without a parsed match. */
export type ParseEnd = 'timeout' | 'failed';

/**
 * Wait for the parse: refetch with growing pauses until parsed. Never endless:
 * it ends at the time limit (`timeout`), when the parse job is gone and the
 * match is still unparsed (`failed`: the replay could not be parsed), or with a
 * MatchError('server' …) after a few failed requests in a row (the service is down).
 */
export async function waitForParse(
  id: number,
  heroKeyOf: (heroId: number) => string | undefined,
  signal: AbortSignal,
  onTick?: (attempt: number) => void,
  opts: { jobId?: number | null; now?: () => number; sleep?: (ms: number, signal: AbortSignal) => Promise<void>; jobPending?: (jobId: number) => Promise<boolean | null> } = {},
): Promise<MatchModel | ParseEnd | null> {
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? ((ms: number, sig: AbortSignal) => new Promise<void>((resolve) => {
    const t = window.setTimeout(resolve, ms);
    sig.addEventListener('abort', () => { window.clearTimeout(t); resolve(); }, { once: true });
  }));
  const jobPending = opts.jobPending ?? parseJobPending;
  const started = now();
  let failures = 0, doneUnparsed = 0;
  for (let attempt = 0; now() - started < POLL_LIMIT_MS; attempt++) {
    await sleep(pollDelay(attempt), signal);
    if (signal.aborted) return null;
    onTick?.(attempt);
    try {
      const m = await fetchMatch(id, heroKeyOf, { fresh: true, noStale: true });
      failures = 0;
      if (m.parsed) return m;
    } catch (e) {
      if (!(e instanceof MatchError) || e.kind === 'notFound') throw e;
      // one hiccup does not end the wait; a few in a row mean the service is down
      if (++failures >= POLL_MAX_FAILURES) throw new MatchError(e.kind === 'network' ? 'network' : 'server');
      continue;
    }
    if (opts.jobId != null) {
      const pending = await jobPending(opts.jobId);
      doneUnparsed = pending === false ? doneUnparsed + 1 : 0;
      if (doneUnparsed >= POLL_MAX_DONE_UNPARSED) return 'failed';
    }
  }
  return 'timeout';
}

/* Small OpenDota constants, kept for a week. */
async function constant<T>(name: string): Promise<T | null> {
  const key = `lp.const.${name}`;
  try {
    const c = JSON.parse(localStorage.getItem(key) ?? 'null') as { at: number; v: T } | null;
    if (c && Date.now() - c.at < 7 * 864e5) return c.v;
  } catch { /* ignore */ }
  try {
    const v = await get<T>(`/constants/${name}`);
    try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), v })); } catch { /* ignore */ }
    return v;
  } catch {
    return null;
  }
}

/** Item id → key for every item (the builds index only has the common ones). */
export const loadItemIds = () => constant<Record<string, string>>('item_ids');
/** Patch id → name ("7.42") and release date. */
export const loadPatches = () => constant<{ id: number; name: string; date: string }[]>('patch');
