import { describe, expect, it } from 'vitest';
import heroesRaw from '../../public/data/heroes.json';
import matchupsRaw from '../../public/data/matchups.json';
import positionsRaw from '../../public/data/positions.json';
import type { Hero, MatchupRow, PositionDataset } from '../types';
import { computeBaseWinrates } from './baseline';
import { scoreCandidates } from './engine';
import { applyPhase, counterRisk, draftPhase, metaBans, PHASE, safeFirstPicks } from './phase';

const heroes = heroesRaw as unknown as Hero[];
const heroById = new Map(heroes.map((h) => [h.id, h]));
const matchups = new Map(Object.entries(matchupsRaw as Record<string, MatchupRow[]>).map(([k, v]) => [Number(k), v]));
const base = computeBaseWinrates(matchups);
const positions: PositionDataset = Object.fromEntries(Object.entries(positionsRaw as Record<string, PositionDataset[number]>).map(([k, v]) => [Number(k), v]));
const id = (name: string) => heroes.find((h) => h.name === name)!.id;
const all = heroes.map((h) => h.id);

describe('the draft\'s order', () => {
  it('phases by the enemies known', () => {
    expect([0, 1, 2, 3, 4, 5].map(draftPhase)).toEqual(['first', 'early', 'early', 'mid', 'mid', 'counter']);
  });

  it('risk: the mean of the worst matchups among heroes still open; a banned counter no longer counts', () => {
    const hero = id('Phantom Assassin');
    const r = counterRisk(hero, all, matchups, base)!;
    expect(r.value).toBeLessThan(0);
    expect(r.counters.length).toBeLessThanOrEqual(PHASE.worstK);
    if (r.counters.length) {
      const without = counterRisk(hero, all.filter((x) => x !== r.counters[0]), matchups, base)!;
      expect(without.value).toBeGreaterThanOrEqual(r.value);
      expect(without.counters).not.toContain(r.counters[0]);
    }
  });

  const enemies = [id('Axe'), id('Lion')];
  const list = scoreCandidates({ heroes, enemyIds: enemies, matchupByEnemy: matchups, heroById, positions, baseWinrates: base }, '2', { topN: 30 });
  const open = all.filter((x) => !enemies.includes(x));

  it('early: the same heroes reordered, the hard-to-counter ones up, marked', () => {
    const early = applyPhase(list, { enemyCount: 2, open, matchupByEnemy: matchups, baseWinrates: base, limit: 30 });
    expect(new Set(early.map((c) => c.hero.id))).toEqual(new Set(list.map((c) => c.hero.id)));
    for (let i = 1; i < early.length; i++) expect(early[i - 1].finalScore).toBeGreaterThanOrEqual(early[i].finalScore);
    expect(early.some((c) => c.phase && c.phase.adj > 0)).toBe(true);
    expect(early.some((c) => c.phase && c.phase.adj < 0)).toBe(true);
  });

  it('with every enemy known it is the counter pick, untouched', () => {
    const out = applyPhase(list, { enemyCount: 5, open, matchupByEnemy: matchups, baseWinrates: base, limit: 30 });
    expect(out).toEqual(list);
  });

  it('the earlier in the draft, the more the risk weighs', () => {
    const adj = (n: number) => Math.max(...applyPhase(list, { enemyCount: n, open, matchupByEnemy: matchups, baseWinrates: base, limit: 30 }).map((c) => Math.abs(c.phase?.adj ?? 0)));
    expect(adj(1)).toBeGreaterThan(adj(4));
  });

  it('first pick: strong heroes ordered by strength and safety', () => {
    const strong = heroes.slice(0, 20).map((h, i) => ({ hero: h, score: 52 - i * 0.1 }));
    const safe = safeFirstPicks(strong, { open: all, matchupByEnemy: matchups, baseWinrates: base, limit: 10 });
    expect(safe).toHaveLength(10);
    for (let i = 1; i < safe.length; i++) expect(safe[i - 1].safeScore).toBeGreaterThanOrEqual(safe[i].safeScore);
  });

  it('meta bans: the rank\'s strongest, bans left out', () => {
    const top = metaBans(heroes, base, []);
    expect(top[0].score).toBeGreaterThanOrEqual(top[1].score);
    expect(metaBans(heroes, base, [top[0].hero.id]).map((b) => b.hero.id)).not.toContain(top[0].hero.id);
  });
});
