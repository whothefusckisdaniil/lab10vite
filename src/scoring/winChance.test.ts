import { describe, expect, it } from 'vitest';
import { winChance } from './winChance';
import type { MatchupRow } from '../types';

const team = [1, 2, 3, 4, 5];
const enemies = [6, 7, 8, 9, 10];
const even = (ids: number[]) => new Map(ids.map((id) => [id, ids.filter((x) => x !== id).map((h): MatchupRow => ({ hero_id: h, games_played: 10000, wins: 5000 }))]));
const all = [...team, ...enemies];
const base = new Map(all.map((id) => [id, 50]));

describe('winChance', () => {
  it('is 50% for an even draft and symmetric', () => {
    const r = winChance({ team, enemies, matchupByEnemy: even(all), synergyByHero: even(all), baseWinrates: base });
    expect(r.chance).toBeCloseTo(0.5, 6);
  });

  it('favours the stronger heroes and the counters, and flips when sides swap', () => {
    const strong = new Map(base);
    strong.set(1, 53);
    const mu = even(all);
    // enemy 6 loses to hero 2: rows of 6 store 6's wins vs 2
    mu.set(6, mu.get(6)!.map((r) => (r.hero_id === 2 ? { ...r, wins: 4400 } : r)));
    const a = winChance({ team, enemies, matchupByEnemy: mu, synergyByHero: even(all), baseWinrates: strong });
    const b = winChance({ team: enemies, enemies: team, matchupByEnemy: mu, synergyByHero: even(all), baseWinrates: strong });
    expect(a.heroes).toBeCloseTo(3);
    // hero 1's matchups are exactly what its higher base predicts away: −3 × 5, then +6 vs enemy 6
    expect(a.counters).toBeCloseTo(-15 * (10000 / 10060) + 6 * (10000 / 10060), 3);
    const c = winChance({ team, enemies, matchupByEnemy: mu, synergyByHero: even(all), baseWinrates: base });
    expect(c.counters).toBeGreaterThan(5);
    expect(c.chance).toBeGreaterThan(0.54);
    expect(c.chance).toBeLessThan(0.75);
    expect(c.bestCounter).toMatchObject({ a: 2, b: 6 });
    expect(b.heroes).toBeCloseTo(-3);
  });

  it('the breakdown adds up to each part exactly', () => {
    const strong = new Map(base); strong.set(1, 53); strong.set(7, 51.5);
    const mu = even(all);
    mu.set(6, mu.get(6)!.map((r) => (r.hero_id === 2 ? { ...r, wins: 4400 } : r)));
    const sy = even(all);
    sy.set(1, sy.get(1)!.map((r) => (r.hero_id === 3 ? { ...r, wins: 5600 } : r)));
    sy.set(8, sy.get(8)!.map((r) => (r.hero_id === 9 ? { ...r, wins: 5300 } : r)));
    const r = winChance({ team, enemies, matchupByEnemy: mu, synergyByHero: sy, baseWinrates: strong });
    expect(r.heroEdges).toHaveLength(10);
    expect(r.heroEdges.reduce((s, h) => s + h.edge, 0)).toBeCloseTo(r.heroes, 9);
    expect(r.heroEdges.find((h) => h.id === 7)).toMatchObject({ ours: false, winrate: 51.5, edge: -1.5 });
    expect(r.pairs.reduce((s, p) => s + p.delta, 0)).toBeCloseTo(r.counters, 9);
    expect(r.pairs).toHaveLength(25);
    expect(r.pairs[0].games).toBe(10000);
    const s = (l: { delta: number }[]) => l.reduce((x, p) => x + p.delta, 0);
    expect(s(r.synergyPairs.ours) - s(r.synergyPairs.theirs)).toBeCloseTo(r.synergy, 9);
    expect(r.synergyPairs.ours).toHaveLength(10);
    expect(r.synergyPairs.ours[0]).toMatchObject({ a: 1, b: 3 });
    expect(r.synergyPairs.theirs[0]).toMatchObject({ a: 8, b: 9 });
  });

  it('works without a synergy layer', () => {
    const r = winChance({ team, enemies, matchupByEnemy: even(all), synergyByHero: null, baseWinrates: base });
    expect(r.synergy).toBe(0);
  });
});
