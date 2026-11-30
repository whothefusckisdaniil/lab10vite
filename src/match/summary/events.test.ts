import { describe, expect, it } from 'vitest';
import parsedRaw from '../fixtures/parsed-ranked.json';
import heroesRaw from '../../../public/data/heroes.json';
import { normalizeMatch as normalizeRaw, type RawMatch } from '../normalize';
import type { MatchModel } from '../model';
import { verdict, swings, type Swing } from '../analyze/story';
import { fights, type FightSummary } from '../analyze/fights';
import { laning } from '../analyze/lanes';
import { deaths, type DeathCost, type DeathsSummary } from '../analyze/deaths';
import { positions } from '../analyze/players';
import { feedLimit, feedOf, getMatchEvents, mineOf, sentimentFor, topMoments, type KeyMoment, type SummaryInput } from './index';

const keyOf = (id: number) => (heroesRaw as { id: number; key: string }[]).find((h) => h.id === id)?.key;
const parsed = normalizeRaw(parsedRaw as unknown as RawMatch, keyOf);
const inputOf = (m: MatchModel, over: Partial<SummaryInput> = {}): SummaryInput => ({
  m, verdict: verdict(m), swings: swings(m), fights: fights(m), laning: laning(m), deaths: deaths(m), pos: positions(m).bySlot, ...over,
});

/** An empty 40-minute match: only what a test adds. */
const empty = (over: Partial<SummaryInput> = {}): SummaryInput => inputOf({ ...parsed, duration: 2400, objectives: [], teamfights: [] } as MatchModel, {
  fights: [], swings: [], laning: null, deaths: null, ...over,
});
const fight = (start: number, o: Partial<FightSummary> = {}): FightSummary => ({
  start, end: start + 20, radiantDeaths: 0, direDeaths: 3, goldSwing: 2500, radiantWon: true, decisive: false, dead: [5, 6, 7], killers: [{ slot: 0, kills: 2 }, { slot: 1, kills: 1 }], topDamage: 0, buybacks: [], pairs: [], unattributed: [], ...o,
});
const costly = (time: number, o: Partial<DeathCost> = {}): DeathCost =>
  ({ slot: 0, time, took: { roshan: 1, tower: 1, barracks: 0, ancient: 0 }, noBuyback: false, score: 4, group: [0], ...o } as DeathCost);
const deathsOf = (c: DeathCost[]): DeathsSummary => ({ costly: c, buybacks: [], mostDead: null, all: [] } as unknown as DeathsSummary);
const swing = (from: number, delta: number): Swing => ({ from, to: from + 3, delta, roshan: false, towers: 0, barracks: 0, fight: null });

describe('match events engine', () => {
  it('real match: game order, unique ids, every event scored and pointing at a slide', () => {
    const ev = getMatchEvents(inputOf(parsed));
    expect(ev.length).toBeGreaterThan(0);
    expect(new Set(ev.map((e) => e.id)).size).toBe(ev.length);
    for (let i = 1; i < ev.length; i++) expect(ev[i].time).toBeGreaterThanOrEqual(ev[i - 1].time);
    for (const e of ev) {
      expect(e.impact).toBeGreaterThanOrEqual(2);
      expect(e.confidence).toBeGreaterThanOrEqual(0.5);
      expect(['fights', 'flow', 'deaths']).toContain(e.target.slide);
    }
    expect(getMatchEvents(inputOf(parsed))).toEqual(ev);
  });

  it('the summary top three are the same objects as in the event list', () => {
    const ev = getMatchEvents(inputOf(parsed));
    for (const k of topMoments(ev)) expect(ev).toContain(k);
  });

  it('a costly death outside a fight is an event; inside a fight the fight already counts it', () => {
    const outside = getMatchEvents(empty({ deaths: deathsOf([costly(900)]) }));
    expect(outside).toHaveLength(1);
    expect(outside[0]).toMatchObject({ kind: 'death', side: parsed.players[0].radiant ? 'dire' : 'radiant', death: { slot: 0 }, target: { slide: 'deaths', time: 900 } });
    const inside = getMatchEvents(empty({ fights: [fight(890)], deaths: deathsOf([costly(900)]) }));
    expect(inside.map((e) => e.kind)).toEqual(['fight']);
  });

  it('a swing explained by a fight is not a second event; the same gold counts less late in the game', () => {
    expect(getMatchEvents(empty({ fights: [fight(600)], swings: [swing(10, 4000)] })).map((e) => e.kind)).toEqual(['fight']);
    const ev = getMatchEvents(empty({ swings: [swing(10, 4000), swing(40, 4000)] }));
    expect(ev.map((e) => e.kind)).toEqual(['swing', 'swing']);
    expect(ev[0].impact).toBeGreaterThan(ev[1].impact);
  });

  it('never invents: no data, no events', () => {
    expect(getMatchEvents(empty())).toEqual([]);
  });
});

describe('key moments feed', () => {
  const ev = (id: string, kind: KeyMoment['kind'], time: number, impact: number): KeyMoment =>
    ({ id, kind, time, impact, confidence: 1, side: 'radiant', involved: [], dead: [], killers: [], buybacks: [], coreDeaths: [] } as unknown as KeyMoment);

  it('length guide by match duration', () => {
    expect([feedLimit(18), feedLimit(30), feedLimit(45), feedLimit(60)]).toEqual([5, 7, 10, 12]);
  });

  it('keeps Roshan, pushes and the two costliest deaths, fills the rest by impact, in game order', () => {
    const fightsList = Array.from({ length: 10 }, (_, i) => ev(`f${i}`, 'fight', 100 * (i + 1), 10 + i));
    const list = [...fightsList, ev('r', 'roshan', 1500, 3), ev('p', 'push', 2000, 4),
      ev('d1', 'death', 50, 3.5), ev('d2', 'death', 60, 6), ev('d3', 'death', 70, 5), ev('weak', 'fight', 80, 2.5)];
    const feed = feedOf(list, 30);
    expect(feed).toHaveLength(7);
    const ids = feed.map((e) => e.id);
    expect(ids).toEqual(expect.arrayContaining(['r', 'p', 'd2', 'd3', 'f9', 'f8', 'f7']));
    expect(ids).not.toContain('weak');
    expect(feed.map((e) => e.time)).toEqual([...feed.map((e) => e.time)].sort((a, b) => a - b));
  });

  it('my moments and sentiment from the chosen side', () => {
    const a = { ...ev('a', 'fight', 100, 5), involved: [3] };
    const b = { ...ev('b', 'fight', 200, 5), involved: [7], side: 'dire' as const };
    const c = { ...ev('c', 'fight', 300, 5), side: null };
    expect(mineOf([a, b, c], 3)).toEqual([a]);
    expect(sentimentFor(a, 'radiant')).toBe('positive');
    expect(sentimentFor(a, 'dire')).toBe('negative');
    expect(sentimentFor(b, 'dire')).toBe('positive');
    expect(sentimentFor(c, 'radiant')).toBe('neutral');
  });
});
