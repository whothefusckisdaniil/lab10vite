import { env } from './_lib/env.js';
import { json } from './_lib/http.js';
import { fetchHistoryPage, type HistoryRow, type StratzPage } from './_lib/stratzHistory.js';
import { logError } from './_lib/log.js';
import { admit, cachePage, pageKey, redisCmd, release, SEASON_END_S, type Redis } from './_lib/wrappedQueue.js';

/**
 * GET /api/wrapped-history?account=<id>&page=<n>&ticket=<random>
 *
 * One page (100 matches, oldest first) of the player's 2026 matches from
 * STRATZ — what OpenDota is missing (see _lib/stratzHistory.ts). The page
 * asks again until `full` is false.
 *
 *   200 { rows, full }               the page (rows in OpenDota's shape)
 *   200 { rows: [], hidden: true }   the player hides their data: nothing
 *   429 { queue, retryAfter }        wait: `queue` players ahead, ask again in `retryAfter` s
 *   503 { unavailable: true }        not set up here (no token), or Wrapped is over: OpenDota only
 *   502 { error }                    STRATZ failed: OpenDota only
 *
 * The token stays here; pages are cached in Redis, so the same player again
 * costs nothing. Without Redis there is no line and no cache — every ask
 * goes to STRATZ (fine for a preview deployment).
 */

/** Wrapped 2026: from the first New Year (UTC+14) to the last one (UTC−12). */
export const HISTORY_FROM = Date.UTC(2026, 0, 1) / 1000 - 14 * 3600;
export const HISTORY_TO = Date.UTC(2027, 0, 1) / 1000 + 12 * 3600;
const MAX_PAGE = 60;

/** The caller's address, only as a short hash (a per-minute limit key that expires). */
function ipKey(req: Request): string {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
  let h = 2166136261;
  for (let i = 0; i < ip.length; i++) h = Math.imul(h ^ ip.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

interface Deps {
  token: string;
  redis: Redis | null;
  fetchPage: (token: string, accountId: number, from: number, to: number, page: number) => Promise<StratzPage>;
  now?: number;
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method !== 'GET') return json({ error: 'method' }, 405);
  const q = new URL(req.url).searchParams;
  const accountId = Number(q.get('account'));
  const page = Number(q.get('page') ?? '0');
  const ticket = q.get('ticket') ?? '';
  if (!Number.isInteger(accountId) || accountId <= 0 || accountId >= 2 ** 32) return json({ error: 'account' }, 400);
  if (!Number.isInteger(page) || page < 0 || page > MAX_PAGE) return json({ error: 'page' }, 400);
  if (!/^[a-z0-9]{8,40}$/i.test(ticket)) return json({ error: 'ticket' }, 400);
  if (!deps.token || (deps.now ?? Date.now()) / 1000 >= SEASON_END_S) return json({ unavailable: true }, 503);

  const { redis } = deps;
  const key = pageKey(accountId, page);
  if (redis) {
    try {
      const hit = await redis(['GET', key]);
      if (typeof hit === 'string') {
        const cached = JSON.parse(hit) as { rows: HistoryRow[]; full: boolean; hidden?: boolean };
        if (!cached.full) await release(redis, ticket);
        return json(cached);
      }
      const a = await admit(redis, ticket, ipKey(req), deps.now);
      if (!a.go) return json({ queue: a.position, retryAfter: a.retryAfter }, 429);
    } catch (e) {
      // Redis down: no line, no cache — still serve
      await logError('wrapped-history redis', e, req);
    }
  }

  const res = await deps.fetchPage(deps.token, accountId, HISTORY_FROM, HISTORY_TO, page);
  if (!res.ok) {
    if (res.busy) {
      // a slow STRATZ (no answer in 8 s) is "wait and ask again", and it shows in Vercel's logs
      if (res.error === 'timeout') console.warn('wrapped-history: STRATZ timeout');
      return json({ queue: 1, retryAfter: 10 }, 429);
    }
    // the reason is a status / kind only (no token, no response text): Vercel's logs, Telegram, and here
    await logError('wrapped-history STRATZ', new Error(`STRATZ ${res.error}`), req);
    return json({ error: 'upstream', reason: res.error }, 502);
  }
  const body = res.hidden ? { rows: [], full: false, hidden: true } : { rows: res.rows, full: res.full };
  if (redis) {
    try {
      await cachePage(redis, key, JSON.stringify(body), body.full, deps.now);
      if (!body.full) await release(redis, ticket);
    } catch (e) { await logError('wrapped-history cache', e, req); /* cache is optional */ }
  }
  return json(body);
}

export const GET = (req: Request) => handle(req, { token: env.stratzToken(), redis: redisCmd(), fetchPage: (t, a, f, to, p) => fetchHistoryPage(t, a, f, to, p) });
