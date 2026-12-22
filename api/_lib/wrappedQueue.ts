import { env } from './env.js';

/**
 * Fair use of one STRATZ token for everyone opening Wrapped at once.
 *
 * The token allows ~150 requests a minute and 1 500 an hour, and the weekly
 * hero builds spend ~1 100 of an hour once a week. Wrapped takes at most
 * QUEUE.perMinute pages a minute, and only QUEUE.heads players load at a
 * time; the others wait in line and see their place. A player's place is kept
 * while their page keeps asking (every few seconds); one that stops asking
 * (tab closed) leaves the line after QUEUE.staleMs.
 *
 * Upstash Redis keys:
 *   lp:wr:q:first   zset ticket → first ask (ms): the order of the line
 *   lp:wr:q:seen    zset ticket → last ask (ms): who is still there
 *   lp:wr:b:<min>   pages fetched in that minute (expires)
 *   lp:wr:ip:<ip>:<min>  pages one address asked for in that minute (expires)
 *   lp:wr:h:<account>:<page>  a page of history (cached)
 *   lp:wr:h:index   zset page key → when cached (ms): the oldest go first
 *
 * Storage stays small: a page (~86 KB) lives 2 hours (people rarely look at
 * their year twice), at most QUEUE.cacheMaxPages are kept (~130 MB, half of
 * the free Upstash plan) — past that the oldest are deleted first — and
 * every key expires by SEASON_END: after Wrapped is gone nothing is left.
 */

/** 20 Jan 2027 00:00 UTC: Wrapped is over, its data is gone from Redis. */
export const SEASON_END_S = Date.UTC(2027, 0, 20) / 1000;

export const QUEUE = {
  perMinute: 60,
  perIpMinute: 40,
  heads: 4,
  staleMs: 30_000,
  /** Seconds a waiting page waits before asking again. */
  waitS: 4,
  /** A full page never changes (oldest first): kept 2 h; the last one only 10 min. */
  fullPageTtlS: 2 * 3600,
  lastPageTtlS: 600,
  /** Pages kept at most; the oldest are deleted first. */
  cacheMaxPages: 1500,
};

export type Redis = (args: (string | number)[]) => Promise<unknown>;

export function redisCmd(url = env.redisUrl(), token = env.redisToken(), fetchImpl: typeof fetch = fetch): Redis | null {
  if (!url || !token) return null;
  return async (args) => {
    // a slow Redis must not hold the function: the caller then serves without the line and the cache
    const res = await fetchImpl(url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args), signal: AbortSignal.timeout(3_000) });
    if (!res.ok) throw new Error(`redis ${res.status}`);
    return ((await res.json()) as { result: unknown }).result;
  };
}

const FIRST = 'lp:wr:q:first';
const SEEN = 'lp:wr:q:seen';

/** Counts one more in a per-minute counter; true while within `limit`. */
async function within(redis: Redis, key: string, limit: number): Promise<boolean> {
  const n = Number(await redis(['INCR', key]));
  if (n === 1) await redis(['EXPIRE', key, 120]);
  return n <= limit;
}

export type Admission = { go: true } | { go: false; position: number; retryAfter: number };

/**
 * May this ticket fetch a page now? It joins the line on its first ask; the
 * first QUEUE.heads tickets of the line go, within the minute's budget.
 */
export async function admit(redis: Redis, ticket: string, ip: string, now = Date.now()): Promise<Admission> {
  const joined = Number(await redis(['ZADD', FIRST, 'NX', now, ticket]));
  await redis(['ZADD', SEEN, now, ticket]);
  // the line itself is gone with the season
  if (joined === 1) { await redis(['EXPIREAT', FIRST, SEASON_END_S]); await redis(['EXPIREAT', SEEN, SEASON_END_S]); }
  let rank = Number(await redis(['ZRANK', FIRST, ticket]));
  if (rank >= QUEUE.heads) {
    // people ahead who left: out of the line, then look again
    const gone = (await redis(['ZRANGEBYSCORE', SEEN, '-inf', now - QUEUE.staleMs])) as string[] | null;
    if (gone?.length) {
      await redis(['ZREM', FIRST, ...gone]);
      await redis(['ZREM', SEEN, ...gone]);
      rank = Number(await redis(['ZRANK', FIRST, ticket]));
    }
  }
  if (!(rank >= 0)) rank = 0;
  if (rank >= QUEUE.heads) return { go: false, position: rank - QUEUE.heads + 1, retryAfter: QUEUE.waitS };
  const minute = Math.floor(now / 60_000);
  if (!(await within(redis, `lp:wr:ip:${ip}:${minute}`, QUEUE.perIpMinute))) return { go: false, position: 1, retryAfter: 60 - Math.floor((now / 1000) % 60) };
  if (!(await within(redis, `lp:wr:b:${minute}`, QUEUE.perMinute))) return { go: false, position: 1, retryAfter: Math.max(2, 60 - Math.floor((now / 1000) % 60)) };
  return { go: true };
}

/** The ticket is done (its last page served): out of the line. */
export async function release(redis: Redis, ticket: string): Promise<void> {
  await redis(['ZREM', FIRST, ticket]);
  await redis(['ZREM', SEEN, ticket]);
}

export const pageKey = (accountId: number, page: number) => `lp:wr:h:${accountId}:${page}`;
const INDEX = 'lp:wr:h:index';

/** Seconds a page may live: its TTL, never past the end of the season. */
export const pageTtl = (full: boolean, nowS: number) => Math.max(1, Math.min(full ? QUEUE.fullPageTtlS : QUEUE.lastPageTtlS, Math.floor(SEASON_END_S - nowS)));

/** Caches a page; past QUEUE.cacheMaxPages the oldest pages are deleted. */
export async function cachePage(redis: Redis, key: string, value: string, full: boolean, now = Date.now()): Promise<void> {
  await redis(['SET', key, value, 'EX', pageTtl(full, now / 1000)]);
  await redis(['ZADD', INDEX, now, key]);
  const n = Number(await redis(['ZCARD', INDEX]));
  if (n === 1) await redis(['EXPIREAT', INDEX, SEASON_END_S]);
  if (n <= QUEUE.cacheMaxPages) return;
  // forget pages that already expired on their own, then delete the oldest
  await redis(['ZREMRANGEBYSCORE', INDEX, '-inf', now - QUEUE.fullPageTtlS * 1000]);
  const left = Number(await redis(['ZCARD', INDEX]));
  const extra = left - QUEUE.cacheMaxPages;
  if (extra <= 0) return;
  const oldest = (await redis(['ZRANGE', INDEX, 0, extra - 1])) as string[] | null;
  if (oldest?.length) await redis(['DEL', ...oldest]);
  await redis(['ZREMRANGEBYRANK', INDEX, 0, extra - 1]);
}
