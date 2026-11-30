import { describe, expect, it } from 'vitest';
import parsedRaw from '../fixtures/parsed-ranked.json';
import unparsedRaw from '../fixtures/unparsed-ranked.json';
import turboRaw from '../fixtures/turbo.json';
import heroesRaw from '../../../public/data/heroes.json';
import { normalizeMatch as normalizeRaw, type RawMatch } from '../normalize';
import type { MatchModel } from '../model';
import { verdict, swings } from '../analyze/story';
import { fights, type FightSummary } from '../analyze/fights';
import { laning } from '../analyze/lanes';
import { deaths } from '../analyze/deaths';
import { positions } from '../analyze/players';
import type { PersonalReview } from '../review';
import { evidenceFor, getMatchKeyMoments, matchOverview, MOMENTS, performanceVerdict, type KeyMoment, type SummaryInput } from './index';

const keyOf = (id: number) => (heroesRaw as { id: number; key: string }[]).find((h) => h.id === id)?.key;
const normalizeMatch = (raw: RawMatch) => normalizeRaw(raw, keyOf);
const inputOf = (m: MatchModel, over: Partial<SummaryInput> = {}): SummaryInput => ({
  m, verdict: verdict(m), swings: swings(m), fights: fights(m), laning: laning(m), deaths: deaths(m), pos: positions(m).bySlot, ...over,
});
const parsed = normalizeMatch(parsedRaw as unknown as RawMatch);

describe('match overview', () => {
  it('real parsed match: the winner, a reason and only facts from the data; same input, same answer', () => {
    const x = inputOf(parsed);
    const o = matchOverview(x);
    expect(o.winner).toBe(parsed.radiantWin ? 'radiant' : 'dire');
    expect(o.reason).not.toBe('none');
    expect(o.confidence).toBe(1);
    expect(o.facts.length).toBeLessThanOrEqual(3);
    const decided = x.fights.filter((f) => f.radiantWon != null);
    for (const f of o.facts) if (f.kind === 'fights') expect(f.total).toBe(decided.length);
    expect(matchOverview(inputOf(parsed))).toEqual(o);
  });

  it('no timeline, no fights: a lower confidence and no invented reason beyond the kill score', () => {
    const m = normalizeMatch(unparsedRaw as unknown as RawMatch);
    const o = matchOverview(inputOf(m));
    expect(o.confidence).toBeLessThan(1);
    if (!m.goldAdv) expect(o.reason).toBe('none');
  });

  const withAdv = (adv: number[], extra: Partial<MatchModel> = {}) => ({ ...parsed, radiantWin: true, duration: adv.length * 60, goldAdv: adv, ...extra }) as MatchModel;

  it('comeback: the winner was far behind', () => {
    const m = withAdv([0, -2000, -6000, -8000, -4000, 0, 3000, 9000]);
    const o = matchOverview(inputOf(m));
    expect(o.reason).toBe('comeback');
    expect(o.facts[0]).toEqual({ kind: 'deficit', gold: 8000 });
  });

  it('stomp: never behind, a big lead', () => {
    const o = matchOverview(inputOf(withAdv([0, 1000, 5000, 9000, 16000, 20000])));
    expect(o.reason).toBe('stomp');
    expect(o.facts[0]).toMatchObject({ kind: 'lead', gold: 20000, minute: 5 });
  });

  it('the late game: even at minute 30, won after 40', () => {
    const adv = Array.from({ length: 45 }, (_, i) => (i < 30 ? (i % 2 ? 1500 : -1500) : 1500 + (i - 30) * 600));
    const m = withAdv(adv, { teamfights: [], objectives: [] });
    const x = inputOf(m, { fights: [], laning: null });
    expect(matchOverview(x).reason).toBe('lateGame');
  });

  it('objectives: the winner took most Roshans', () => {
    const adv = Array.from({ length: 35 }, (_, i) => (i < 12 ? -500 : 4000 + i * 100));
    const rosh = [{ time: 900, kind: 'roshan', radiant: true }, { time: 1600, kind: 'roshan', radiant: true }, { time: 2000, kind: 'barracks', radiant: true }] as MatchModel['objectives'];
    const m = withAdv(adv, { objectives: rosh });
    const o = matchOverview(inputOf(m, { fights: [], laning: null }));
    expect(o.reason).toBe('objectives');
    expect(o.facts).toEqual(expect.arrayContaining([{ kind: 'roshan', n: 2 }, { kind: 'barracks', n: 1 }]));
  });
});

const fight = (start: number, o: Partial<FightSummary> = {}): FightSummary => ({
  start, end: start + 20, radiantDeaths: 0, direDeaths: 3, goldSwing: 2500, radiantWon: true, decisive: false, dead: [5, 6, 7], killers: [{ slot: 0, kills: 2 }, { slot: 1, kills: 1 }], topDamage: 0, damage: [], buybacks: [], pairs: [], unattributed: [], ...o,
});

describe('key moments', () => {
  it('real parsed match: up to three, game order, apart, strong enough, pointing at the analysis', () => {
    const x = inputOf(parsed);
    const ms = getMatchKeyMoments(x);
    expect(ms.length).toBeGreaterThan(0);
    expect(ms.length).toBeLessThanOrEqual(MOMENTS.max);
    for (let i = 1; i < ms.length; i++) {
      expect(ms[i].time).toBeGreaterThan(ms[i - 1].time);
      expect(ms[i].time - ms[i - 1].time).toBeGreaterThan(MOMENTS.apart);
    }
    for (const k of ms) {
      expect(k.impact).toBeGreaterThanOrEqual(MOMENTS.minImpact);
      if (k.kind === 'fight') expect(x.fights.some((f) => f.start === k.time)).toBe(true);
      expect(['fights', 'deaths', 'objectives', 'economy']).toContain(k.target.slide);
    }
    expect(getMatchKeyMoments(inputOf(parsed))).toEqual(ms);
  });

  const base = (fs: FightSummary[], objectives: MatchModel['objectives'] = []) => {
    const m = { ...parsed, objectives, goldAdv: null } as MatchModel;
    return inputOf(m, { fights: fs, swings: [], deaths: null, pos: new Map([[5, 1], [6, 2], [7, 5]]) as SummaryInput['pos'] });
  };

  it('a fight and the Roshan right after it are one moment, the fight scored with what followed', () => {
    const ms = getMatchKeyMoments(base([fight(1200)], [{ time: 1260, kind: 'roshan', radiant: true }]));
    expect(ms).toHaveLength(1);
    expect(ms[0]).toMatchObject({ kind: 'fight', time: 1200, side: 'radiant', followUp: { roshan: 1 }, coreDeaths: [5, 6] });
    // 3 deaths + 2.5 (gold) + 2 cores + 3 (Roshan)
    expect(ms[0].impact).toBeCloseTo(10.5);
  });

  it('small fights and trades do not make the list; fewer cards rather than a made-up one', () => {
    const tiny = fight(600, { direDeaths: 1, radiantDeaths: 1, goldSwing: 100, radiantWon: null, dead: [0, 5], killers: [] });
    const weak = fight(1500, { direDeaths: 3, goldSwing: 0, dead: [7, 8, 9] });
    expect(getMatchKeyMoments(base([tiny, weak]))).toEqual([]);
  });

  it('the three strongest, shown in game order', () => {
    const fs = [fight(600), fight(1200, { goldSwing: 6000 }), fight(1800, { goldSwing: 500 }), fight(2400, { goldSwing: 4000 })];
    const ms = getMatchKeyMoments(base(fs));
    expect(ms.map((k) => k.time)).toEqual([600, 1200, 2400]);
  });

  it('a barracks push is a moment of its own', () => {
    const obj = [{ time: 2000, kind: 'barracks', radiant: false }, { time: 2030, kind: 'barracks', radiant: false }, { time: 2080, kind: 'barracks', radiant: false }] as MatchModel['objectives'];
    const ms = getMatchKeyMoments(base([], obj));
    expect(ms).toHaveLength(1);
    expect(ms[0]).toMatchObject({ kind: 'push', side: 'dire', followUp: { barracks: 3 }, target: { slide: 'objectives' } });
  });

  it('Turbo and unparsed matches do not break it', () => {
    for (const raw of [turboRaw, unparsedRaw]) {
      const ms = getMatchKeyMoments(inputOf(normalizeMatch(raw as unknown as RawMatch)));
      expect(Array.isArray(ms)).toBe(true);
      expect(ms.length).toBeLessThanOrEqual(3);
    }
  });
});

describe('personal part', () => {
  const reading = (id: string, beats: number) => ({ id, value: 1, usual: 1, beats, sample: 20 }) as PersonalReview['readings'][number];
  const review = (rs: PersonalReview['readings'], improve: string | null = null, good: string | null = null): PersonalReview => ({
    kind: 'personal', heroId: 1, position: 1, minutes: 40, win: true, basis: 'hero', sample: 40, readings: rs,
    good: good ? rs.find((r) => r.id === good)! : null, improve: improve ? rs.find((r) => r.id === improve)! : null, focus: (improve ?? 'steady') as PersonalReview['focus'],
  });

  it('a verdict from the review numbers, not from the result', () => {
    expect(performanceVerdict(review([reading('gpm', 0.9), reading('damage', 0.8), reading('deaths', 0.5)]))).toBe('strong');
    expect(performanceVerdict(review([reading('gpm', 0.1), reading('deaths', 0.2), reading('ka', 0.5)]))).toBe('below');
    expect(performanceVerdict(review([reading('gpm', 0.9), reading('deaths', 0.1)]))).toBe('mixed');
    expect(performanceVerdict(review([reading('gpm', 0.5), reading('deaths', 0.55)]))).toBe('average');
  });

  it('the problem and the strength point at the moments that show them — or at nothing', () => {
    const moments = [
      { id: 'fight-600', kind: 'fight', time: 600, impact: 6, dead: [0, 5], killers: [6], involved: [0, 5, 6] },
      { id: 'fight-1200', kind: 'fight', time: 1200, impact: 5, dead: [7], killers: [0], involved: [0, 7] },
      { id: 'roshan-1300', kind: 'roshan', time: 1300, impact: 3, dead: [], killers: [], involved: [] },
    ] as unknown as KeyMoment[];
    const deathsReview = review([reading('deaths', 0.1), reading('damage', 0.9)], 'deaths', 'damage');
    expect(evidenceFor(deathsReview, 0, moments)).toEqual({ improve: { kind: 'diedIn', momentIds: ['fight-600'] }, good: { kind: 'killedIn', momentIds: ['fight-1200'] } });
    expect(evidenceFor(review([reading('ka', 0.1)], 'ka'), 3, moments).improve).toEqual({ kind: 'absentFrom', momentIds: ['fight-600', 'fight-1200'] });
    expect(evidenceFor(review([reading('gpm', 0.1)], 'gpm'), 0, moments)).toEqual({ good: null, improve: null });
  });

  it('evidence from all the match events: costly deaths count, small fights and fights with damage dealt are not "absent", at most four', () => {
    const ev = (id: string, kind: string, time: number, impact: number, o: object = {}) =>
      ({ id, kind, time, impact, dead: [], killers: [], involved: [], ...o }) as unknown as KeyMoment;
    const events = [
      ev('fight-100', 'fight', 100, 2.5),
      ev('fight-200', 'fight', 200, 5, { involved: [3] }), // dealt damage: took part
      ev('death-300', 'death', 300, 4, { dead: [3], involved: [3] }),
      ...[400, 500, 600, 700, 800].map((t) => ev(`fight-${t}`, 'fight', t, 4 + t / 100)),
    ];
    const r = evidenceFor(review([reading('ka', 0.1)], 'ka'), 3, events);
    expect(r.improve).toEqual({ kind: 'absentFrom', momentIds: ['fight-500', 'fight-600', 'fight-700', 'fight-800'] });
    expect(evidenceFor(review([reading('deaths', 0.1)], 'deaths'), 3, events).improve).toEqual({ kind: 'diedIn', momentIds: ['death-300'] });
  });
});
