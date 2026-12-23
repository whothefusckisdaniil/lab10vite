import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hit, ipKey, resetLocal } from '../_lib/rateLimit';
import { handle } from '../settings';
import type { Redis } from '../_lib/wrappedQueue';

beforeEach(() => resetLocal());
afterEach(() => vi.restoreAllMocks());

/** A Redis that runs the counting script: INCR, the window on the first hit, back [n, ttl] per key. */
function fakeRedis(): Redis & { calls: number } {
  const keys = new Map<string, { n: number; ttl: number }>();
  const r = (async (args: (string | number)[]) => {
    r.calls++;
    if (args[0] !== 'EVAL') throw new Error('unexpected');
    const nk = Number(args[2]);
    const ks = args.slice(3, 3 + nk).map(String);
    const ws = args.slice(3 + nk).map(Number);
    return ks.flatMap((k, i) => {
      const s = keys.get(k) ?? { n: 0, ttl: ws[i] };
      s.n++;
      keys.set(k, s);
      return [s.n, s.ttl];
    });
  }) as Redis & { calls: number };
  r.calls = 0;
  return r;
}

describe('rate limits', () => {
  it('lets max through in a window, then 429 until it ends', async () => {
    const rule = { key: 't:a', max: 3, windowS: 60 };
    for (let i = 0; i < 3; i++) expect((await hit([rule], null, 1_000)).ok).toBe(true);
    const v = await hit([rule], null, 11_000);
    expect(v).toMatchObject({ ok: false, retryAfter: 50 });
    expect((await hit([rule], null, 61_001)).ok).toBe(true); // a new window
  });

  it('counts in Redis so every instance shares it; one command for all rules', async () => {
    const redis = fakeRedis();
    const rules = [{ key: 'img:ip:x', max: 5, windowS: 60 }, { key: 'img:all', max: 2, windowS: 600 }];
    expect((await hit(rules, redis, 0)).ok).toBe(true);
    resetLocal(); // another instance: its memory is empty
    expect((await hit(rules, redis, 0)).ok).toBe(true);
    resetLocal();
    const v = await hit(rules, redis, 0);
    expect(v).toMatchObject({ ok: false, retryAfter: 600, rule: { key: 'img:all' } });
    expect(redis.calls).toBe(3);
  });

  it('a flood stops in memory without spending Redis; Redis down never blocks', async () => {
    const redis = fakeRedis();
    const rule = { key: 't:b', max: 1, windowS: 60 };
    await hit([rule], redis, 0);
    expect((await hit([rule], redis, 0)).ok).toBe(false);
    expect(redis.calls).toBe(1);
    const broken = (async () => { throw new Error('redis 500'); }) as Redis;
    expect((await hit([{ key: 't:c', max: 1, windowS: 60 }], broken, 0)).ok).toBe(true);
  });

  it('an address is kept only as a hash', () => {
    const k = ipKey(new Request('https://x/', { headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' } }));
    expect(k).not.toContain('203');
    expect(k).toBe(ipKey(new Request('https://x/', { headers: { 'x-forwarded-for': '203.0.113.7' } })));
  });

  it('settings: a signed-in script in a loop gets 429 before storage', async () => {
    const penv = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
    penv.SESSION_SECRET = 's'.repeat(40);
    const { signSession } = await import('../_lib/session');
    const token = await signSession(42, penv.SESSION_SECRET);
    const get = vi.fn(async () => null);
    const store = { get, set: async () => {}, delete: async () => {} };
    const req = () => new Request('https://lastpick.pro/api/settings', { headers: { cookie: `lp_session=${token}` } });
    let last = 0;
    for (let i = 0; i < 31; i++) last = (await handle(req(), store, null)).status;
    expect(last).toBe(429);
    expect(get).toHaveBeenCalledTimes(30);
  });
});
