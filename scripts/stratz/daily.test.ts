import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain .mjs script
import { buildDailyQuery, finalizeDaily, validateDaily } from './daily.mjs';

const DAY = 86400;
const heroes = Array.from({ length: 10 }, (_, i) => ({ id: i + 1 }));
const D0 = Date.parse('2026-11-01T00:00:00Z') / 1000;
/** n days of rows for one rank group: each hero 1000 games a day (5 matches → wins 500), `small` days at a tenth. */
const rows = (n: number, small: number[] = []) => Array.from({ length: n }, (_, d) => heroes.map((h) => ({ day: D0 + d * DAY, heroId: h.id, matchCount: small.includes(d) ? 100 : 1000, winCount: small.includes(d) ? 50 : h.id % 2 ? 520 : 480 }))).flat();
const raw = (n: number, small: number[] = []) => ({ HERALD_GUARDIAN: rows(n, small), CRUSADER_ARCHON: rows(n, small), LEGEND_ANCIENT: rows(n, small), DIVINE_IMMORTAL: rows(n, small) });
const now = new Date((D0 + 40 * DAY) * 1000);

describe('daily win rates', () => {
  it('asks for one rank group, ranked All Pick, every hero', () => {
    const q = buildDailyQuery([1, 2], 'LEGEND_ANCIENT');
    expect(q).toContain('bracketIds: [LEGEND, ANCIENT]');
    expect(q).toContain('gameModeIds: [ALL_PICK_RANKED]');
    expect(q).toContain('heroIds: [1,2]');
  });

  it('keeps complete days only and lines every hero up by day', () => {
    const d = finalizeDaily(raw(20, [18, 19]), heroes, { now });
    expect(d.days).toHaveLength(18);
    expect(d.dropped).toEqual([D0 + 18 * DAY, D0 + 19 * DAY]);
    expect(d.brackets.LEGEND_ANCIENT[1][0]).toEqual([1000, 520]);
    expect(validateDaily(d, heroes)).toEqual({ days: 18 });
  });

  it('leaves out today', () => {
    const d = finalizeDaily(raw(20), heroes, { now: new Date((D0 + 19 * DAY + 3600) * 1000) });
    expect(d.days.at(-1)).toBe(D0 + 18 * DAY);
  });

  it('takes the week before the release as the patch baseline and keeps it while the patch is the same', () => {
    const patch = { name: '7.99', releasedUtc: new Date((D0 + 10 * DAY + 5 * 3600) * 1000).toISOString() };
    const d = finalizeDaily(raw(20), heroes, { now, patch });
    expect(d.patch.preDays).toEqual([3, 4, 5, 6, 7, 8, 9].map((i) => D0 + i * DAY));
    expect(d.patch.pre.HERALD_GUARDIAN[1]).toEqual([7000, 3640]);
    const kept = finalizeDaily(raw(3), heroes, { now, patch, previous: d });
    expect(kept.patch).toBe(d.patch);
    // too few days before the release: no baseline
    expect(finalizeDaily(raw(20), heroes, { now, patch: { name: '8.00', releasedUtc: new Date((D0 + 2 * DAY) * 1000).toISOString() } }).patch).toBeNull();
  });

  it('refuses a short window or a broken answer', () => {
    expect(() => validateDaily(finalizeDaily(raw(10), heroes, { now }), heroes)).toThrow(/only 10 complete days/);
    const bad = finalizeDaily(raw(20), heroes, { now });
    bad.brackets.DIVINE_IMMORTAL[1] = bad.brackets.DIVINE_IMMORTAL[1].map(([g]: number[]) => [g, g]);
    expect(() => validateDaily(bad, heroes)).toThrow(/population win rate/);
  });
});
