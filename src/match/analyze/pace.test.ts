import { describe, expect, it } from 'vitest';
import parsedRaw from '../fixtures/parsed-ranked.json';
import heroesRaw from '../../../public/data/heroes.json';
import { normalizeMatch, type RawMatch } from '../normalize';
import type { MatchModel, MatchPlayer } from '../model';
import type { NormFile } from '../norms';
import { pace, paceExtremes, paceMinutes, paceWindows } from './pace';

const keyOf = (id: number) => (heroesRaw as { id: number; key: string }[]).find((h) => h.id === id)?.key;
const parsed = normalizeMatch(parsedRaw as unknown as RawMatch, keyOf);

/** Gold rising by `perMin` a minute (from 600 at minute 0), last hits by `cs`. */
const line = (n: number, perMin: number, start = 0) => Array.from({ length: n + 1 }, (_, i) => start + i * perMin);
const player = (slot: number, gold: number[], lh: number[]): MatchPlayer => ({
  ...parsed.players[slot], slot, heroId: 1, radiant: slot < 5, goldT: gold, lhT: lh, xpT: line(gold.length - 1, 400),
});
const match = (players: MatchPlayer[]): MatchModel => ({ ...parsed, players });

/** Norm: 5 000 net worth / 50 last hits at 10 (500 and 5 a minute), straight on. */
const norm: NormFile = {
  generatedAt: '', patch: '', rank: 'ALL', minGames: 0, times: [10, 20, 30, 40, 50], fields: ['nw', 'cs', 'xp'],
  heroes: { 1: { 1: [1000, 5000, 50, 4000, 10000, 100, 8000, 15000, 150, 12000, 20000, 200, 16000, 25000, 250, 20000], 5: [1000, 5000, 15, 4000, 10000, 30, 8000, 15000, 45, 12000, 20000, 60, 16000, 25000, 75, 20000] } },
};

describe('pace by minute', () => {
  it('five-minute stretches; a short tail joins the last one', () => {
    expect(paceWindows(35)).toEqual([[0, 5], [5, 10], [10, 15], [15, 20], [20, 25], [25, 30], [30, 35]]);
    expect(paceWindows(37)).toEqual([[0, 5], [5, 10], [10, 15], [15, 20], [20, 25], [25, 30], [30, 37]]);
    expect(paceWindows(38)).toEqual([[0, 5], [5, 10], [10, 15], [15, 20], [20, 25], [25, 30], [30, 35], [35, 38]]);
  });

  it('each stretch against the norm over the same minutes: a stall shows where it happened', () => {
    // on the norm (500 a minute) but nothing from 10 to 15
    const gold = line(20, 500).map((v, i) => (i <= 10 ? v : i <= 15 ? 5000 : 5000 + (i - 15) * 500));
    const m = match([player(0, gold, line(20, 5)), ...parsed.players.slice(1).map((p, k) => player(k + 1, line(20, 500), line(20, 5)))]);
    const rows = pace(m, 'gold', () => ({ file: norm, pos: 1 }));
    expect(rows[0].cells.map((c) => Math.round(c.diff! * 100))).toEqual([0, 0, -100, 0]);
    expect(paceExtremes(rows).worst).toMatchObject({ slot: 0, cell: { from: 10, to: 15 } });
  });

  it('the first stretch counts from zero, like the norms (starting gold is not a lead)', () => {
    const m = match(parsed.players.map((p, k) => player(k, line(10, 500), line(10, 5))));
    const [c] = pace(m, 'gold', () => ({ file: norm, pos: 1 }))[0].cells;
    expect(c).toMatchObject({ from: 0, to: 5, value: 2500, norm: 2500, diff: 0 });
  });

  it('no norm, or too few usual last hits (a support): the cell has no comparison', () => {
    const m = match(parsed.players.map((p, k) => player(k, line(10, 500), line(10, 1))));
    expect(pace(m, 'gold', () => null)[0].cells.every((c) => c.diff == null && c.value > 0)).toBe(true);
    // 15 last hits at 10 for position 5: 7.5 in five minutes, enough to compare; 8 at 10 (4 in five): not
    expect(pace(m, 'cs', () => ({ file: norm, pos: 5 }))[0].cells[0].diff).not.toBeNull();
    const thin: NormFile = { ...norm, heroes: { 1: { 5: [1000, 5000, 8, 4000, 10000, 16, 8000, 15000, 24, 12000, 20000, 32, 16000, 25000, 40, 20000] } } };
    expect(pace(m, 'cs', () => ({ file: thin, pos: 5 }))[0].cells[0].diff).toBeNull();
  });

  it('a short game or no timelines: nothing', () => {
    const m = match(parsed.players.map((p, k) => player(k, line(4, 500), line(4, 5))));
    expect(pace(m, 'gold', () => ({ file: norm, pos: 1 }))).toEqual([]);
    expect(paceMinutes(match(parsed.players.map((p) => ({ ...p, goldT: null }))), 'gold')).toBe(0);
  });
});
