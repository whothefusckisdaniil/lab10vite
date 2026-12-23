import { SESSION_DAYS } from './session.js';
import { redisCmd, type Redis } from './wrappedQueue.js';

/**
 * "Sign out on all devices": the moment (s) it was asked, per account, in
 * Redis for as long as a cookie lives. A cookie issued before it is no
 * session. Read at most once a minute per instance; Redis down: cookies keep
 * working (a storage blink must not sign everyone out).
 */

const key = (accountId: number) => `lp:sess:since:${accountId}`;
const CACHE_MS = 60_000;
const cache = new Map<number, { since: number; at: number }>();

/** Cookies of this account issued before this moment (s) are void; 0 when none. */
export async function revokedBefore(accountId: number, redis: Redis | null = redisCmd(), now = Date.now()): Promise<number> {
  const c = cache.get(accountId);
  if (c && now - c.at < CACHE_MS) return c.since;
  if (!redis) return 0;
  try {
    const since = Number(await redis(['GET', key(accountId)])) || 0;
    if (cache.size > 5000) cache.clear();
    cache.set(accountId, { since, at: now });
    return since;
  } catch {
    return c?.since ?? 0;
  }
}

/** Every cookie of this account issued until now is void. Throws when it could not be stored. */
export async function revokeAll(accountId: number, redis: Redis, nowSec = Math.floor(Date.now() / 1000)): Promise<void> {
  // this second's cookies too: void is "issued before since"
  const since = nowSec + 1;
  await redis(['SET', key(accountId), since, 'EX', SESSION_DAYS * 86400]);
  cache.set(accountId, { since, at: Date.now() });
}

/** For tests. */
export const resetRevokeCache = () => cache.clear();
