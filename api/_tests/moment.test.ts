import { afterEach, describe, expect, it, vi } from 'vitest';
import parsedRaw from '../../src/match/fixtures/parsed-ranked.json';
import heroesRaw from '../../public/data/heroes.json';
import { normalizeMatch, type RawMatch } from '../../src/match/normalize';
import { getMatchEvents } from '../../src/match/summary';
import { swings, verdict } from '../../src/match/analyze/story';
import { positions } from '../../src/match/analyze/players';
import { fights } from '../../src/match/analyze/fights';
import { laning } from '../../src/match/analyze/lanes';
import { deaths } from '../../src/match/analyze/deaths';
import type { Hero } from '../../src/types';
import { GET } from '../moment.js';

const heroes = heroesRaw as unknown as Hero[];
const raw = parsedRaw as unknown as RawMatch;
const PAGE = '<html><head><title>LastPick</title><meta property="og:title" content="LastPick" /></head><body></body></html>';

function fightId() {
  const byId = new Map(heroes.map((h) => [h.id, h]));
  const m = normalizeMatch(raw, (id) => byId.get(id)?.key);
  return getMatchEvents({ m, verdict: verdict(m), swings: swings(m), fights: fights(m), laning: laning(m), deaths: deaths(m), pos: positions(m).bySlot })
    .find((e) => e.kind === 'fight')!.id;
}

/** How many slow requests (the page, the match) were in flight at once, at most. */
const flight = { now: 0, max: 0 };
const later = <T,>(ms: number, v: T) => {
  flight.now += 1; flight.max = Math.max(flight.max, flight.now);
  return new Promise<T>((r) => setTimeout(() => { flight.now -= 1; r(v); }, ms));
};

/** The page and the match each take `ms`; heroes are instant. */
function stubFetch(ms: number, match: unknown = raw) {
  flight.now = 0; flight.max = 0;
  vi.stubGlobal('fetch', vi.fn((u: string) => {
    if (u.endsWith('.html')) return later(ms, new Response(PAGE));
    if (u.endsWith('/data/heroes.json')) return Promise.resolve(Response.json(heroes));
    if (u.includes('api.opendota.com')) return later(ms, match ? Response.json(match) : new Response('', { status: 404 }));
    return Promise.reject(new Error(u));
  }));
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('shared moment page for preview bots', () => {
  it('loads the page and the match at the same time, not one after the other', async () => {
    stubFetch(400);
    const res = await GET(new Request(`https://lastpick.pro/api/moment?lang=en&match=${raw.match_id ?? 7000000001}&event=${fightId()}`));
    // both were in flight together (no timing bound: that depends on the machine)
    expect(flight.max).toBe(2);
    const html = await res.text();
    expect(html).toMatch(/<title>[^<]*fight[^<]*— LASTPICK<\/title>/i);
    expect(html).toContain('noindex');
    expect(res.headers.get('cache-control')).toContain('s-maxage=86400');
  });

  it('a match OpenDota does not have: the plain page, cached briefly', async () => {
    stubFetch(0, null);
    const res = await GET(new Request('https://lastpick.pro/api/moment?lang=en&match=7000000001&event=fight-600'));
    expect(await res.text()).toBe(PAGE);
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=300');
  });
});
