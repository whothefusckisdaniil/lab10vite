import { describe, expect, it } from 'vitest';
import { FINALS, fetchFinals, guideMatchIds, guidesQuery, inventoriesQuery, summarizeFinals } from './finals.mjs';

const meta = new Map<number, { key: string; cost: number; qual?: string }>([
  [1, { key: 'blink', cost: 2250, qual: 'component' }],
  [116, { key: 'black_king_bar', cost: 4050 }],
  [117, { key: 'aegis', cost: 0, qual: 'artifact' }],
  [40, { key: 'dust', cost: 80, qual: 'consumable' }],
  [218, { key: 'ward_dispenser', cost: 50, qual: 'consumable;laning' }],
  [1946, { key: 'starforge', cost: 6000, qual: 'epic' }],
]);

const player = (heroId: number, items: number[]) => {
  const p: Record<string, number> = { heroId };
  for (let i = 0; i < 6; i++) p[`item${i}Id`] = items[i] ?? 0;
  return p;
};
const response = (games: number[][], heroId = 8) => ({
  data: Object.fromEntries(games.map((items, i) => [`m${i}`, { players: [player(99, [116, 116]), player(heroId, items)] }])),
});

describe('finals: what winners end the game with', () => {
  it('asks for the guides of every position in one request, and the inventories by aliased match ids', () => {
    const q = guidesQuery(8, [1, 2], 150);
    expect(q).toContain('g1: guide(heroId: 8, positionId: POSITION_1, take: 1) { guides(take: 150) { matchId } }');
    expect(q).toContain('g2: guide(heroId: 8, positionId: POSITION_2');
    expect(inventoriesQuery([11, 22])).toBe('{ m0: match(id: 11) { players { heroId item0Id item1Id item2Id item3Id item4Id item5Id } } m1: match(id: 22) { players { heroId item0Id item1Id item2Id item3Id item4Id item5Id } } }');
  });

  it('reads the match ids per position, without duplicates or holes', () => {
    const r = { data: { heroStats: { g1: [{ guides: [{ matchId: 5 }, { matchId: 5 }, { matchId: null }, { matchId: 7 }] }], g2: null } } };
    expect(guideMatchIds(r, [1, 2])).toEqual({ 1: [5, 7], 2: [] });
  });

  it('counts the share of games each item ends in the main slots — once per game, no consumables or free items', () => {
    const games = Array.from({ length: 40 }, (_, i) => (i < 30 ? [1, 116, 116, 117, 40, 218] : [1946]));
    const f = summarizeFinals(8, response(games), meta);
    expect(f).toEqual({ n: 40, items: [[1, 0.75], [116, 0.75], [1946, 0.25]] });
  });

  it('too few games with the hero → no finals; rare items are not stored', () => {
    expect(summarizeFinals(8, response(Array.from({ length: FINALS.minMatches - 1 }, () => [1])), meta)).toBeNull();
    const games = Array.from({ length: 100 }, (_, i) => (i < 2 ? [1, 116] : [116]));
    expect(summarizeFinals(8, response(games), meta)?.items).toEqual([[116, 1]]);
    // the hero is not in some matches: they do not count
    const other = response(Array.from({ length: 40 }, () => [116]), 5);
    expect(summarizeFinals(8, other, meta)).toBeNull();
  });

  it('counts how often two items built from one intermediate are held together (a second Yasha)', () => {
    const m = new Map<number, { key: string; cost: number; qual?: string; components?: string[] }>([
      [170, { key: 'yasha', cost: 2050, components: ['blade_of_alacrity', 'band_of_elvenskin'] }],
      [147, { key: 'manta', cost: 4650, components: ['yasha', 'ultimate_orb'] }],
      [154, { key: 'sange_and_yasha', cost: 4100, components: ['sange', 'yasha'] }],
      [116, { key: 'black_king_bar', cost: 4050, components: ['ogre_axe', 'mithril_hammer'] }],
      [1, { key: 'blink', cost: 2250 }],
    ]);
    // 10 games with both, 20 Manta alone, 10 BKB + Blink (no shared recipe item: not a pair)
    const games = [...Array.from({ length: 10 }, () => [147, 154]), ...Array.from({ length: 20 }, () => [147]), ...Array.from({ length: 10 }, () => [116, 1])];
    const f = summarizeFinals(8, response(games), m);
    expect(f?.pairs).toEqual([[147, 154, 0.25]]);
    // no pairs at all: the field is left out
    expect(summarizeFinals(8, response(Array.from({ length: 40 }, () => [147, 116])), m)).not.toHaveProperty('pairs');
  });

  it('a failed request leaves only that position out', async () => {
    const ids = Array.from({ length: 40 }, (_, i) => ({ matchId: i + 1 }));
    const logs: string[] = [];
    let inventoryCalls = 0;
    const query = async (q: string) => {
      if (q.includes('heroStats')) return { data: { heroStats: { g1: [{ guides: ids }], g2: [{ guides: ids }] } } };
      inventoryCalls += 1;
      if (inventoryCalls === 1) throw new Error('boom'); // position 1
      return response(Array.from({ length: 40 }, () => [116]));
    };
    const out = await fetchFinals(query, 8, [1, 2], meta, (m: string) => logs.push(m));
    expect(Object.keys(out)).toEqual(['2']);
    expect(out[2]).toEqual({ n: 40, items: [[116, 1]] });
    expect(logs).toHaveLength(1);

    const down = await fetchFinals(async () => { throw new Error('down'); }, 8, [1], meta, () => {});
    expect(down).toEqual({});
  });
});
