import { describe, expect, it } from 'vitest';
import heroesRaw from '../../public/data/heroes.json';
import matchupsRaw from '../../public/data/matchups.json';
import synergyRaw from '../../public/data/synergy.json';
import positionsRaw from '../../public/data/positions.json';
import parsedRaw from './fixtures/parsed-ranked.json';
import type { Hero, MatchupRow, PositionDataset } from '../types';
import { normalizeMatch, type RawMatch } from './normalize';
import { computeBaseWinrates } from '../scoring/baseline';
import { hindsight, type HindsightTables } from './analyze/hindsight';
import { positions as findPositions } from './analyze/players';

const heroes = heroesRaw as unknown as Hero[];
const byId = new Map(heroes.map((h) => [h.id, h]));
const toMap = (raw: unknown) => new Map(Object.entries(raw as Record<string, MatchupRow[]>).map(([k, v]) => [Number(k), v]));
const matchups = toMap(matchupsRaw);
const tables: HindsightTables = {
  heroes, heroById: byId,
  positions: Object.fromEntries(Object.entries(positionsRaw as Record<string, PositionDataset[number]>).map(([k, v]) => [Number(k), v])),
  matchups, synergy: toMap(synergyRaw), baseWinrates: computeBaseWinrates(matchups),
};
const model = normalizeMatch(parsedRaw as unknown as RawMatch, (id) => byId.get(id)?.key);

describe('what should you have picked', () => {
  const pos = findPositions(model);
  const slot = model.players[0].slot;
  const h = hindsight(model, slot, pos.bySlot.get(slot) ?? 1, tables)!;

  it('asks the list as it was at the pick: only heroes picked before it', () => {
    expect(h).toBeTruthy();
    const order = [...model.picksBans].sort((a, b) => a.order - b.order);
    const at = order.findIndex((x) => x.pick && x.heroId === model.players[0].heroId);
    const before = new Set(order.slice(0, at).filter((x) => x.pick).map((x) => x.heroId));
    for (const id of [...h.known.allies, ...h.known.enemies]) expect(before.has(id)).toBe(true);
    if (h.atPick) expect(h.known.allies.length + h.known.enemies.length).toBe(before.size);
  });

  it('never suggests a hero of this match or a ban; three at most, your hero not among them', () => {
    const inMatch = new Set([...model.players.map((p) => p.heroId), ...model.picksBans.map((x) => x.heroId)]);
    expect(h.alternatives.length).toBeLessThanOrEqual(3);
    expect(h.alternatives.length).toBeGreaterThan(0);
    for (const a of h.alternatives) expect(inMatch.has(a.heroId)).toBe(false);
    expect(h.total).toBeGreaterThan(h.alternatives.length);
  });

  it('chances are of the final draft, your team\'s side, with each hero in your place', () => {
    expect(h.win).toBeGreaterThan(0);
    expect(h.win).toBeLessThan(1);
    for (const a of h.alternatives) { expect(a.win).toBeGreaterThan(0); expect(a.win).toBeLessThan(1); }
    if (h.rank != null) expect(h.rank).toBeGreaterThanOrEqual(1);
  });

  it('without a pick order: against the final draft', () => {
    const h2 = hindsight({ ...model, picksBans: [] }, slot, pos.bySlot.get(slot) ?? 1, tables)!;
    expect(h2.atPick).toBe(false);
    expect(h2.known).toEqual({ allies: [], enemies: [], bans: [] });
    expect(h2.alternatives.length).toBeGreaterThan(0);
  });
});
