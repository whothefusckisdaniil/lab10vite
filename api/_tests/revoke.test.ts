import { beforeEach, describe, expect, it } from 'vitest';
import { handle as logout } from '../auth/logout';
import { handle as settings } from '../settings';
import { GET as me } from '../me';
import { signSession } from '../_lib/session';
import { resetRevokeCache } from '../_lib/revoke';
import { resetLocal } from '../_lib/rateLimit';
import type { Redis } from '../_lib/wrappedQueue';

const SITE = 'https://lastpick.pro';
const penv = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
penv.SESSION_SECRET = 'x'.repeat(40);
penv.SITE_URL = SITE;

/** A Redis with GET / SET … EX / the rate-limit EVAL. */
function fakeRedis(): Redis & { keys: Map<string, string> } {
  const keys = new Map<string, string>();
  const r = (async (args: (string | number)[]) => {
    if (args[0] === 'GET') return keys.get(String(args[1])) ?? null;
    if (args[0] === 'SET') { keys.set(String(args[1]), String(args[2])); return 'OK'; }
    if (args[0] === 'EVAL') return [1, 60];
    throw new Error(`unexpected ${args[0]}`);
  }) as Redis & { keys: Map<string, string> };
  r.keys = keys;
  return r;
}

const req = (path: string, token: string, method = 'GET') =>
  new Request(`${SITE}${path}`, { method, headers: { cookie: `lp_session=${token}`, origin: SITE, host: 'lastpick.pro' } });

beforeEach(() => { resetRevokeCache(); resetLocal(); });

describe('sign out on all devices', () => {
  it('voids every cookie issued until then, on every device; a new sign-in works', async () => {
    const redis = fakeRedis();
    const store = { get: async () => null, set: async () => {}, delete: async () => {} };
    const past = Math.floor(Date.now() / 1000) - 3600;
    const phone = await signSession(7, penv.SESSION_SECRET!, past);
    const laptop = await signSession(7, penv.SESSION_SECRET!, past + 10);
    expect((await settings(req('/api/settings', phone), store, redis)).status).toBe(200);

    const out = await logout(req('/api/auth/logout?all=1', laptop, 'POST'), redis);
    expect(out.status).toBe(200);
    expect(out.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(redis.keys.get('lp:sess:since:7')).toBeTruthy();

    resetRevokeCache(); // another instance
    expect((await settings(req('/api/settings', phone), store, redis)).status).toBe(401);
    // a fresh sign-in after it is a session again
    const fresh = await signSession(7, penv.SESSION_SECRET!, Math.floor(Date.now() / 1000) + 5);
    expect((await settings(req('/api/settings', fresh), store, redis)).status).toBe(200);
    // another account is untouched
    expect((await settings(req('/api/settings', await signSession(8, penv.SESSION_SECRET!, past)), store, redis)).status).toBe(200);
  });

  it('a cookie from before "issued at" existed counts from its expiry', async () => {
    const redis = fakeRedis();
    const store = { get: async () => null, set: async () => {}, delete: async () => {} };
    const nowS = Math.floor(Date.now() / 1000);
    const b64 = (s: string) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    // the old shape { a, e }, signed the old way
    const payload = b64(JSON.stringify({ a: 9, e: nowS + 100 * 86400 }));
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(penv.SESSION_SECRET!), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = b64(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload)))));
    const old = `${payload}.${sig}`;
    expect((await settings(req('/api/settings', old), store, redis)).status).toBe(200);
    await logout(req('/api/auth/logout?all=1', old, 'POST'), redis);
    expect((await settings(req('/api/settings', old), store, redis)).status).toBe(401);
  });

  it('needs our page, a session and storage; Redis down keeps cookies working', async () => {
    const token = await signSession(7, penv.SESSION_SECRET!);
    const foreign = new Request(`${SITE}/api/auth/logout?all=1`, { method: 'POST', headers: { cookie: `lp_session=${token}`, origin: 'https://evil.example' } });
    expect((await logout(foreign, fakeRedis())).status).toBe(403);
    expect((await logout(req('/api/auth/logout?all=1', 'bad', 'POST'), fakeRedis())).status).toBe(401);
    expect((await logout(req('/api/auth/logout?all=1', token, 'POST'), null)).status).toBe(503);
    const broken = (async () => { throw new Error('redis 500'); }) as Redis;
    const store = { get: async () => null, set: async () => {}, delete: async () => {} };
    expect((await settings(req('/api/settings', token), store, broken)).status).not.toBe(401);
  });

  it('/api/me clears a cookie that is no session any more', async () => {
    const r = await me(req('/api/me', 'garbage'));
    expect(await r.json()).toMatchObject({ signedIn: false });
    expect(r.headers.get('set-cookie')).toContain('Max-Age=0');
    const none = await me(new Request(`${SITE}/api/me`));
    expect(none.headers.get('set-cookie')).toBeNull();
  });
});

describe('synced goals', () => {
  it('stored with the settings, only valid fields; a page without goals never wipes them', async () => {
    const { cleanGoals } = await import('../_lib/store');
    const data = new Map<number, unknown>();
    const store = { get: async (id: number) => (data.get(id) ?? null) as never, set: async (id: number, s: unknown) => void data.set(id, s), delete: async () => {} };
    const token = await signSession(7, penv.SESSION_SECRET!);
    const put = (body: unknown) => settings(new Request(`${SITE}/api/settings`, { method: 'PUT', headers: { cookie: `lp_session=${token}`, origin: SITE, host: 'lastpick.pro', 'content-type': 'application/json' }, body: JSON.stringify(body) }), store, null);
    const g = { id: 'g1', accountId: 7, heroId: 1, gameMode: 22, metric: 'gpm', lowerIsBetter: false, baseline: { value: 500, sample: 10 }, sourceMatchId: 5, createdAt: 1, status: 'active', evil: '<script>' };
    expect((await put({ favorites: [1], roles: [], goals: { active: g, past: [] } })).status).toBe(200);
    const saved = data.get(7) as { goals: { active: Record<string, unknown> } };
    expect(saved.goals.active.id).toBe('g1');
    expect(saved.goals.active).not.toHaveProperty('evil');
    // an older page: favourites only
    expect((await put({ favorites: [2], roles: [] })).status).toBe(200);
    expect((data.get(7) as { goals: unknown; favorites: number[] }).goals).toEqual(saved.goals);
    expect(cleanGoals({ active: { ...g, metric: 'nope' }, past: [] })).toEqual({ active: null, past: [] });
    expect(cleanGoals('x')).toBeNull();
  });
});
