import { describe, expect, it } from 'vitest';
import type { Hero } from '../types';
import type { WrappedData, WrappedYear } from './api';
import { archetypeOf, buildStory, heroBenchmark } from './story';
import { wrappedStats, type WrappedInput, type WrappedMatchRow } from './stats';
import { makeFmt, rankName, tr, WRAPPED_KEYS } from './strings';
import { isWrappedUrl, wrappedPath } from './entry';

/* Anonymised fixtures: made-up players, real hero ids only for roles. */
const ME = 1000;
const hero = (id: number, name: string, roles: string[], pubPick = 500000, pubWin = 250000): Hero => ({
  id, key: `npc_dota_hero_${name.toLowerCase()}`, name, primaryAttr: 'str', attackType: 'Melee', roles, img: '', icon: '', proPick: 0, proWin: 0, pubPick, pubWin, nameRu: name,
});
const HEROES = new Map<number, Hero>([
  [1, hero(1, 'Carryman', ['Carry', 'Escape'], 400000, 192000)], // 48 %
  [2, hero(2, 'Helper', ['Support', 'Disabler'])],
  [3, hero(3, 'Mid', ['Nuker'])],
  [4, hero(4, 'Tiny', ['Support'], 500, 250)], // too few public matches
]);

let id = 1;
const at = (month: number, day: number, hour = 15) => Date.UTC(2026, month, day, hour) / 1000;
const m = (start: number, win: boolean, over: Partial<WrappedMatchRow> = {}): WrappedMatchRow => ({
  match_id: id++, start_time: start, player_slot: 0, radiant_win: win, hero_id: 1, duration: 2400, game_mode: 22, lobby_type: 7,
  kills: 8, deaths: 4, assists: 10, gold_per_min: 550, xp_per_min: 600, hero_damage: 25000, ...over,
});

function data(matches: WrappedMatchRow[], over: Partial<WrappedInput> = {}, people: WrappedData['people'] = {}): WrappedData {
  const stats = wrappedStats({ accountId: ME, matches, year: 2026, timeZone: 'UTC', now: at(11, 31, 23), ...over });
  return {
    v: 1, key: `${ME}:2026:UTC:${stats.mode}`, stats, player: { accountId: ME, name: 'Player', avatar: null, rankTier: 54, hidden: false }, people,
    source: { fetchedAt: 0, received: matches.length, history: 'full', request: { days: 1, from: 0, to: 0 }, sample: null, endpoints: { profile: 'ok', matches: 'ok', ratings: 'ok', people: 'skipped' } },
    stale: false,
  };
}

/** n matches spread over the year, wins every other one. */
const year = (n: number, over: (i: number) => Partial<WrappedMatchRow> = () => ({})) =>
  Array.from({ length: n }, (_, i) => m(at(Math.floor((i * 12) / n), 1 + (i % 27)), i % 2 === 0, over(i)));

/** The three views of one set of rows, as the loader gives them. */
const yearOf = (matches: WrappedMatchRow[], over: Partial<WrappedInput> = {}): WrappedYear => ({
  all: data(matches, { ...over, mode: 'all' }),
  normal: data(matches, { ...over, mode: 'normal' }),
  turbo: data(matches, { ...over, mode: 'turbo' }),
});
const story = (matches: WrappedMatchRow[], over: Partial<WrappedInput> = {}) => buildStory(yearOf(matches, over), HEROES);
const kinds = (matches: WrappedMatchRow[], over: Partial<WrappedInput> = {}) => story(matches, over).slides.map((s) => s.kind);
const TURBO = { game_mode: 23, lobby_type: 0 } as const;

describe('wrapped story: which screens', () => {
  it('no matches: no story at all (the page shows the empty state)', () => {
    expect(story([]).slides).toEqual([]);
  });

  it('normal games only: the year, then its records and progress (no part header, no mode tags)', () => {
    const heroes = { 0: { account_id: ME, hero_id: 1 }, 1: { account_id: 2001, hero_id: 2 }, 128: { account_id: 2002, hero_id: 3 } };
    const st = story(year(60, () => ({ heroes })), { ratings: [{ time: at(1, 1), rank_tier: 52 }, { time: at(9, 1), rank_tier: 61 }] });
    expect(st.slides.map((s) => s.kind)).toEqual([
      'intro', 'quizMore', 'grind', 'kda', 'quizMore', 'damage', 'economy', 'typical', 'quizHero', 'main', 'months', 'rhythm', 'clock', 'moments',
      'rivals', 'squad', 'strength', 'legendary', 'evolution', 'badges', 'legacy',
    ]);
    // the quizzes come before what they ask about
    expect(st.slides.find((s) => s.kind === 'quizMore')).toMatchObject({ metric: 'matches', value: 60 });
    expect(st.slides.find((s) => s.kind === 'quizHero')).toMatchObject({ answer: 1 });
    expect(st.mixed).toBe(false);
    expect(st.sections).toEqual(['normal']);
    expect(st.slides.find((s) => s.kind === 'intro')).toMatchObject({ split: null });
  });

  it('both modes: everything together first, then a part for normal games and one for Turbo', () => {
    const rows = [...year(40), ...year(30, () => TURBO)];
    const st = story(rows, { ratings: [{ time: at(1, 1), rank_tier: 52 }, { time: at(9, 1), rank_tier: 61 }] });
    const ks = st.slides.map((s) => `${s.scope}:${s.kind}`);
    const core = ks.filter((k) => ['all:intro', 'all:grind', 'all:main', 'all:rhythm'].includes(k));
    expect(core).toEqual(['all:intro', 'all:grind', 'all:main', 'all:rhythm']);
    expect(ks.indexOf('all:rhythm')).toBeLessThan(ks.indexOf('normal:section'));
    expect(ks.filter((k) => k.endsWith(':section'))).toEqual(['normal:section', 'turbo:section']);
    expect(ks.indexOf('normal:section')).toBeLessThan(ks.indexOf('turbo:section'));
    expect(ks).toContain('normal:legendary');
    expect(ks).toContain('turbo:legendary');
    expect(ks).not.toContain('turbo:strength'); // no public benchmark for Turbo
    expect(ks[ks.length - 1]).toBe('all:legacy');
    expect(st.mixed).toBe(true);
    expect(st.slides[0]).toMatchObject({ kind: 'intro', split: { normal: 40, turbo: 30 } });
    expect(st.slides.find((s) => s.kind === 'grind')).toMatchObject({ matches: 70, split: { normal: 40, turbo: 30 } });
    expect(st.slides.find((s) => s.kind === 'section' && s.mode === 'turbo')).toMatchObject({ matches: 30 });
    const share = st.slides.find((s) => s.kind === 'section' && s.mode === 'normal');
    expect(share && 'share' in share ? share.share : 0).toBeCloseTo(57.14, 1);
    // numbers of a part come from that mode only
    expect(st.sources.turbo.stats.totals.matches).toBe(30);
    expect(st.sources.all.stats.totals.matches).toBe(70);
  });

  it('a mode with a handful of matches gets no part of its own; two small modes show the year’s records', () => {
    const few = story([...year(40), ...year(3, () => TURBO)]);
    expect(few.sections).toEqual(['normal']);
    expect(few.slides.some((s) => s.scope === 'turbo')).toBe(false);
    const tiny = story([...year(5), ...year(4, () => TURBO)]);
    expect(tiny.sections).toEqual([]);
    expect(tiny.slides.map((s) => `${s.scope}:${s.kind}`)).toEqual(['all:intro', 'all:grind', 'all:main', 'all:legendary', 'all:legacy']);
  });

  it('strength compares with the hero’s public win rate — normal games, enough of both', () => {
    const s = story(year(30)).slides.find((x) => x.kind === 'strength');
    expect(s).toMatchObject({ kind: 'strength', personal: 50, base: 48, baseSample: 400000 });
    expect(s && 'diff' in s ? s.diff : null).toBeCloseTo(2);
    // too few own matches → no strength
    expect(kinds(year(12))).not.toContain('strength');
    // a hero with too small a public sample → no strength
    expect(kinds(year(30, () => ({ hero_id: 4 })))).not.toContain('strength');
    expect(heroBenchmark(HEROES.get(4))).toBeNull();
    // Turbo: no benchmark at all
    expect(kinds(year(30, () => TURBO))).not.toContain('strength');
  });

  it('without a benchmark the best hero takes the place, if it is not the main hero', () => {
    const rows = [
      ...Array.from({ length: 14 }, (_, i) => m(at(2, 1 + i), i < 5, { hero_id: 4 })), // main, 5–9, no benchmark
      ...Array.from({ length: 11 }, (_, i) => m(at(3, 1 + i), i < 9, { hero_id: 3 })), // best, 9–2
    ];
    const st = story(rows);
    expect(st.slides.map((s) => s.kind)).toContain('best');
    expect(st.slides.find((s) => s.kind === 'best')).toMatchObject({ hero: { heroId: 3 } });
  });

  it('small years: no rhythm under 10 matches, no rivals or evolution without the data', () => {
    expect(kinds(year(5))).toEqual(['intro', 'grind', 'main', 'legendary', 'legacy']);
  });

  it('grind: time in matches from durations only; a short streak is not mentioned', () => {
    const g = story([m(at(0, 2), true, { duration: 3600 }), m(at(0, 3), false, { duration: null }), m(at(0, 4), true, { duration: 1800 })]).slides.find((s) => s.kind === 'grind');
    expect(g).toMatchObject({ matches: 3, hours: 1.5, avgMinutes: 45, streak: null });
  });

  it('streaks are flagged unverified on incomplete history', () => {
    const rows = Array.from({ length: 5 }, (_, i) => m(at(4, 1 + i), true));
    const g = (over: Partial<WrappedInput> = {}) => story(rows, over).slides.find((s) => s.kind === 'grind');
    expect(g()).toMatchObject({ streak: { length: 5 }, streakVerified: true });
    expect(g({ historyIncomplete: true })).toMatchObject({ streakVerified: false });
  });

  it('legendary: the kills record leads, records without a value are skipped', () => {
    const l = story([m(at(5, 1), true, { kills: 21, hero_damage: null, gold_per_min: null })]).slides.find((s) => s.kind === 'legendary');
    expect(l).toMatchObject({ headline: { kind: 'kills', record: { value: 21 } } });
    expect(l && 'others' in l ? l.others.map((o) => o.kind) : []).toEqual(['kda', 'longest']);
  });
});

describe('wrapped story: archetypes (first rule that fits)', () => {
  it('loyalist, grinder, night owl, chameleon, support, carry, competitor', () => {
    expect(archetypeOf(data(year(40)), HEROES)).toEqual({ id: 'loyalist', value: 100 });
    expect(archetypeOf(data(year(900, (i) => ({ hero_id: 1 + (i % 4) }))), HEROES).id).toBe('grinder');
    expect(archetypeOf(data(year(60, (i) => ({ hero_id: 1 + (i % 3), start_time: at(Math.floor(i / 6), 1 + (i % 6), 2) }))), HEROES)).toMatchObject({ id: 'nightOwl', value: 100 });
    expect(archetypeOf(data(year(60, (i) => ({ hero_id: 10 + i }))), HEROES)).toEqual({ id: 'chameleon', value: 60 });
    expect(archetypeOf(data(year(20, (i) => ({ hero_id: i % 4 === 0 ? 3 : 2 }))), HEROES)).toEqual({ id: 'support', value: 75 });
    expect(archetypeOf(data(year(20, (i) => ({ hero_id: i % 4 === 0 ? 3 : 1 }))), HEROES)).toEqual({ id: 'carry', value: 75 });
    expect(archetypeOf(data(year(8, (i) => ({ hero_id: 1 + (i % 3) }))), HEROES).id).toBe('competitor');
  });
});

describe('wrapped strings', () => {
  it('plurals in both languages', () => {
    expect(tr('en', 'grind.unit', {}, { n: 1 })).toBe('match this year');
    expect(tr('en', 'grind.unit', {}, { n: 3 })).toBe('matches this year');
    expect(tr('ru', 'grind.unit', {}, { n: 1 })).toBe('матч за год');
    expect(tr('ru', 'grind.unit', {}, { n: 3 })).toBe('матча за год');
    expect(tr('ru', 'grind.unit', {}, { n: 11 })).toBe('матчей за год');
    expect(tr('ru', 'grind.unit', {}, { n: 21 })).toBe('матч за год');
  });

  it('numbers, signs, ranks', () => {
    const ru = makeFmt('ru'), en = makeFmt('en');
    expect(en.signed(2.345)).toBe('+2.3');
    expect(ru.signed(-2.345)).toBe('−2,3');
    expect(en.month('2026-03')).toBe('March');
    expect(ru.weekday(0)).toBe('понедельник');
    expect(rankName(en, 54)).toBe('Legend 4');
    expect(rankName(ru, 80)).toBe('Титан');
  });
});

describe('wrapped entry', () => {
  it('address (the season is in season.test.ts)', () => {
    expect(isWrappedUrl('/wrapped', '')).toBe(true);
    expect(isWrappedUrl('/ru/wrapped/', '')).toBe(true);
    expect(isWrappedUrl('/en.html', '?wrapped&player=1')).toBe(true);
    expect(isWrappedUrl('/', '?player=1')).toBe(false);
    expect(wrappedPath('ru')).toBe('/ru/wrapped');
  });
});

describe('wrapped copy', () => {
  it('names no data provider on any screen (both languages)', () => {
    for (const lang of ['en', 'ru'] as const) {
      const fmt = makeFmt(lang);
      for (const key of WRAPPED_KEYS) expect(fmt.t(key).toLowerCase()).not.toContain('opendota');
    }
  });

  it('uses the same placeholders in both languages', () => {
    const names = (text: string) => [...text.matchAll(/\{(\w+)[|}]/g)].map((m) => m[1]).sort().filter((v, i, all) => all.indexOf(v) === i).join(',');
    const en = makeFmt('en'), ru = makeFmt('ru');
    for (const key of WRAPPED_KEYS) expect(`${key}: ${names(ru.t(key))}`).toBe(`${key}: ${names(en.t(key))}`);
  });

  it('fills the big-number captions from the count alone', () => {
    for (const lang of ['en', 'ru'] as const) {
      const fmt = makeFmt(lang);
      for (const key of ['mara.title', 'grind.unit'] as const) expect(fmt.t(key, {}, { n: 6 })).not.toContain('{');
    }
    expect(makeFmt('ru').t('mara.title', {}, { n: 6 })).toBe('матчей подряд за один присест');
  });
});

describe('wrapped story: quizzes and badges', () => {
  it('a quiz guess is round and clearly off the real value', async () => {
    const { quizGuess, seeded } = await import('./story');
    for (let seed = 1; seed < 40; seed++) {
      const rnd = seeded(seed);
      for (const v of [37, 412, 1937, 8_400_000]) {
        const g = quizGuess(v, rnd);
        expect(g).not.toBe(v);
        expect(Math.abs(g - v) / v).toBeGreaterThan(0.1);
      }
    }
  });

  it('the hero quiz has the main hero and three others, the same order on every visit', () => {
    const rows = [...year(20, () => ({ hero_id: 1 })), ...year(10, () => ({ hero_id: 2 })), ...year(5, () => ({ hero_id: 3 }))];
    const q = (s: ReturnType<typeof story>) => s.slides.find((x) => x.kind === 'quizHero');
    const a = q(story(rows)), b = q(story(rows));
    expect(a).toMatchObject({ answer: 1 });
    expect(a && 'options' in a ? [...a.options].sort() : []).toEqual([1, 2, 3, 4]);
    expect(a).toEqual(b);
  });

  it('badges: earned at the bar, not before, with a tier', async () => {
    const { badgesOf } = await import('./story');
    const few = badgesOf(data(year(30)));
    expect(few.find((b) => b.id === 'loyalist')).toMatchObject({ earned: true, value: 100, tier: 3 });
    expect(few.find((b) => b.id === 'noDaysOff')).toMatchObject({ earned: false, value: 30, tier: 0 });
    expect(few.find((b) => b.id === 'butcher')).toMatchObject({ earned: false, value: 8 });
    const kills = (k: number) => badgesOf(data(year(30, (i) => (i === 3 ? { kills: k } : {})))).find((b) => b.id === 'butcher');
    expect(kills(26)).toMatchObject({ earned: true, tier: 1, bar: 25 });
    expect(kills(35)).toMatchObject({ tier: 2, bar: 33 });
    expect(kills(50)).toMatchObject({ tier: 3, bar: 42 });
  });

  it('badges: a Turbo record counts for less than a normal one', () => {
    const turbo = year(30, (i) => ({ game_mode: 23, ...(i === 3 ? { kills: 40 } : {}) }));
    const normal = year(30, (i) => (i === 3 ? { kills: 34 } : {}));
    expect(story(turbo).badges.find((b) => b.id === 'butcher')).toMatchObject({ value: 30, tier: 1 });
    expect(story([...turbo, ...normal]).badges.find((b) => b.id === 'butcher')).toMatchObject({ value: 34, tier: 2 });
    expect(story(turbo).badges.find((b) => b.id === 'turbo')).toMatchObject({ value: 100, tier: 3 });
  });

  it('badges: smaller is better for the fastest win; the slide shows gold first', async () => {
    const { badgesOf, topBadges } = await import('./story');
    const fast = (min: number) => badgesOf(data(year(30, (i) => (i === 2 ? { duration: min * 60, radiant_win: true } : {})))).find((b) => b.id === 'speedrun');
    expect(fast(19)).toMatchObject({ tier: 1 });
    expect(fast(13)).toMatchObject({ tier: 3 });
    expect(fast(25)).toMatchObject({ tier: 0 });
    const top = topBadges([
      { id: 'butcher', earned: true, tier: 1, value: 26, bar: 25 },
      { id: 'rapier', earned: false, tier: 0, value: 0, bar: 1 },
      { id: 'loyalist', earned: true, tier: 3, value: 90, bar: 60 },
    ]);
    expect(top.map((b) => b.id)).toEqual(['loyalist', 'butcher']);
  });

  it('badges deal as a deck: bronze to gold, the rarest gold last, locked ones left out', async () => {
    const { dealOrder } = await import('./story');
    const deck = dealOrder([
      { id: 'rapier', earned: true, tier: 3, value: 25, bar: 20 },
      { id: 'winner', earned: true, tier: 3, value: 66, bar: 65 },
      { id: 'butcher', earned: true, tier: 1, value: 26, bar: 25 },
      { id: 'aegis', earned: false, tier: 0, value: 1, bar: 5 },
      { id: 'farmer', earned: true, tier: 2, value: 260, bar: 250 },
    ]);
    expect(deck.map((b) => b.id)).toEqual(['butcher', 'farmer', 'winner', 'rapier']);
  });
});

describe('duel of the year', () => {
  it('scores row by row: higher wins, equal is a tie, a missing side is not scored', async () => {
    const { compareYears } = await import('./duel');
    const a = data(year(40, () => ({ kills: 12 })));
    const b = data(year(20, () => ({ kills: 5, hero_damage: null as unknown as number })));
    const sa = buildStory(yearOf(year(40, () => ({ kills: 12 }))), HEROES);
    const duel = compareYears(a, sa.badges, b, sa.badges);
    const row = (id: string) => duel.rows.find((r) => r.id === id)!;
    expect(row('matches')).toMatchObject({ a: 40, b: 20, better: 'a' });
    expect(row('winrate').better).toBe('tie'); // both win every other game
    expect(row('killsRecord')).toMatchObject({ a: 12, b: 5, better: 'a' });
    expect(row('heroDamage')).toMatchObject({ b: null, better: null });
    expect(row('badges').better).toBe('tie');
    expect(duel.score.a).toBeGreaterThan(duel.score.b);
    expect(duel.winner).toBe('a');
    const back = compareYears(b, sa.badges, a, sa.badges);
    expect(back.winner).toBe('b');
    expect(back.score).toEqual({ a: duel.score.b, b: duel.score.a });
  });

  it('offers the year\'s teammates and rival, never the player, each once', async () => {
    const { duelCandidates } = await import('./duel');
    const d = data(year(10), {}, { 7: { name: 'Mate', avatar: null } });
    d.stats.social.frequentTeammate = { accountId: 7, games: 9, wins: 5, winrate: 55 };
    d.stats.social.bestTeammate = { accountId: 7, games: 9, wins: 5, winrate: 55 };
    d.stats.social.rival = { accountId: ME, games: 3, wins: 1, winrate: 33 };
    expect(duelCandidates(d)).toEqual([{ accountId: 7, name: 'Mate', avatar: null, why: 'teammate' }]);
  });
});

describe('player card rarity', () => {
  it('grows with the badges earned and their tiers', async () => {
    const { cardRarity } = await import('./story');
    const b = (tier: 0 | 1 | 2 | 3, i: number) => ({ id: `x${i}` as never, earned: tier > 0, value: 1, tier, bar: 1 });
    const deck = (tiers: (0 | 1 | 2 | 3)[]) => tiers.map(b);
    expect(cardRarity([])).toBe('common');
    expect(cardRarity(deck([1, 1, 2, 0, 0]))).toBe('common');
    expect(cardRarity(deck([3]))).toBe('rare');
    expect(cardRarity(deck([2, 2, 2, 2, 2]))).toBe('rare');
    expect(cardRarity(deck([3, 3, 3]))).toBe('epic');
    expect(cardRarity(deck(Array(12).fill(2)))).toBe('epic');
    expect(cardRarity(deck(Array(6).fill(3)))).toBe('legendary');
    expect(cardRarity(deck(Array(20).fill(2)))).toBe('legendary');
  });
});
