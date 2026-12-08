import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearWrappedCache, loadWrappedData, wrappedCopyCurrent } from './api';
import { localDay, WRAPPED_SEASON, WRAPPED_YEAR, wrappedAccess, wrappedPreview, wrappedPromoOn, wrappedSeason } from './entry';
import type { WrappedMatchRow } from './stats';

/*
 * The season of LastPick Wrapped 2026, at its edges. Every date is passed in
 * (`now`); the system clock is never touched.
 *
 *   open   15.12.2026 00:00:00 – 15.01.2027 23:59:59.999, visitor's zone
 *   over   from 16.01.2027 00:00:00: no banner, no access, no requests
 *   period 01.01.2026 → now in December; 01.01.2026 – 31.12.2026 in January
 *   year   always 2026
 */

/** A wall-clock moment in a fixed-offset zone, as a Date (offset in hours, e.g. +3 for Moscow). */
const wall = (offset: number, y: number, mo: number, d: number, h = 0, mi = 0, s = 0, ms = 0) =>
  new Date(Date.UTC(y, mo - 1, d, h - offset, mi, s, ms));
const MSK = 'Europe/Moscow'; // UTC+3, no DST
const msk = (y: number, mo: number, d: number, h = 0, mi = 0, s = 0, ms = 0) => wall(3, y, mo, d, h, mi, s, ms);
const sec = (d: Date) => d.getTime() / 1000;

describe('wrapped season: the dates', () => {
  it('is the 2026 edition only, 15 Dec 2026 – 15 Jan 2027', () => {
    expect(WRAPPED_YEAR).toBe(2026);
    expect(WRAPPED_SEASON).toEqual({ opens: '2026-12-15', closes: '2027-01-15' });
  });

  it('opens at 00:00 on 15 December, not a millisecond before', () => {
    expect(wrappedSeason(msk(2026, 12, 14, 23, 59, 59, 999), MSK)).toBe('soon');
    expect(wrappedSeason(msk(2026, 12, 15), MSK)).toBe('open');
    expect(wrappedSeason(msk(2026, 12, 8, 12), MSK)).toBe('soon');
    expect(wrappedSeason(msk(2026, 1, 20), MSK)).toBe('soon');
  });

  it('stays open across New Year', () => {
    for (const d of [msk(2026, 12, 31, 23, 59, 59), msk(2027, 1, 1), msk(2027, 1, 1, 0, 0, 1), msk(2027, 1, 10, 15)]) {
      expect(wrappedSeason(d, MSK)).toBe('open');
    }
  });

  it('15 January is the last day, all of it; 16 January 00:00 is over', () => {
    expect(wrappedSeason(msk(2027, 1, 15), MSK)).toBe('open');
    expect(wrappedSeason(msk(2027, 1, 15, 23, 59, 59, 999), MSK)).toBe('open');
    expect(wrappedSeason(msk(2027, 1, 16), MSK)).toBe('over');
    expect(wrappedSeason(msk(2027, 2, 1), MSK)).toBe('over');
    expect(wrappedSeason(msk(2027, 12, 20), MSK)).toBe('over'); // no Wrapped 2027 season
    expect(wrappedSeason(msk(2028, 1, 5), MSK)).toBe('over');
  });

  it('counts days in the visitor zone: the same instant differs by zone', () => {
    // 15 Jan 2027 22:00 UTC: Moscow is already on the 16th, UTC and Los Angeles are still on the 15th
    const t = new Date(Date.UTC(2027, 0, 15, 22));
    expect(localDay(t, MSK)).toBe('2027-01-16');
    expect(wrappedSeason(t, MSK)).toBe('over');
    expect(wrappedSeason(t, 'UTC')).toBe('open');
    expect(wrappedSeason(t, 'America/Los_Angeles')).toBe('open');
    // Kiritimati (UTC+14) opens first, Pago Pago (UTC−11) closes last
    const opening = new Date(Date.UTC(2026, 11, 14, 10)); // 15 Dec 00:00 in UTC+14
    expect(wrappedSeason(opening, 'Pacific/Kiritimati')).toBe('open');
    expect(wrappedSeason(new Date(opening.getTime() - 1), 'Pacific/Kiritimati')).toBe('soon');
    expect(wrappedSeason(opening, 'UTC')).toBe('soon');
    const lastSamoa = wall(-11, 2027, 1, 15, 23, 59, 59);
    expect(wrappedSeason(lastSamoa, 'Pacific/Pago_Pago')).toBe('open');
    expect(wrappedSeason(new Date(lastSamoa.getTime() + 1000), 'Pacific/Pago_Pago')).toBe('over');
  });

  it('a zone with daylight saving: New York in winter is UTC−5', () => {
    expect(wrappedSeason(wall(-5, 2027, 1, 15, 23, 59, 59), 'America/New_York')).toBe('open');
    expect(wrappedSeason(wall(-5, 2027, 1, 16), 'America/New_York')).toBe('over');
  });

  it('an unknown zone counts as UTC', () => {
    expect(localDay(new Date(Date.UTC(2027, 0, 15, 23, 59)), 'Not/AZone')).toBe('2027-01-15');
    expect(wrappedSeason(new Date(Date.UTC(2027, 0, 16)), 'Not/AZone')).toBe('over');
  });
});

describe('wrapped season: access, banner, link', () => {
  it('opens in the season, with or without ?wr', () => {
    expect(wrappedAccess(msk(2026, 12, 15), false, MSK)).toBe(true);
    expect(wrappedAccess(msk(2027, 1, 15, 23, 59), false, MSK)).toBe(true);
  });

  it('before the season only as a ?wr=1 preview', () => {
    expect(wrappedAccess(msk(2026, 12, 14, 23, 59), false, MSK)).toBe(false);
    expect(wrappedAccess(msk(2026, 12, 14, 23, 59), true, MSK)).toBe(true);
  });

  it('never after 15 January, not even with ?wr=1', () => {
    expect(wrappedAccess(msk(2027, 1, 16), false, MSK)).toBe(false);
    expect(wrappedAccess(msk(2027, 1, 16), true, MSK)).toBe(false);
    expect(wrappedAccess(msk(2027, 12, 31), true, MSK)).toBe(false);
  });

  it('banner and footer link follow access; ?wr=0 hides them', () => {
    expect(wrappedPromoOn('', msk(2026, 12, 14, 23, 59, 59), MSK)).toBe(false);
    expect(wrappedPromoOn('', msk(2026, 12, 15), MSK)).toBe(true);
    expect(wrappedPromoOn('', msk(2027, 1, 15, 23, 59, 59), MSK)).toBe(true);
    expect(wrappedPromoOn('', msk(2027, 1, 16), MSK)).toBe(false);
    expect(wrappedPromoOn('?wr=1', msk(2026, 12, 8), MSK)).toBe(true);
    expect(wrappedPromoOn('?wr=1', msk(2027, 1, 16), MSK)).toBe(false);
    expect(wrappedPromoOn('?wr=0', msk(2026, 12, 20), MSK)).toBe(false);
    expect(wrappedPreview('?wrapped&wr=1')).toBe(true);
    expect(wrappedPreview('?wr=0')).toBe(false);
  });
});

/* ───────────── the loader: period and refusal ───────────── */

const ME = 1000;
let nextId = 1;
const row = (start: number, over: Partial<WrappedMatchRow> = {}): WrappedMatchRow => ({
  match_id: nextId++, start_time: start, player_slot: 0, radiant_win: true, hero_id: 1, duration: 2400,
  game_mode: 22, lobby_type: 7, kills: 5, deaths: 5, assists: 10, ...over,
});
let rows: WrappedMatchRow[];
let calls: string[];
const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  clearWrappedCache();
  calls = [];
  rows = [];
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
  });
  vi.stubGlobal('fetch', async (url: string) => {
    const path = url.replace('https://api.opendota.com/api', '').split('?')[0];
    calls.push(path);
    const body = path === `/players/${ME}` ? { profile: { account_id: ME, personaname: 'Player' }, rank_tier: 54 }
      : path === `/players/${ME}/matches` ? rows
      : path === `/players/${ME}/ratings` ? [] : {};
    return new Response(JSON.stringify(body), { status: 200 });
  });
});
afterEach(() => vi.unstubAllGlobals());

const load = (now: Date, timeZone = MSK, year = WRAPPED_YEAR) => loadWrappedData({ accountId: ME, year, timeZone, now: now.getTime() });

/** The year's edges in Moscow, plus matches on both sides of them. */
function edgeRows() {
  rows = [
    row(sec(msk(2025, 12, 31, 23, 59, 59))), // last second of 2025: out
    row(sec(msk(2026, 1, 1))), // first second of 2026: in
    row(sec(msk(2026, 7, 1, 12))), // in
    row(sec(msk(2026, 12, 20, 18))), // in
    row(sec(msk(2026, 12, 31, 23, 59, 59))), // last second of 2026: in
    row(sec(msk(2027, 1, 1))), // first second of 2027: out
    row(sec(msk(2027, 1, 5, 20))), // out
  ];
}

describe('wrapped season: the loader', () => {
  it('from 16 January it refuses without a single request', async () => {
    await expect(load(msk(2027, 1, 16))).rejects.toMatchObject({ kind: 'closed' });
    await expect(load(msk(2027, 3, 1))).rejects.toMatchObject({ kind: 'closed' });
    expect(calls).toEqual([]);
  });

  it('on 15 January at 23:59:59 it still loads', async () => {
    edgeRows();
    const d = await load(msk(2027, 1, 15, 23, 59, 59));
    expect(d.stats.year).toBe(2026);
    expect(calls.length).toBeGreaterThan(0);
  });

  it('the end is in the visitor zone: 22:00 UTC on 15 Jan is closed in Moscow, open in UTC', async () => {
    const t = new Date(Date.UTC(2027, 0, 15, 22));
    await expect(load(t, MSK)).rejects.toMatchObject({ kind: 'closed' });
    await expect(load(t, 'UTC')).resolves.toMatchObject({ stats: { year: 2026 } });
  });

  it('only 2026: other years are refused without a request', async () => {
    for (const year of [2025, 2027]) await expect(load(msk(2026, 12, 20), MSK, year)).rejects.toMatchObject({ kind: 'closed' });
    expect(calls).toEqual([]);
  });

  it('15–31 December: 1 January 2026 → now, the period still running', async () => {
    edgeRows();
    rows.push(row(sec(msk(2026, 12, 15, 0, 30)))); // after the opening, before "now"
    const now = msk(2026, 12, 20, 19);
    const d = await load(now);
    expect(d.stats.year).toBe(2026);
    expect(d.stats.period).toEqual({ from: sec(msk(2026, 1, 1)), to: sec(msk(2027, 1, 1)) });
    expect(d.stats.completeness.periodOngoing).toBe(true);
    // 1 Jan 00:00, 1 Jul, 15 Dec 00:30, 20 Dec 18:00 — up to now; nothing from 2025, nothing after now
    expect(d.stats.totals.matches).toBe(4);
    expect(d.stats.completeness.lastMatch).toBe(sec(msk(2026, 12, 20, 18)));
    // one second later than a match start, that match is in
    rows = [row(sec(now))];
    clearWrappedCache();
    expect((await load(now)).stats.totals.matches).toBe(1);
    clearWrappedCache();
    expect((await load(new Date(now.getTime() - 1000))).stats.totals.matches).toBe(0);
  });

  it('1–15 January: fixed at 1 January – 31 December 2026, both ends included, no 2027 match', async () => {
    edgeRows();
    for (const now of [msk(2027, 1, 1, 0, 0, 1), msk(2027, 1, 10, 12), msk(2027, 1, 15, 23, 59, 59)]) {
      clearWrappedCache();
      const d = await load(now);
      expect(d.stats.year).toBe(2026);
      expect(d.stats.period).toEqual({ from: sec(msk(2026, 1, 1)), to: sec(msk(2027, 1, 1)) });
      expect(d.stats.completeness.periodOngoing).toBe(false);
      expect(d.stats.totals.matches).toBe(4); // 1 Jan 00:00:00, 1 Jul, 20 Dec, 31 Dec 23:59:59
      expect(d.stats.completeness.lastMatch).toBe(sec(msk(2026, 12, 31, 23, 59, 59)));
    }
  });

  it('the year bounds follow the visitor zone', async () => {
    // 31 Dec 2026 22:30 UTC is 1 Jan 2027 01:30 in Moscow
    rows = [row(Date.UTC(2026, 11, 31, 22, 30) / 1000)];
    const now = new Date(Date.UTC(2027, 0, 10));
    expect((await load(now, MSK)).stats.totals.matches).toBe(0);
    clearWrappedCache();
    expect((await load(now, 'UTC')).stats.totals.matches).toBe(1);
  });

  it('a copy taken before New Year is not reused after it: the last hours of 2026 get in', async () => {
    rows = [row(sec(msk(2026, 12, 31, 12)))];
    const before = await load(msk(2026, 12, 31, 23));
    expect(before.stats.totals.matches).toBe(1);
    expect(before.stats.completeness.periodOngoing).toBe(true);

    rows = [...rows, row(sec(msk(2026, 12, 31, 23, 30)))];
    calls = [];
    const after = await load(msk(2027, 1, 1, 0, 30)); // 1.5 h later: young, but the year has ended since
    expect(calls).toContain(`/players/${ME}/matches`);
    expect(after.stale).toBe(false);
    expect(after.stats.totals.matches).toBe(2);
    expect(after.stats.completeness.periodOngoing).toBe(false);

    calls = [];
    await load(msk(2027, 1, 1, 1)); // taken after New Year: reused as usual
    expect(calls).toEqual([]);
  });

  it('the copy rule on its own', () => {
    const end = msk(2027, 1, 1).getTime();
    const ttl = 6 * 3600_000;
    expect(wrappedCopyCurrent(end - 3600_000, end - 60_000, end, ttl)).toBe(true); // both in December
    expect(wrappedCopyCurrent(end - 3600_000, end, end, ttl)).toBe(false); // the year ended in between
    expect(wrappedCopyCurrent(end, end + 3600_000, end, ttl)).toBe(true); // both after
    expect(wrappedCopyCurrent(end + 1, end + 1 + ttl, end, ttl)).toBe(false); // too old
  });
});
