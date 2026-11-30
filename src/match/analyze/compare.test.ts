import { describe, expect, it } from 'vitest';
import parsedRaw from '../fixtures/parsed-ranked.json';
import unparsedRaw from '../fixtures/unparsed-ranked.json';
import heroesRaw from '../../../public/data/heroes.json';
import { normalizeMatch, type RawMatch } from '../normalize';
import type { MatchModel, MatchPlayer } from '../model';
import { positions } from './players';
import { advantage, atPosition, checkpointsFor, livesOf, RESPAWN_MAX, shownCheckpoint, defaultPair, insights, itemTimings, LEAD_MARGIN, METRICS, momentsNear, opponentOf, readMetric } from './compare';
import type { KeyMoment } from '../summary/types';

const keyOf = (id: number) => (heroesRaw as { id: number; key: string }[]).find((h) => h.id === id)?.key;
const parsed = normalizeMatch(parsedRaw as unknown as RawMatch, keyOf);
const unparsed = normalizeMatch(unparsedRaw as unknown as RawMatch, keyOf);
const [A, B] = [parsed.players[0], parsed.players[5]];

/** A made-up player with exact per-minute records. */
const player = (slot: number, o: Partial<MatchPlayer> = {}): MatchPlayer => ({
  ...parsed.players[slot], slot, radiant: slot < 5, purchases: [], killTimes: [], deathTimes: [], buybackTimes: [], ...o,
});
const match = (minutes: number, players: MatchPlayer[]): MatchModel => ({ ...parsed, duration: minutes * 60, players });

describe('checkpoints', () => {
  it('a short game: 20 and 30 are off, not filled with the final numbers', () => {
    const m = { ...parsed, duration: 18 * 60 + 30 };
    const cps = checkpointsFor(m, A, B);
    expect(cps.map((c) => [c.cp, c.available, c.reason])).toEqual([[10, true, null], [20, false, 'short'], [30, false, 'short'], ['end', true, null]]);
    expect(readMetric(m, A, 'gold', 20).value).toBeNull();
    expect(readMetric(m, A, 'kills', 30).value).toBeNull();
  });

  it('no replay: only the end; every timeline metric is null at the minutes, never 0', () => {
    const [a, b] = [unparsed.players[0], unparsed.players[5]];
    const m = { ...unparsed, duration: 40 * 60 };
    expect(checkpointsFor(m, a, b).filter((c) => c.available).map((c) => c.cp)).toEqual(['end']);
    for (const def of METRICS) expect(readMetric(m, a, def.id, 10).value, def.id).toBeNull();
    expect(readMetric(m, a, 'kills', 'end').value).toBe(a.kills);
  });
});

describe('readings', () => {
  it('real replay: per-minute values are the records, rates come from them, the end is the final total', () => {
    expect(readMetric(parsed, A, 'gold', 10)).toEqual({ value: A.goldT![10], at: 600 });
    expect(readMetric(parsed, A, 'gpm', 10).value).toBeCloseTo(A.goldT![10] / 10, 9);
    expect(readMetric(parsed, A, 'xpm', 20).value).toBeCloseTo(A.xpT![20] / 20, 9);
    expect(readMetric(parsed, A, 'lastHits', 20).value).toBe(A.lhT![20]);
    expect(readMetric(parsed, A, 'gpm', 'end').value).toBe(A.gpm);
    expect(readMetric(parsed, A, 'kills', 'end').value).toBe(A.kills);
  });

  it('final-only metrics are never shown at a minute', () => {
    for (const def of METRICS.filter((x) => x.endOnly)) {
      expect(readMetric(parsed, A, def.id, 10).value, def.id).toBeNull();
      expect(readMetric(parsed, A, def.id, 'end').value, def.id).not.toBeUndefined();
    }
  });

  it('counts of events up to the moment: kills, deaths, buybacks', () => {
    const a = player(0, { killTimes: [100, 500, 700, 1300], deathTimes: [650, 1250], buybackTimes: [1260] });
    const m = match(40, [a, ...parsed.players.slice(1)]);
    expect([10, 20, 30].map((cp) => readMetric(m, a, 'kills', cp as 10).value)).toEqual([2, 3, 4]);
    expect(readMetric(m, a, 'deaths', 10).value).toBe(0);
    expect(readMetric(m, a, 'deaths', 30).value).toBe(2);
    expect(readMetric(m, a, 'buybacks', 20).value).toBe(0);
    expect(readMetric(m, a, 'buybacks', 30).value).toBe(1);
  });

  it('buybacks: an empty log is a confirmed 0, a missing log is unknown — never 0', () => {
    const none = player(0, { buybackTimes: [] });
    const unknown = player(1, { buybackTimes: null });
    const m = match(40, [none, unknown, ...parsed.players.slice(2)]);
    for (const cp of [10, 30, 'end'] as const) {
      expect(readMetric(m, none, 'buybacks', cp).value, String(cp)).toBe(0);
      expect(readMetric(m, unknown, 'buybacks', cp).value, String(cp)).toBeNull();
    }
  });

  it('average time alive: game time minus time dead, per life — at the end only, and only with time dead known', () => {
    const a = player(0, { deaths: 3, deathTimes: [600, 1200, 1800], deadSeconds: 200 });
    const m = match(40, [a, ...parsed.players.slice(1)]);
    expect(readMetric(m, a, 'lifeTime', 'end').value).toBe((2400 - 200) / 4);
    // elapsed time per life is not time alive: no value at a minute
    expect(readMetric(m, a, 'lifeTime', 30).value).toBeNull();
    expect(readMetric(m, player(0, { deaths: 3, deathTimes: [600, 1200, 1800], deadSeconds: null }), 'lifeTime', 'end').value).toBeNull();
  });

  it('dead when the game ended: the number of lives is unknown, so no exact-looking average', () => {
    const m = match(40, parsed.players);
    const end = 2400;
    const diedLast = (t: number, o: Partial<MatchPlayer> = {}) => player(0, { deaths: 2, deathTimes: [900, t], deadSeconds: 120, buybackTimes: [], ...o });
    // died 30 s before the end — maybe still dead: unknown
    expect(livesOf(m, diedLast(end - 30))).toBeNull();
    expect(readMetric(m, diedLast(end - 30), 'lifeTime', 'end').value).toBeNull();
    // long enough before the end to have respawned: deaths + 1 lives
    expect(livesOf(m, diedLast(end - RESPAWN_MAX))).toBe(3);
    // bought back after the last death: alive again
    expect(livesOf(m, diedLast(end - 30, { buybackTimes: [end - 20] }))).toBe(3);
    // no deaths: one life, the whole game
    expect(livesOf(m, player(0, { deaths: 0, deathTimes: [] }))).toBe(1);
    // deaths but no death times (no replay): unknown
    expect(livesOf(m, player(0, { deaths: 2, deathTimes: null }))).toBeNull();
  });

  it('the end of a series says when it was taken', () => {
    const r = readMetric(parsed, A, 'gold', 'end');
    expect(r.at).toBe((A.goldT!.length - 1) * 60);
  });
});

describe('the moment shown for a pair', () => {
  it('a new pair keeps the moment when both have it, falls back to the end when one does not', () => {
    const withTimeline = [A, B];
    expect(shownCheckpoint(parsed, withTimeline[0], withTimeline[1], 30)).toBe(30);
    // the second player of the new pair has no per-minute records
    const noTimeline = player(5, { goldT: null, xpT: null, lhT: null });
    expect(shownCheckpoint(parsed, A, noTimeline, 30)).toBe('end');
    expect(shownCheckpoint(parsed, A, noTimeline, 10)).toBe('end');
    // a record that stops before the minute (the player left) counts as missing there
    const short = player(5, { goldT: B.goldT!.slice(0, 15) });
    expect(shownCheckpoint(parsed, A, short, 10)).toBe(10);
    expect(shownCheckpoint(parsed, A, short, 20)).toBe('end');
  });
  it('a game shorter than the moment: the end; no pair yet: the moment stays as asked', () => {
    expect(shownCheckpoint({ ...parsed, duration: 25 * 60 }, A, B, 30)).toBe('end');
    expect(shownCheckpoint(parsed, A, null, 30)).toBe(30);
    expect(shownCheckpoint(parsed, A, B, 'end')).toBe('end');
  });
});

describe('who led', () => {
  const series = (vals: number[]) => vals;
  it('a lead counts past the margin; inside it the leader keeps it — no flapping; changes are a ↔ b', () => {
    const a = player(0, { goldT: series([0, 1000, 2000, 3000, 4000, 5000, 6000, 7000]) });
    const b = player(5, { goldT: series([0, 700, 2100, 2900, 4600, 5100, 5400, 7500]) });
    // diff: 0, 300, -100, 100, -600, -100, 600, -500
    const adv = advantage(a, b, 'gold')!;
    expect(adv.diff).toEqual([0, 300, -100, 100, -600, -100, 600, -500]);
    expect(adv.stretches.map((s) => [s.leader, s.from, s.to])).toEqual([[null, 0, 0], ['a', 1, 3], ['b', 4, 5], ['a', 6, 6], ['b', 7, 7]]);
    expect(adv.changes).toEqual([4, 6, 7]);
    expect(LEAD_MARGIN.gold).toBe(300);
  });

  it('no series, no lead', () => {
    expect(advantage(unparsed.players[0], unparsed.players[5], 'gold')).toBeNull();
  });

  it('moments near a change: only those either player took part in, before it', () => {
    const ev = (id: string, time: number, involved: number[]) => ({ id, time, involved }) as unknown as KeyMoment;
    const list = [ev('x', 600, [0]), ev('y', 700, [3]), ev('z', 760, [5]), ev('w', 900, [0])];
    expect(momentsNear(list, 13, [0, 5]).map((e) => e.id)).toEqual(['x', 'z']);
  });
});

describe('items', () => {
  it('key items of both, in the order first bought; components dropped once built', () => {
    const a = player(0, { purchases: [{ key: 'tango', time: -80 }, { key: 'broadsword', time: 500 }, { key: 'bfury', time: 820 }, { key: 'black_king_bar', time: 1300 }] });
    const b = player(5, { purchases: [{ key: 'bfury', time: 980 }, { key: 'manta', time: 1200 }] });
    const comps = new Map([['bfury', ['broadsword', 'claymore', 'quelling_blade']]]);
    expect(itemTimings(a, b, comps)).toEqual([
      { key: 'bfury', a: 820, b: 980 }, { key: 'manta', a: null, b: 1200 }, { key: 'black_king_bar', a: 1300, b: null },
    ]);
    expect(itemTimings(player(0, { purchases: null }), b)).toBeNull();
  });
});

describe('findings', () => {
  it('only what the data shows: early gold, the lead change with its moments, a shared item, at most four', () => {
    const gold = (v: number[]) => Array.from({ length: 31 }, (_, i) => v[Math.min(i, v.length - 1)] * i);
    // treads are shared too, and sooner, but say little: the finding is about the Battle Fury
    const a = player(0, { goldT: gold([600, 600, 600, 600, 600, 600, 600, 600, 600, 600, 600, 450]), xpT: gold([600]), lhT: gold([8]), purchases: [{ key: 'power_treads', time: 400 }, { key: 'bfury', time: 800 }] });
    const b = player(5, { goldT: gold([500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 700]), xpT: gold([600]), lhT: gold([6]), purchases: [{ key: 'power_treads', time: 600 }, { key: 'bfury', time: 950 }] });
    const m = match(30, [a, parsed.players[1], parsed.players[2], parsed.players[3], parsed.players[4], b, ...parsed.players.slice(6)]);
    const ev = [{ id: 'fight-1500', time: 1500, involved: [5] }] as unknown as KeyMoment[];
    const ins = insights(m, a, b, ev);
    expect(ins.length).toBeLessThanOrEqual(4);
    expect(ins[0]).toMatchObject({ kind: 'earlyGold', who: 'a', n: 1000 });
    const lc = ins.find((x) => x.kind === 'leadChange')!;
    expect(lc.who).toBe('b');
    expect(lc.minute).toBeGreaterThan(10);
    expect(ins.find((x) => x.kind === 'item')).toMatchObject({ who: 'a', item: 'bfury', times: [800, 950] });
    expect(ins.find((x) => x.kind === 'earlyFarm')).toMatchObject({ who: 'a', n: 20 });
  });

  it('nothing to say when the two are level', () => {
    const same = (slot: number) => player(slot, { goldT: [0, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 4500, 5000], xpT: [0, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 4500, 5000], lhT: [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50], kills: 2, assists: 3 });
    const a = same(0), b = same(5);
    const m = { ...match(10, [a, ...parsed.players.slice(1, 5), b, ...parsed.players.slice(6)]), radiantScore: 10, direScore: 10 };
    expect(insights(m, a, b, [])).toEqual([]);
  });
});

describe('who to compare', () => {
  const pos = positions(parsed);
  it('you against the enemy at your position — only with positions from the lanes', () => {
    const [a, b] = defaultPair(parsed, 0, pos.bySlot, false);
    expect(a).toBe(0);
    expect(parsed.players[b!].radiant).toBe(false);
    expect(pos.bySlot.get(b!)).toBe(pos.bySlot.get(0));
    expect(defaultPair(parsed, 0, pos.bySlot, true)).toEqual([0, null]);
    expect(defaultPair(parsed, null, pos.bySlot, false)).toEqual([null, null]);
  });
  it('quick pairs: the two at a position', () => {
    const mids = atPosition(parsed, 2, pos.bySlot)!;
    expect(parsed.players[mids[0]].radiant && !parsed.players[mids[1]].radiant).toBe(true);
    expect(opponentOf(parsed, mids[0], pos.bySlot)).toBe(mids[1]);
  });
});
