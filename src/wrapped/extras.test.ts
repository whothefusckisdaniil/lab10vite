import { describe, expect, it } from 'vitest';
import { wrappedStats, type WrappedMatchRow } from './stats';
import { jokeTables, quip } from './jokes';

/* Anonymised fixtures: made-up players and matches. */
const ME = 1000;
let id = 1;
/** A match at a UTC moment of 2026 (month 0-based). */
const at = (month: number, day: number, hour = 15, minute = 0) => Date.UTC(2026, month, day, hour, minute) / 1000;
const m = (start: number, win: boolean, over: Partial<WrappedMatchRow> = {}): WrappedMatchRow => ({
  match_id: id++, start_time: start, player_slot: 0, radiant_win: win, hero_id: 1, duration: 2400, game_mode: 22, lobby_type: 7,
  kills: 8, deaths: 4, assists: 10, gold_per_min: 600, xp_per_min: 700, last_hits: 200, denies: 10,
  hero_damage: 20000, tower_damage: 3000, hero_healing: 500, ...over,
});
const run = (rows: WrappedMatchRow[]) => wrappedStats({ accountId: ME, matches: rows, year: 2026, timeZone: 'UTC', now: at(11, 31, 23) }).extras;

describe('wrapped extras: sums', () => {
  it('adds up the year; gold and XP are per minute × minutes', () => {
    const e = run([m(at(0, 2), true), m(at(0, 3), false, { duration: 1200, hero_damage: null })]);
    expect(e.sums.kills).toEqual({ total: 16, n: 2 });
    expect(e.sums.heroDamage).toEqual({ total: 20000, n: 1 });
    expect(e.sums.gold.total).toBe(600 * 40 + 600 * 20);
    expect(e.sums.xp.total).toBe(700 * 60);
    expect(e.sums.lastHits.total).toBe(400);
  });
});

describe('wrapped extras: items', () => {
  it('favourite skips consumables; winner and trap need enough matches', () => {
    const rows = [
      // 30 matches with Black King Bar (116), 20 wins; TP scroll (46) in all of them
      ...Array.from({ length: 30 }, (_, i) => m(at(1, 1 + (i % 27), 10 + (i % 10)), i < 20, { item_0: 116, item_1: 46, item_2: i < 22 ? 63 : null })),
      // 22 matches with a Radiance (137): 5 wins — a trap against the year's rate
      ...Array.from({ length: 22 }, (_, i) => m(at(2, 1 + (i % 27), 10 + (i % 10)), i < 5, { item_0: 137 })),
    ];
    const e = run(rows);
    expect(e.items.favourite?.itemId).toBe(116);
    expect(e.items.top.some((x) => x.itemId === 46)).toBe(false);
    expect(e.items.winner?.itemId).toBe(63); // Power Treads: 20 wins of 22 beats BKB's 20 of 30
    expect(e.items.trap?.itemId).toBe(137);
    expect(e.items.rare).toEqual([{ itemId: 137, key: 'radiance', matches: 22 }]);
  });

  it('the most common neutral item', () => {
    const e = run([m(at(0, 2), true, { item_neutral: 300 }), m(at(0, 3), true, { item_neutral: 300 }), m(at(0, 4), true, { item_neutral: 301 })]);
    expect(e.items.neutral).toEqual({ itemId: 300, matches: 2 });
    expect(e.items.neutralN).toBe(3);
  });
});

describe('wrapped extras: heroes', () => {
  it('cursed hero, discovery, once-only heroes, hero of each month', () => {
    const rows = [
      ...Array.from({ length: 20 }, (_, i) => m(at(0, 1 + i), true, { hero_id: 1 })),
      ...Array.from({ length: 10 }, (_, i) => m(at(1, 1 + i), i < 2, { hero_id: 2 })), // 20% — cursed
      ...Array.from({ length: 6 }, (_, i) => m(at(8, 1 + i), true, { hero_id: 3 })), // first in September
      m(at(3, 1), true, { hero_id: 4 }),
      m(at(3, 2), false, { hero_id: 5 }),
    ];
    const e = run(rows);
    expect(e.heroes.curse).toMatchObject({ heroId: 2, matches: 10, winrate: 20 });
    expect(e.heroes.discovery).toMatchObject({ heroId: 3, matches: 6 });
    expect(e.heroes.once.sort()).toEqual([4, 5]);
    expect(e.heroes.byMonth.map((x) => `${x.key}:${x.heroId}`)).toEqual(['2026-01:1', '2026-02:2', '2026-04:4', '2026-09:3']);
    expect(e.heroes.all[0]).toEqual({ heroId: 1, matches: 20, wins: 20 });
  });
});

describe('wrapped extras: moments', () => {
  it('fastest win, worst game, deathless games, marathon, longest break, latest start', () => {
    const rows = [
      m(at(0, 5, 20), true, { duration: 1100 }),
      m(at(0, 5, 20, 25), true, { duration: 300 }), // too short to count as fastest
      m(at(0, 5, 21, 0), false, { deaths: 14 }),
      m(at(0, 5, 21, 50), true, { deaths: 0 }),
      m(at(3, 1, 3, 40), true), // after a long break, at 03:40
    ];
    const e = run(rows);
    expect(e.moments.fastestWin?.duration).toBe(1100);
    expect(e.moments.worstGame?.deaths).toBe(14);
    expect(e.moments.deathless).toBe(1);
    expect(e.moments.marathon).toMatchObject({ matches: 4, wins: 3 });
    expect(e.moments.longestBreak?.days).toBeGreaterThanOrEqual(85);
    expect(e.moments.latest).toMatchObject({ hour: 3, minute: 40, night: true });
    expect(e.moments.first?.start).toBe(at(0, 5, 20));
  });
});

describe('wrapped extras: party, clock, parsed', () => {
  it('solo and party only where the size is known; heatmap and day streak in local time', () => {
    const rows = [
      m(at(4, 4, 10), true, { party_size: 1 }), // Monday 4 May 2026
      m(at(4, 5, 10), false, { party_size: 3 }),
      m(at(4, 6, 10), true, { party_size: null }),
      m(at(4, 8, 22), true),
    ];
    const e = run(rows);
    expect(e.party).toEqual({ solo: { games: 1, wins: 1 }, party: { games: 1, wins: 0 }, n: 2 });
    expect(e.clock.heatmap[0][10]).toBe(1); // Monday 10:00
    expect(e.clock.dayStreak).toEqual({ days: 3, from: '2026-05-04', to: '2026-05-06' });
  });

  it('parsed-only numbers come from parsed matches only', () => {
    const e = run([
      m(at(0, 2), true, { version: 21, tower_kills: 2, courier_kills: 1, neutral_kills: 30, lane_role: 2, lane_efficiency_pct: 70, stuns: 12.5 }),
      m(at(0, 3), true, { tower_kills: 9 }),
    ]);
    expect(e.parsed.n).toBe(1);
    expect(e.parsed.towers).toEqual({ total: 2, n: 1 });
    expect(e.parsed.lanes[2]).toBe(1);
    expect(e.parsed.laneEfficiency).toEqual({ value: 70, n: 1 });
  });
});

describe('wrapped jokes', () => {
  it('both languages have the same families and thresholds', () => {
    const { ru, en } = jokeTables();
    expect(Object.keys(ru).sort()).toEqual(Object.keys(en).sort());
    for (const k of Object.keys(ru) as (keyof typeof ru)[]) {
      expect(ru[k].map(([min]) => min)).toEqual(en[k].map(([min]) => min));
      expect(ru[k][ru[k].length - 1][0]).toBeLessThanOrEqual(1);
    }
  });

  it('picks by threshold and seed, fills the value, stays the same for the same player', () => {
    const { ru } = jokeTables();
    const a = quip('ru', 'deaths', 3500, 42);
    expect(ru.deaths.find(([min]) => min === 3000)?.[1]).toContain(a);
    expect(quip('ru', 'deaths', 3500, 42)).toBe(a);
    expect(quip('en', 'marathon', 12, 7, { v: '12' })).not.toContain('{');
    const night = new Set(Array.from({ length: 10 }, (_, seed) => quip('ru', 'night', 0, seed, { v: '04:17' })));
    expect(night.size).toBeGreaterThan(3);
    expect([...night].some((t) => t?.includes('04:17'))).toBe(true);
  });

  it('every caption fills all of its placeholders and has the same ones in both languages', () => {
    const { ru, en } = jokeTables();
    const names = (t: string) => [...t.matchAll(/\{(\w+)[|}]/g)].map((m) => m[1]);
    for (const k of Object.keys(ru) as (keyof typeof ru)[]) {
      ru[k].forEach(([min, variants], i) => {
        expect(variants.length).toBeGreaterThanOrEqual(3);
        expect(en[k][i][1].length).toBeGreaterThanOrEqual(3);
        for (const lang of ['ru', 'en'] as const) {
          for (let seed = 0; seed < 12; seed++) {
            const text = quip(lang, k, min, seed, { v: '7', f: '3' }, { v: 7, f: 3 });
            expect(text, `${lang} ${k} ${min}`).not.toMatch(/[{}]/);
          }
        }
        const allowed = new Set(['v', 'f']);
        for (const t of [...variants, ...en[k][i][1]]) for (const n of names(t)) expect(allowed.has(n)).toBe(true);
      });
    }
  });
});
