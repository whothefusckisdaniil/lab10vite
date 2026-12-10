import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cachedWrapped, clearWrappedCache, loadWrappedData, requestDays, WRAPPED_MATCH_FIELDS, WRAPPED_RAW_TTL_MS, WRAPPED_TTL_MS, WrappedError, wrappedUrls } from './api';
import type { WrappedMatchRow } from './stats';

/* Anonymised fixtures: made-up ids and players. */
const ME = 1000;
const NOW = Date.UTC(2026, 11, 8, 12); // 8 Dec 2026
const at = (month: number, day: number, hour = 12) => Date.UTC(2026, month, day, hour) / 1000;
let nextId = 1;
const row = (start: number, win: boolean, over: Partial<WrappedMatchRow> = {}): WrappedMatchRow => ({
  match_id: nextId++, start_time: start, player_slot: 0, radiant_win: win, hero_id: 1, duration: 2400,
  game_mode: 22, lobby_type: 7, kills: 5, deaths: 5, assists: 10, gold_per_min: 500, ...over,
});
const PROFILE = { profile: { account_id: ME, personaname: 'Player', avatarfull: 'a.png', fh_unavailable: false }, rank_tier: 54 };

type Route = { status?: number; body?: unknown; raw?: string; throws?: boolean };
let routes: Record<string, Route>;
let calls: string[];
const store = new Map<string, string>();

/** The route for the path, query ignored (longest key first). */
function respond(url: string): Response {
  const path = url.replace('https://api.opendota.com/api', '');
  calls.push(path);
  const key = Object.keys(routes).sort((a, b) => b.length - a.length).find((k) => path === k || path.startsWith(`${k}?`));
  const r = key ? routes[key] : { status: 404, body: {} };
  if (r.throws) throw new TypeError('Failed to fetch');
  return new Response(r.raw ?? JSON.stringify(r.body ?? null), { status: r.status ?? 200, headers: { 'Content-Type': 'application/json' } });
}

beforeEach(() => {
  store.clear();
  clearWrappedCache();
  calls = [];
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
  });
  routes = {
    // no history server unless a test sets one
    '/api/wrapped-history': { status: 503, body: { unavailable: true } },
    [`/players/${ME}`]: { body: PROFILE },
    [`/players/${ME}/matches`]: { body: [row(at(0, 10), true), row(at(5, 1), false), row(at(6, 1), true, { game_mode: 23, lobby_type: 0 })] },
    [`/players/${ME}/ratings`]: { body: [{ time: '2025-12-01T00:00:00Z', rank_tier: 45 }, { time: '2026-03-01T00:00:00Z', rank_tier: 52 }] },
  };
  vi.stubGlobal('fetch', async (url: string) => respond(url));
});
afterEach(() => vi.unstubAllGlobals());

const load = (over: Partial<Parameters<typeof loadWrappedData>[0]> = {}) => loadWrappedData({ accountId: ME, year: 2026, now: NOW, ...over });

describe('wrapped loader: requests', () => {
  it('asks from the earliest New Year (UTC+14) to now, every field projected, both modes in one response', () => {
    // 8 Dec 2026 12:00 UTC back to 31 Dec 2025 10:00 UTC: 342.08 days → 343
    expect(requestDays(2026, NOW / 1000)).toBe(343);
    const u = wrappedUrls(ME, 343);
    expect(u.profile).toBe(`/players/${ME}`);
    expect(u.ratings).toBe(`/players/${ME}/ratings`);
    const q = new URLSearchParams(u.matches.split('?')[1]);
    expect(u.matches.startsWith(`/players/${ME}/matches?`)).toBe(true);
    expect(q.get('date')).toBe('343');
    expect(q.get('significant')).toBe('0');
    expect(q.has('game_mode')).toBe(false);
    expect(q.getAll('project')).toEqual([...WRAPPED_MATCH_FIELDS]);
    for (const f of ['match_id', 'start_time', 'player_slot', 'radiant_win', 'game_mode', 'lobby_type', 'item_0', 'item_5', 'heroes', 'version']) expect(q.getAll('project')).toContain(f);
  });

  it('three requests, no /peers /heroes /totals /counts /wardmap', async () => {
    await load();
    expect(calls.map((c) => c.split('?')[0]).sort()).toEqual(['/api/wrapped-history', `/players/${ME}`, `/players/${ME}/matches`, `/players/${ME}/ratings`]);
  });

  it('a future year is refused without a request', async () => {
    await expect(load({ year: 2027 })).rejects.toMatchObject({ kind: 'closed' });
    expect(calls).toEqual([]);
  });
});

describe('wrapped loader: data into wrappedStats', () => {
  it('normal and Turbo from the same rows; the second mode costs no request', async () => {
    const normal = await load();
    expect(normal.stats.totals).toMatchObject({ matches: 2, wins: 1, losses: 1 });
    expect(normal.stats.completeness.dropped.otherMode).toBe(1);
    expect(normal.source.received).toBe(3);
    const n = calls.length;
    const turbo = await load({ mode: 'turbo' });
    expect(turbo.stats.totals).toMatchObject({ matches: 1, wins: 1 });
    expect(turbo.stats.rank).toBeNull();
    expect(turbo.source.endpoints.ratings).toBe('skipped');
    expect(calls.length).toBe(n);
  });

  it('the year is cut in the chosen time zone', async () => {
    routes[`/players/${ME}/matches`] = { body: [
      row(Date.UTC(2025, 11, 31, 22) / 1000, true), // 1 Jan 01:00 in Moscow, 31 Dec in UTC
      row(Date.UTC(2026, 0, 1, 1) / 1000, true), // 1 Jan in both
    ] };
    const msk = await load({ timeZone: 'Europe/Moscow' });
    const utc = await load({ timeZone: 'UTC' });
    expect(msk.stats.totals.matches).toBe(2);
    expect(utc.stats.totals.matches).toBe(1);
    expect(msk.stats.period.from).toBe(Date.UTC(2025, 11, 31, 21) / 1000);
    expect(msk.key).toBe(`${ME}:2026:Europe/Moscow:normal`);
    expect(calls.filter((c) => c.includes('/matches')).length).toBe(1);
  });

  it('rank from ratings inside the year only; player and request info', async () => {
    const d = await load();
    expect(d.stats.rank).toEqual({ first: 52, last: 52, peak: 52, points: 1 });
    expect(d.player).toEqual({ accountId: ME, name: 'Player', avatar: 'a.png', rankTier: 54, hidden: false });
    expect(d.source.request).toEqual({ days: 343, from: NOW / 1000 - 343 * 86400, to: NOW / 1000 });
    expect(d.source.sample).toEqual({ first: at(0, 10), last: at(6, 1) });
    expect(d.stats.completeness.periodOngoing).toBe(true);
    expect(d.stats.completeness.history).toBe('opendota');
  });

  it('names for the teammate and rival shown, one small request each', async () => {
    const heroes = { 0: { account_id: ME, hero_id: 1 }, 1: { account_id: 2001, hero_id: 2 }, 128: { account_id: 2002, hero_id: 3 } };
    routes[`/players/${ME}/matches`] = { body: Array.from({ length: 6 }, (_, i) => row(at(2, 1 + i), true, { heroes })) };
    routes['/players/2001'] = { body: { profile: { personaname: 'Mate', avatarfull: null } } };
    routes['/players/2002'] = { status: 500 };
    const d = await load();
    expect(d.stats.social).toMatchObject({ source: 'matches', frequentTeammate: { accountId: 2001, games: 6 }, rival: { accountId: 2002 } });
    expect(d.people).toEqual({ 2001: { name: 'Mate', avatar: null } });
    expect(d.source.endpoints.people).toBe('server');
  });
});

describe('wrapped loader: failures', () => {
  it('HTTP 429 on the required data: an error, or the stored copy marked stale', async () => {
    routes[`/players/${ME}/matches`] = { status: 429 };
    await expect(load()).rejects.toMatchObject({ kind: 'rateLimit' });

    routes[`/players/${ME}/matches`] = { body: [row(at(1, 1), true)] };
    await load();
    routes[`/players/${ME}/matches`] = { status: 429 };
    const stale = await load({ now: NOW + WRAPPED_TTL_MS + 1 });
    expect(stale.stale).toBe(true);
    expect(stale.stats.totals.matches).toBe(1);
  });

  it('a failed optional endpoint leaves its part out, the rest is built', async () => {
    routes[`/players/${ME}/ratings`] = { status: 429 };
    const d = await load();
    expect(d.stats.rank).toBeNull();
    expect(d.source.endpoints).toMatchObject({ profile: 'ok', matches: 'ok', ratings: 'rateLimit' });
    expect(d.stats.totals.matches).toBe(2);
  });

  it('network errors and broken JSON', async () => {
    routes[`/players/${ME}/matches`] = { throws: true };
    await expect(load()).rejects.toBeInstanceOf(WrappedError);
    routes[`/players/${ME}/matches`] = { raw: '{"oops' };
    await expect(load()).rejects.toMatchObject({ kind: 'badResponse' });
    routes[`/players/${ME}/matches`] = { body: { error: 'something' } }; // not a list
    await expect(load()).rejects.toMatchObject({ kind: 'badResponse' });
    routes[`/players/${ME}/matches`] = { body: [row(at(1, 1), true)] };
    routes[`/players/${ME}/ratings`] = { raw: 'not json' };
    expect((await load()).source.endpoints.ratings).toBe('badResponse');
  });

  it('an unknown player: notFound, never a stale copy', async () => {
    routes[`/players/${ME}`] = { body: { profile: null } };
    await expect(load()).rejects.toMatchObject({ kind: 'notFound' });
    routes[`/players/${ME}`] = { status: 404 };
    await expect(load()).rejects.toMatchObject({ kind: 'notFound' });
  });

  it('empty history: zeros for counts, nulls for the rest, status "empty"', async () => {
    routes[`/players/${ME}/matches`] = { body: [] };
    const d = await load();
    expect(d.source.endpoints.matches).toBe('empty');
    expect(d.source.sample).toBeNull();
    expect(d.stats.totals).toMatchObject({ matches: 0, winrate: null });
    expect(d.stats.heroes.main).toBeNull();
  });

  it('hidden profile: built from what OpenDota has, history marked hidden', async () => {
    routes[`/players/${ME}`] = { body: { ...PROFILE, profile: { ...PROFILE.profile, fh_unavailable: true } } };
    const d = await load();
    expect(d.player.hidden).toBe(true);
    expect(d.stats.completeness).toMatchObject({ history: 'hidden', streaksVerified: false });
  });

  it('partial response (broken rows, missing fields): history partial, missing values not zeros', async () => {
    routes[`/players/${ME}/matches`] = { body: [row(at(1, 1), true), null, { match_id: 77 }, { ...row(at(1, 2), true), gold_per_min: undefined, radiant_win: undefined }] };
    const d = await load();
    expect(d.stats.completeness.dropped.invalid).toBe(2);
    expect(d.stats.completeness.history).toBe('partial');
    expect(d.stats.totals).toMatchObject({ matches: 2, wins: 1, unknown: 1 });
    expect(d.stats.style.gpm).toEqual({ value: 500, n: 1 });
  });
});

describe('wrapped loader: caching', () => {
  it('stores only the computed result, per player, year, zone and mode', async () => {
    routes[`/players/${ME}/matches`] = { body: Array.from({ length: 500 }, (_, i) => row(at(0, 1) + i * 3600, i % 2 === 0)) };
    await load({ timeZone: 'Europe/Moscow' });
    await load({ timeZone: 'Europe/Moscow', mode: 'turbo' });
    const saved = JSON.parse(store.get('lp.wrapped')!);
    expect(Object.keys(saved).sort()).toEqual([`${ME}:2026:Europe/Moscow:normal`, `${ME}:2026:Europe/Moscow:turbo`]);
    expect(store.get('lp.wrapped')!).not.toContain('"match_id"');
    expect(store.get('lp.wrapped')!.length).toBeLessThan(20000);
    expect(cachedWrapped(ME, 2026, 'Europe/Moscow', 'turbo')?.stats.mode).toBe('turbo');
  });

  it('fresh copy from storage without requests; `fresh` refetches', async () => {
    await load();
    const n = calls.length;
    const again = await load({ now: NOW + 60_000 });
    expect(again.stale).toBe(false);
    expect(calls.length).toBe(n);
    await load({ now: NOW + 120_000, fresh: true });
    expect(calls.filter((c) => c.includes('/matches')).length).toBe(2);
  });

  it('raw rows live in memory for a while: another zone after the stored one expires still costs no matches request', async () => {
    await load();
    await load({ timeZone: 'Asia/Tokyo', now: NOW + WRAPPED_RAW_TTL_MS - 1000 });
    expect(calls.filter((c) => c.includes('/matches')).length).toBe(1);
    await load({ timeZone: 'Asia/Seoul', now: NOW + WRAPPED_RAW_TTL_MS + 1000 });
    expect(calls.filter((c) => c.includes('/matches')).length).toBe(2);
  });

  it('two loads at once share one request', async () => {
    await Promise.all([load(), load({ mode: 'turbo' })]);
    expect(calls.filter((c) => c.includes('/matches')).length).toBe(1);
  });
});

describe('wrapped loader: the full year from the history server', () => {
  const hist = (rows: Partial<WrappedMatchRow>[], extra: Record<string, unknown> = {}) => ({ body: { rows, full: false, ...extra } });

  it('adds the matches OpenDota is missing; a match both have counts once (the fuller row)', async () => {
    const od = routes[`/players/${ME}/matches`].body as WrappedMatchRow[];
    routes['/api/wrapped-history'] = hist([
      { ...od[0], kills: 99, version: undefined }, // also on OpenDota
      row(at(2, 3), true), row(at(3, 4), true), row(at(4, 5), false), // OpenDota never saw these
    ]);
    const d = await load({ mode: 'all' });
    expect(d.source.history).toBe('full');
    expect(d.stats.totals).toMatchObject({ matches: 6, wins: 4, losses: 2 });
    expect(d.stats.completeness.history).toBe('opendota');
  });

  it('a hidden profile: the history server is not asked', async () => {
    routes[`/players/${ME}`] = { body: { ...PROFILE, profile: { ...PROFILE.profile, fh_unavailable: true } } };
    const d = await load();
    expect(calls.some((c) => c.startsWith('/api/wrapped-history'))).toBe(false);
    expect(d.source.history).toBe('hidden');
  });

  it('stopped before the end: shown with what came, marked partial, not saved — the next load tries again', async () => {
    routes['/api/wrapped-history'] = { status: 429, body: { queue: 5, retryAfter: 2 } };
    const ctl = new AbortController();
    ctl.abort();
    const d = await load({ signal: ctl.signal });
    expect(d.source.history).toBe('skipped');
    expect(d.stats.completeness.history).toBe('partial');
    expect(store.size).toBe(0);
    routes['/api/wrapped-history'] = hist([row(at(2, 3), true)]);
    const again = await load();
    expect(again.source.history).toBe('full');
    expect(again.stats.totals.matches).toBe(3);
  });

  it('progress and the place in line reach the page', async () => {
    let n = 0;
    routes['/api/wrapped-history'] = { status: 200, body: { rows: [], full: false } };
    const steps: string[] = [];
    const events: unknown[] = [];
    await load({ onStep: (s) => steps.push(s), onHistory: (e) => { events.push(e); n++; } });
    expect(steps.slice(0, 2)).toEqual(['request', 'history']);
    expect(n).toBeGreaterThan(0);
    expect(events[events.length - 1]).toEqual({ kind: 'progress', share: 1, loaded: 0 });
  });
});
