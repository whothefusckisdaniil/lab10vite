import { env } from './_lib/env.js';
import { json } from './_lib/http.js';
import { hit, ipKey, LIMITS, tooMany } from './_lib/rateLimit.js';

/** The last PING, kept 30 s by this instance: a burst of checks is one Redis command. */
let pinged: { at: number; ok: boolean } | null = null;
const PING_TTL_MS = 30_000;

/**
 * Is sign-in and sync set up on this deployment? Booleans only — no values,
 * no secrets. Storage is checked with a PING.
 */
export async function GET(req: Request): Promise<Response> {
  const v = await hit([{ key: `health:ip:${ipKey(req)}`, ...LIMITS.healthPerIp }], null);
  if (!v.ok) return tooMany(v.retryAfter);
  const session = env.sessionSecret().length >= 32;
  const url = env.redisUrl();
  const token = env.redisToken();
  let storage = false;
  if (url && token && pinged && Date.now() - pinged.at < PING_TTL_MS) storage = pinged.ok;
  else if (url && token) {
    try {
      const res = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(['PING']), signal: AbortSignal.timeout(3_000) });
      storage = res.ok && ((await res.json()) as { result?: unknown }).result === 'PONG';
    } catch { storage = false; }
    pinged = { at: Date.now(), ok: storage };
  }
  return json({ session, storageConfigured: !!(url && token), storage, stratz: env.stratzToken().length > 0, siteUrl: env.siteUrl() });
}
