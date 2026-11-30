import { describe, expect, it } from 'vitest';
import parsedRaw from '../fixtures/parsed-ranked.json';
import unparsedRaw from '../fixtures/unparsed-ranked.json';
import turboRaw from '../fixtures/turbo.json';
import heroesRaw from '../../../public/data/heroes.json';
import { normalizeMatch as normalizeRaw, type RawMatch } from '../normalize';
import type { MatchModel } from '../model';
import { verdict, swings, type Swing } from '../analyze/story';
import { fights, type FightSummary } from '../analyze/fights';
import { laning } from '../analyze/lanes';
import { deaths, type DeathCost, type DeathsSummary } from '../analyze/deaths';
import { positions } from '../analyze/players';
import { evidenceFor, feedLimit, feedOf, getMatchEvents, mineOf, sentimentFor, shownElsewhere, topMoments, type KeyMoment, type SummaryInput } from './index';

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
  start, end: start + 20, radiantDeaths: 0, direDeaths: 3, goldSwing: 2500, radiantWon: true, decisive: false, dead: [5, 6, 7], killers: [{ slot: 0, kills: 2 }, { slot: 1, kills: 1 }], topDamage: 0, damage: [], buybacks: [], pairs: [], unattributed: [], ...o,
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
      expect(['fights', 'deaths', 'objectives', 'economy']).toContain(e.target.slide);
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

describe('my moments: a confirmed action, not a team objective', () => {
  it('damage dealt in a fight counts; a stray hit does not', () => {
    const damage = [0, 0, 150, 900, 0, 3000, 0, 0, 0, 0];
    const [e] = getMatchEvents(empty({ fights: [fight(600, { damage })] }));
    expect(e.dealt).toEqual([3, 5]);
    expect(mineOf([e], 3)).toEqual([e]);
    expect(mineOf([e], 2)).toEqual([]);
  });

  it('Roshan and pushes are the team\'s: only the Aegis holder or the hero who last-hit the building is in them', () => {
    const objectives = [
      { time: 1500, kind: 'roshan', radiant: true, by: 2 },
      { time: 2000, kind: 'barracks', radiant: true, by: 1 },
      { time: 2030, kind: 'barracks', radiant: true },
      { time: 2500, kind: 'roshan', radiant: true },
    ] as MatchModel['objectives'];
    const ev = getMatchEvents(empty({ m: { ...parsed, duration: 2600, objectives, teamfights: [] } as MatchModel }));
    const byId = Object.fromEntries(ev.map((e) => [e.id, e]));
    expect(byId['roshan-1500'].involved).toEqual([2]);
    expect(byId['push-2000'].involved).toEqual([1]);
    expect(byId['roshan-2500'].involved).toEqual([]);
    for (const slot of [0, 3, 4]) expect(mineOf(ev, slot)).toEqual([]);
  });

  it('the real replay: Aegis pickups and building last hits are read from the log', () => {
    const rosh = parsed.objectives.filter((o) => o.kind === 'roshan');
    expect(rosh.length).toBeGreaterThan(0);
    expect(rosh.every((o) => o.by == null || (o.by >= 0 && o.by <= 9 && parsed.players[o.by].radiant === o.radiant))).toBe(true);
    expect(rosh.some((o) => o.by != null)).toBe(true);
    const rax = parsed.objectives.filter((o) => o.kind === 'barracks' && o.by != null);
    expect(rax.every((o) => parsed.players[o.by!].radiant === o.radiant)).toBe(true);
  });
});

describe('a follow-up already shown as its own card is not repeated', () => {
  it('the fight before a Roshan / barracks push does not mention them when their cards are on screen', () => {
    const objectives = [{ time: 640, kind: 'roshan', radiant: true }, { time: 660, kind: 'barracks', radiant: true }, { time: 670, kind: 'tower', radiant: true }] as MatchModel['objectives'];
    const ev = getMatchEvents(empty({ m: { ...parsed, objectives, teamfights: [] } as MatchModel, fights: [fight(600)] }));
    const f = ev.find((e) => e.kind === 'fight')!;
    expect(f.followUp).toMatchObject({ roshan: 1, barracks: 1, towers: 1 });
    expect(shownElsewhere(f, ev)).toEqual({ roshan: true, barracks: true });
    expect(shownElsewhere(f, [f])).toEqual({ roshan: false, barracks: false });
    // the enemy's Roshan is not this fight's follow-up
    expect(shownElsewhere(f, ev.map((e) => (e.kind === 'roshan' ? { ...e, side: 'dire' as const } : e)))).toMatchObject({ roshan: false });
  });
});

describe('unparsed and Turbo matches', () => {
  const unparsed = normalizeRaw(unparsedRaw as unknown as RawMatch, keyOf);
  it('unparsed: no events at all — no feed, no top three, no evidence — rather than made-up ones', () => {
    expect(unparsed.parsed).toBe(false);
    for (const m of [unparsed, { ...unparsed, duration: 2700 } as MatchModel]) {
      const ev = getMatchEvents(inputOf(m));
      expect(ev).toEqual([]);
      expect(feedOf(ev, m.duration / 60)).toEqual([]);
      expect(topMoments(ev)).toEqual([]);
      expect(mineOf(ev, 0)).toEqual([]);
    }
  });

  it('only logged objectives, no replay data: Roshan and pushes, never fights, deaths or swings', () => {
    const objectives = [{ time: 1200, kind: 'roshan', radiant: false }, { time: 1900, kind: 'barracks', radiant: false }] as MatchModel['objectives'];
    const ev = getMatchEvents(inputOf({ ...unparsed, duration: 2400, objectives } as MatchModel));
    expect(ev.map((e) => e.kind)).toEqual(['roshan', 'push']);
    expect(ev.every((e) => e.confidence === 1 && e.involved.length === 0)).toBe(true);
  });

  it('Turbo: events within the short game, the shorter feed', () => {
    const turbo = normalizeRaw(turboRaw as unknown as RawMatch, keyOf);
    const ev = getMatchEvents(inputOf(turbo));
    expect(ev.every((e) => e.time <= turbo.duration)).toBe(true);
    expect(feedOf(ev, turbo.duration / 60).length).toBeLessThanOrEqual(feedLimit(turbo.duration / 60) + ev.filter((e) => e.kind === 'roshan' || e.kind === 'push').length);
  });
});

it('the review evidence can point at any event of the match, not only the top three', () => {
  const ev = getMatchEvents(inputOf(parsed));
  const top = new Set(topMoments(ev).map((e) => e.id));
  const slot = [...Array(10).keys()].find((s) => ev.some((e) => e.dead.includes(s) && !top.has(e.id)))!;
  const r = { kind: 'personal', readings: [], good: null, improve: { id: 'deaths' } } as unknown as Parameters<typeof evidenceFor>[0];
  const ids = evidenceFor(r, slot, ev).improve!.momentIds;
  expect(ids.some((id) => !top.has(id))).toBe(true);
  expect(ids.length).toBeLessThanOrEqual(4);
});

describe('who did it: only a hero of the side that gained it', () => {
  const raw = parsedRaw as unknown as RawMatch;
  const withObjectives = (objectives: NonNullable<RawMatch['objectives']>) => normalizeRaw({ ...raw, objectives } as RawMatch, keyOf);

  it('a deny of your own building is not your last hit on it', () => {
    const m = withObjectives([
      // a Radiant hero (player_slot 2) last-hits a Radiant barracks: a deny — Dire gained it
      { time: 2000, type: 'building_kill', key: 'npc_dota_goodguys_melee_rax_mid', unit: 'npc_dota_hero_x', slot: 2, player_slot: 2 },
      // a Dire hero (player_slot 130 → slot 7) takes it: theirs
      { time: 2010, type: 'building_kill', key: 'npc_dota_goodguys_range_rax_mid', unit: 'npc_dota_hero_y', slot: 7, player_slot: 130 },
    ]);
    const [deny, take] = m.objectives;
    expect(deny).toMatchObject({ kind: 'barracks', radiant: false });
    expect(deny.by).toBeUndefined();
    expect(take).toMatchObject({ kind: 'barracks', radiant: false, by: 7 });
  });

  it('the Aegis goes to the Roshan of its own side only; a stolen Aegis is not taking Roshan', () => {
    const m = withObjectives([
      { time: 1500, type: 'CHAT_MESSAGE_ROSHAN_KILL', team: 2 },
      { time: 1502, type: 'CHAT_MESSAGE_AEGIS', slot: 6, player_slot: 129 }, // a Dire hero: not this Radiant Roshan's
      { time: 2500, type: 'CHAT_MESSAGE_ROSHAN_KILL', team: 3 },
      { time: 2503, type: 'CHAT_MESSAGE_AEGIS_STOLEN', slot: 1, player_slot: 1 },
      { time: 3000, type: 'CHAT_MESSAGE_ROSHAN_KILL', team: 3 },
      { time: 3002, type: 'CHAT_MESSAGE_AEGIS', slot: 8, player_slot: 131 },
    ]);
    const rosh = m.objectives.filter((o) => o.kind === 'roshan');
    expect(rosh.map((o) => [o.radiant, o.by])).toEqual([[true, undefined], [false, undefined], [false, 8]]);
    // so nobody on the wrong side has these Roshans in "my moments"
    const ev = getMatchEvents(inputOf(m, { fights: [], swings: [], deaths: null }));
    expect(mineOf(ev, 6)).toEqual([]);
    expect(mineOf(ev, 1)).toEqual([]);
    expect(mineOf(ev, 8).map((e) => e.id)).toEqual(['roshan-3000']);
  });
});
