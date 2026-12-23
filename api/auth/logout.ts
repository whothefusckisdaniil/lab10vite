import { accountOf, clearCookie, json, sameOrigin } from '../_lib/http.js';
import { logError } from '../_lib/log.js';
import { hit, tooMany } from '../_lib/rateLimit.js';
import { revokeAll } from '../_lib/revoke.js';
import { redisCmd, type Redis } from '../_lib/wrappedQueue.js';

/**
 * POST              → this browser signed out (its cookie removed)
 * POST ?all=1       → every device signed in with this account signed out:
 *                     each cookie issued until now stops being a session
 *                     (503 when storage is not there: nothing could be revoked)
 */
export async function handle(req: Request, redis: Redis | null): Promise<Response> {
  if (!sameOrigin(req)) return json({ error: 'forbidden' }, 403);
  if (new URL(req.url).searchParams.get('all') !== '1') return json({ ok: true }, 200, { 'Set-Cookie': clearCookie() });
  const accountId = await accountOf(req, redis);
  if (accountId == null) return json({ error: 'signed out' }, 401, { 'Set-Cookie': clearCookie() });
  if (!redis) return json({ error: 'storage is not configured' }, 503);
  const v = await hit([{ key: `logout-all:${accountId}`, max: 5, windowS: 600 }], redis);
  if (!v.ok) return tooMany(v.retryAfter);
  try {
    await revokeAll(accountId, redis);
  } catch (e) {
    await logError('sign out everywhere', e, req);
    return json({ error: 'storage failed' }, 503);
  }
  return json({ ok: true }, 200, { 'Set-Cookie': clearCookie() });
}

export const POST = (req: Request) => handle(req, redisCmd());
