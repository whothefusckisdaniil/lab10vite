import { accountOf, json, sameOrigin } from './_lib/http.js';
import { cleanSettings, redisStore, type SettingsStore } from './_lib/store.js';
import { logError } from './_lib/log.js';
import { hit, LIMITS, tooMany } from './_lib/rateLimit.js';
import { redisCmd, type Redis } from './_lib/wrappedQueue.js';

/**
 * The signed-in player's synced settings (favourite heroes, roles).
 *   GET    → { settings } (null when nothing is stored yet)
 *   PUT    { favorites, roles, goals? } → stored, with the server time
 *          (no `goals`: the stored goals stay — an older page never wipes them)
 *   DELETE → everything stored for this account is removed
 */
export async function handle(req: Request, store: SettingsStore | null, limits: Redis | null = redisCmd()): Promise<Response> {
  try {
    return await serve(req, store, limits);
  } catch (e) {
    // storage failed or timed out: the app keeps the local copy and syncs later
    await logError('settings', e, req);
    return json({ error: 'storage failed' }, 503);
  }
}

async function serve(req: Request, store: SettingsStore | null, limits: Redis | null): Promise<Response> {
  const accountId = await accountOf(req, limits);
  if (accountId == null) return json({ error: 'signed out' }, 401);
  // the app syncs a few times a session; a script in a loop stops here, before storage
  const v = await hit([{ key: `settings:${accountId}`, ...LIMITS.settingsPerAccount }], limits);
  if (!v.ok) return tooMany(v.retryAfter);
  if (!store) return json({ error: 'storage is not configured' }, 503);
  if (req.method === 'GET') return json({ settings: await store.get(accountId) });
  if (!sameOrigin(req)) return json({ error: 'forbidden' }, 403);
  if (req.method === 'DELETE') { await store.delete(accountId); return json({ ok: true }); }
  if (req.method === 'PUT') {
    let body: unknown;
    try { body = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
    if (JSON.stringify(body).length > 64_000) return json({ error: 'too large' }, 413);
    const s = cleanSettings({ ...(body as object), updatedAt: Date.now() });
    if (!s) return json({ error: 'bad settings' }, 400);
    if (!s.goals) { const old = await store.get(accountId); if (old?.goals) s.goals = old.goals; }
    await store.set(accountId, s);
    return json({ settings: s });
  }
  return json({ error: 'method' }, 405);
}

export const GET = (req: Request) => handle(req, redisStore());
export const PUT = (req: Request) => handle(req, redisStore());
export const DELETE = (req: Request) => handle(req, redisStore());
