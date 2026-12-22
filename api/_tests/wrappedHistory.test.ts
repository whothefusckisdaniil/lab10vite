import { describe, expect, it } from 'vitest';
import { fetchHistoryPage, historyQuery, toHistoryRows } from '../_lib/stratzHistory';
import { admit, cachePage, pageTtl, QUEUE, release, SEASON_END_S, type Redis } from '../_lib/wrappedQueue';
import { handle, HISTORY_FROM, HISTORY_TO } from '../wrapped-history';

/** Just the Redis commands the line and the cache use, in memory. */
function fakeRedis() {
  const kv = new Map<string, string>();
  const z = new Map<string, Map<string, number>>();
  const zs = (k: string) => z.get(k) ?? z.set(k, new Map()).get(k)!;
  const sorted = (k: string) => [...zs(k)].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
  const calls: string[] = [];
  const expireAt = new Map<string, number>();
  const redis: Redis = async ([cmd, key, ...rest]) => {
    calls.push(String(cmd));
    const k = String(key);
    switch (cmd) {
      case 'GET': return kv.get(k) ?? null;
      case 'SET': kv.set(k, String(rest[0])); return 'OK';
      case 'INCR': { const n = Number(kv.get(k) ?? 0) + 1; kv.set(k, String(n)); return n; }
      case 'EXPIRE': return 1;
      case 'EXPIREAT': expireAt.set(k, Number(rest[0])); return 1;
      case 'DEL': for (const x of [k, ...rest]) kv.delete(String(x)); return 1;
      case 'ZCARD': return zs(k).size;
      case 'ZRANGE': return sorted(k).slice(Number(rest[0]), Number(rest[1]) + 1).map(([m]) => m);
      case 'ZREMRANGEBYRANK': { const drop = sorted(k).slice(Number(rest[0]), Number(rest[1]) + 1); for (const [m] of drop) zs(k).delete(m); return drop.length; }
      case 'ZREMRANGEBYSCORE': { const max = Number(rest[1]); const drop = sorted(k).filter(([, sc]) => sc <= max); for (const [m] of drop) zs(k).delete(m); return drop.length; }
      case 'ZADD': {
        const nx = rest[0] === 'NX';
        const [score, member] = nx ? rest.slice(1) : rest;
        const had = zs(k).has(String(member));
        if (!(nx && had)) zs(k).set(String(member), Number(score));
        return had ? 0 : 1;
      }
      case 'ZRANK': { const i = sorted(k).findIndex(([m]) => m === String(rest[0])); return i < 0 ? null : i; }
      case 'ZRANGEBYSCORE': { const max = Number(rest[1]); return sorted(k).filter(([, s]) => s <= max).map(([m]) => m); }
      case 'ZREM': for (const m of rest) zs(k).delete(String(m)); return rest.length;
      default: throw new Error(`unexpected ${cmd}`);
    }
  };
  return { redis, kv, calls, z: zs, expireAt };
}

const ME = 1001;
const player = (id: number | null, slot: number, extra: Record<string, unknown> = {}) => ({
  steamAccountId: id, steamAccount: { isAnonymous: false }, heroId: 10 + slot % 128, playerSlot: slot, isRadiant: slot < 128, partyId: null,
  kills: 5, deaths: 3, assists: 7, goldPerMinute: 500.4, experiencePerMinute: 600, numLastHits: 200, numDenies: 10,
  heroDamage: 20000, towerDamage: 3000, heroHealing: 0, item0Id: 1, item1Id: 2, item2Id: 0, item3Id: 0, item4Id: 0, item5Id: 0, neutral0Id: 300,
  stats: { actionsPerMinute: [100, 200] }, ...extra,
});
/** A STRATZ match as it comes over the wire (loosely typed on purpose). */
const match = (id: number, players: unknown[], extra: Record<string, unknown> = {}) => ({
  id, startDateTime: 1770000000 + id, durationSeconds: 2400, gameMode: 'ALL_PICK_RANKED', lobbyType: 'RANKED', didRadiantWin: true, players, ...extra,
}) as never;

describe('STRATZ history → OpenDota-shaped rows', () => {
  it('maps the player, the mode and lobby ids, the party, APM and everyone in the match', () => {
    const ps = [
      player(ME, 0, { partyId: 7 }), player(2, 1, { partyId: 7 }), player(3, 2), player(4, 3), player(5, 4),
      player(6, 128), player(7, 129, { steamAccount: { isAnonymous: true } }), player(null, 130), player(9, 131), player(10, 132),
    ];
    const [r] = toHistoryRows(ME, [match(1, ps)]);
    expect(r).toMatchObject({
      match_id: 1, start_time: 1770000001, duration: 2400, player_slot: 0, radiant_win: true, game_mode: 22, lobby_type: 7,
      hero_id: 10, kills: 5, gold_per_min: 500, item_0: 1, item_neutral: 300, party_size: 2, actions_per_min: 150,
    });
    const heroes = r.heroes as Record<string, { hero_id: number; account_id: number | null }>;
    expect(Object.keys(heroes)).toHaveLength(10);
    expect(heroes['128']).toEqual({ hero_id: 10, account_id: 6 });
    // players who hide their data keep no id
    expect(heroes['129'].account_id).toBeNull();
    expect(heroes['130'].account_id).toBeNull();
  });

  it('solo without a party id; Turbo is 23; an unknown lobby never counts; matches without the player are skipped', () => {
    const rows = toHistoryRows(ME, [
      match(1, [player(ME, 130)], { gameMode: 'TURBO', lobbyType: 'UNRANKED' }),
      match(2, [player(ME, 0)], { lobbyType: 'SOMETHING_NEW' }),
      match(3, [player(5, 0)]),
      null,
    ]);
    expect(rows.map((r) => [r.match_id, r.game_mode, r.lobby_type, r.party_size, r.player_slot])).toEqual([[1, 23, 0, 1, 130], [2, 22, -1, 1, 0]]);
  });

  it('asks only for played modes and lobbies of the period, oldest first, 100 per page', () => {
    const q = historyQuery(ME, HISTORY_FROM, HISTORY_TO, 3);
    expect(q).toContain(`startDateTime: ${HISTORY_FROM}, endDateTime: ${HISTORY_TO}`);
    expect(q).toContain('gameModeIds: [1,2,3,4,5,16,22,23], lobbyTypeIds: [0,2,5,6,7,9], orderBy: ASC, take: 100, skip: 300');
    expect(q).toContain('isAnonymous');
  });
});

describe('the line: a few load at a time, the rest wait their turn', () => {
  it(`the first ${QUEUE.heads} go; the next ones see their place; a finished one lets the next in`, async () => {
    const { redis } = fakeRedis();
    const now = 1_000_000;
    const ts = Array.from({ length: QUEUE.heads + 2 }, (_, i) => `t${i}`);
    const res = [];
    for (const [i, t] of ts.entries()) res.push(await admit(redis, t, `ip${i}`, now + i));
    expect(res.slice(0, QUEUE.heads).every((a) => a.go)).toBe(true);
    expect(res.slice(QUEUE.heads)).toEqual([{ go: false, position: 1, retryAfter: QUEUE.waitS }, { go: false, position: 2, retryAfter: QUEUE.waitS }]);
    await release(redis, 't0');
    expect(await admit(redis, `t${QUEUE.heads}`, 'ipx', now + 100)).toEqual({ go: true });
  });

  it('who stopped asking (closed the tab) leaves the line', async () => {
    const { redis } = fakeRedis();
    for (let i = 0; i < QUEUE.heads; i++) await admit(redis, `t${i}`, `ip${i}`, 0);
    expect((await admit(redis, 'late', 'ipl', 1000)).go).toBe(false);
    // the first ones never ask again; "late" keeps asking
    expect(await admit(redis, 'late', 'ipl', QUEUE.staleMs + 5000)).toEqual({ go: true });
  });

  it('the minute budget: past it, wait for the next minute', async () => {
    const { redis } = fakeRedis();
    const now = 60_000 * 100 + 15_000; // 15 s into a minute
    for (let i = 0; i < QUEUE.perMinute; i++) expect((await admit(redis, 'a', `ip${i}`, now)).go).toBe(true);
    expect(await admit(redis, 'a', 'ipz', now)).toEqual({ go: false, position: 1, retryAfter: 45 });
    expect((await admit(redis, 'a', 'ipz', now + 60_000)).go).toBe(true);
  });
});

describe('GET /api/wrapped-history', () => {
  const url = (q: string) => new Request(`https://lastpick.pro/api/wrapped-history?${q}`);
  const page = (full: boolean) => async () => ({ ok: true as const, rows: [{ match_id: 1, start_time: 2 }], full, hidden: false });

  it('rejects bad input; without a token says unavailable (the page then uses OpenDota only)', async () => {
    const deps = { token: 'x', redis: null, fetchPage: page(true) };
    expect((await handle(url('account=abc&page=0&ticket=abcdefgh'), deps)).status).toBe(400);
    expect((await handle(url('account=5&page=-1&ticket=abcdefgh'), deps)).status).toBe(400);
    expect((await handle(url('account=5&page=0&ticket=x'), deps)).status).toBe(400);
    const r = await handle(url('account=5&page=0&ticket=abcdefgh'), { ...deps, token: '' });
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ unavailable: true });
  });

  it('serves a page, caches it, and the same page again costs no STRATZ request', async () => {
    const { redis, kv } = fakeRedis();
    let asked = 0;
    const fetchPage = async () => { asked++; return { ok: true as const, rows: [{ match_id: 1, start_time: 2 }], full: true, hidden: false }; };
    const a = await handle(url('account=5&page=0&ticket=abcdefgh'), { token: 'x', redis, fetchPage });
    expect(await a.json()).toEqual({ rows: [{ match_id: 1, start_time: 2 }], full: true });
    expect(kv.has('lp:wr:h:5:0')).toBe(true);
    const b = await handle(url('account=5&page=0&ticket=other123'), { token: 'x', redis, fetchPage });
    expect(await b.json()).toEqual({ rows: [{ match_id: 1, start_time: 2 }], full: true });
    expect(asked).toBe(1);
  });

  it('STRATZ busy → wait and ask again; failed → 502; a hidden player → nothing', async () => {
    const busy = await handle(url('account=5&page=0&ticket=abcdefgh'), { token: 'x', redis: null, fetchPage: async () => ({ ok: false as const, busy: true, error: 'http 429' }) });
    expect(busy.status).toBe(429);
    expect(await busy.json()).toEqual({ queue: 1, retryAfter: 10 });
    const bad = await handle(url('account=5&page=0&ticket=abcdefgh'), { token: 'x', redis: null, fetchPage: async () => ({ ok: false as const, busy: false, error: 'http 400' }) });
    expect(bad.status).toBe(502);
    const hidden = await handle(url('account=5&page=0&ticket=abcdefgh'), { token: 'x', redis: null, fetchPage: async () => ({ ok: true as const, rows: [], full: false, hidden: true }) });
    expect(await hidden.json()).toEqual({ rows: [], full: false, hidden: true });
  });

  it('in line → 429 with the place; Redis failing → still served', async () => {
    const { redis } = fakeRedis();
    for (let i = 0; i < QUEUE.heads; i++) await admit(redis, `head${i}aaaa`, `ip${i}`, Date.now());
    const r = await handle(url('account=5&page=0&ticket=waiting1'), { token: 'x', redis, fetchPage: page(true) });
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ queue: 1, retryAfter: QUEUE.waitS });
    const broken: Redis = async () => { throw new Error('down'); };
    expect((await handle(url('account=5&page=0&ticket=abcdefgh'), { token: 'x', redis: broken, fetchPage: page(true) })).status).toBe(200);
  });
});

describe('Upstash stays small and is empty after the season', () => {
  it('past the cap the oldest pages are deleted first', async () => {
    const { redis, kv, z } = fakeRedis();
    const cap = QUEUE.cacheMaxPages;
    QUEUE.cacheMaxPages = 3;
    try {
      for (let i = 0; i < 5; i++) await cachePage(redis, `lp:wr:h:1:${i}`, 'x', true, 1_000_000 + i);
      expect([...kv.keys()].sort()).toEqual(['lp:wr:h:1:2', 'lp:wr:h:1:3', 'lp:wr:h:1:4']);
      expect(z('lp:wr:h:index').size).toBe(3);
    } finally { QUEUE.cacheMaxPages = cap; }
  });

  it('every key is gone by 20 January 2027: page TTLs, the index and the line', async () => {
    const { redis, expireAt } = fakeRedis();
    const now = Date.UTC(2026, 11, 20) * 1;
    await cachePage(redis, 'lp:wr:h:1:0', 'x', true, now);
    await admit(redis, 'ticket12345', 'ip', now);
    expect(expireAt.get('lp:wr:h:index')).toBe(SEASON_END_S);
    expect(expireAt.get('lp:wr:q:first')).toBe(SEASON_END_S);
    expect(expireAt.get('lp:wr:q:seen')).toBe(SEASON_END_S);
    expect(pageTtl(true, now / 1000)).toBe(QUEUE.fullPageTtlS);
    expect(pageTtl(true, SEASON_END_S - 100)).toBe(100); // never past the end
  });

  it('after the season the endpoint answers "unavailable" and touches nothing', async () => {
    const { redis, calls } = fakeRedis();
    const r = await handle(new Request('https://lastpick.pro/api/wrapped-history?account=5&page=0&ticket=abcdefgh'), { token: 'x', redis, fetchPage: async () => { throw new Error('no'); }, now: SEASON_END_S * 1000 });
    expect(r.status).toBe(503);
    expect(calls).toEqual([]);
  });
});

describe('a slow STRATZ does not hold the function', () => {
  /** A fetch that never answers until its signal gives up. */
  const hanging = ((_: unknown, init?: RequestInit) => new Promise((_res, rej) => {
    init?.signal?.addEventListener('abort', () => rej(init.signal!.reason));
  })) as unknown as typeof fetch;

  it('no answer in time → busy "timeout" (the page asks again), quickly', async () => {
    const t0 = Date.now();
    const r = await fetchHistoryPage('tok', 1, 0, 1, 0, hanging, 50);
    expect(r).toEqual({ ok: false, busy: true, error: 'timeout' });
    expect(Date.now() - t0).toBeLessThan(2000);
  });

  it('a body that stops half-way is a timeout too', async () => {
    const slowBody = (async (_: unknown, init?: RequestInit) => new Response(new ReadableStream({
      start(c) { c.enqueue(new TextEncoder().encode('{"data":')); init?.signal?.addEventListener('abort', () => c.error(init.signal!.reason)); },
    }), { status: 200 })) as unknown as typeof fetch;
    expect(await fetchHistoryPage('tok', 1, 0, 1, 0, slowBody, 50)).toEqual({ ok: false, busy: true, error: 'timeout' });
  });

  it('a network failure is still "network"', async () => {
    const down = (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch;
    expect(await fetchHistoryPage('tok', 1, 0, 1, 0, down, 50)).toEqual({ ok: false, busy: true, error: 'network' });
  });

  it('the function answers "wait 10 s" on a timeout', async () => {
    const req = new Request('https://x/api/wrapped-history?account=5&page=0&ticket=abcdefgh12');
    const res = await handle(req, { token: 't', redis: null, now: HISTORY_FROM * 1000 + 1000, fetchPage: async () => ({ ok: false, busy: true, error: 'timeout' }) });
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ queue: 1, retryAfter: 10 });
  });
});
