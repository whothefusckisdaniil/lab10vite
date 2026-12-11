import type { Hero } from '../types';
import type { PlayMode } from '../player/api';
import type { WrappedData, WrappedYear } from './api';
import type { Bucket, EnemyHeroLine, HalfStats, HeroLine, PeerLine, Record_, Streak } from './stats';
import type { HeroCount, ItemStat, Moment, Sum, WrappedExtras } from './extras';

/**
 * Wrapped story: which screens to show and with which numbers. Pure — every
 * value comes from WrappedStats (or the hero dataset for the benchmark); a
 * screen without data is left out, never filled with made-up numbers.
 */

export const STORY_CONFIG = {
  /** "Your Strength" compares the main hero with its public win rate from this many own matches… */
  strengthMinGames: 20,
  /** …and a benchmark of at least this many public matches. */
  strengthMinSample: 1000,
  /** Rhythm (months, weekdays, hours) from this many matches. */
  rhythmMinMatches: 10,
  /** A win streak worth a mention. */
  streakMin: 3,
  /** Archetypes (first rule that fits wins). */
  loyalistShare: 30,
  loyalistGames: 30,
  grinderMatches: 800,
  nightOwlShare: 30,
  nightOwlMinMatches: 50,
  chameleonHeroes: 50,
  roleShare: 55,
  /** A mode gets its own part of the story from this many matches… */
  sectionMinMatches: 10,
  /** …and, when it is nearly all of the year (this share, %), it skips the screens the overall part already showed. */
  sectionSameShare: 95,
  /** Quizzes from this many matches. */
  quizMinMatches: 20,
  /** Screens of sums, items, clock… from this many matches. */
  extrasMinMatches: 10,
  /** A marathon worth a screen: this many matches in one sitting. */
  marathonMin: 3,
} as const;

/**
 * Badges of the year, each with three tiers (bronze, silver, gold). The bars
 * are high on purpose: a badge says something about this player, not about
 * everyone who played a lot. `lower`: smaller values are better (minutes).
 */
export const BADGE_RULES: { id: BadgeId; tiers: [number, number, number]; lower?: boolean }[] = [
  { id: 'noDaysOff', tiers: [300, 800, 1500] }, // matches in the year
  { id: 'marathon', tiers: [8, 12, 18] }, // matches in one sitting
  { id: 'everyDay', tiers: [14, 30, 60] }, // days in a row
  { id: 'nightShift', tiers: [15, 30, 50] }, // % of matches 00–05
  { id: 'earlyBird', tiers: [15, 25, 40] }, // % of matches 06–10
  { id: 'weekend', tiers: [45, 60, 75] }, // % of matches on Saturday and Sunday
  { id: 'comeback', tiers: [30, 90, 180] }, // days of the longest break (and back)
  { id: 'winner', tiers: [55, 60, 65] }, // win rate, from 100 matches
  { id: 'onFire', tiers: [8, 11, 15] }, // win streak
  { id: 'unbroken', tiers: [8, 11, 15] }, // loss streak, and still playing
  { id: 'climber', tiers: [3, 6, 10] }, // rank stars gained
  { id: 'loyalist', tiers: [25, 40, 60] }, // % on the main hero
  { id: 'explorer', tiers: [60, 90, 115] }, // different heroes
  { id: 'butcher', tiers: [25, 33, 42] }, // most kills in one match
  { id: 'kdaKing', tiers: [15, 25, 40] }, // best KDA in one match
  { id: 'bigHitter', tiers: [50000, 75000, 100000] }, // most hero damage in one match
  { id: 'goldRush', tiers: [800, 1000, 1200] }, // best GPM in one match
  { id: 'deathless', tiers: [10, 30, 75] }, // games without a death
  { id: 'farmer', tiers: [180, 250, 320] }, // last hits per match, average
  { id: 'denier', tiers: [8, 12, 16] }, // denies per match, average
  { id: 'medic', tiers: [2500, 4000, 6000] }, // healing per match, average
  { id: 'demolisher', tiers: [4000, 6000, 8000] }, // building damage per match, average
  { id: 'speedrun', tiers: [20, 17, 14], lower: true }, // minutes of the fastest win
  { id: 'endless', tiers: [70, 85, 100] }, // minutes of the longest match
  { id: 'rapier', tiers: [2, 8, 20] }, // games ending with a Rapier
  { id: 'aegis', tiers: [5, 15, 40] }, // games ending with the Aegis
  { id: 'teamPlayer', tiers: [50, 75, 90] }, // % of matches in a party
  { id: 'loneWolf', tiers: [90, 97, 100] }, // % of matches solo
  { id: 'turbo', tiers: [60, 85, 100] }, // % of matches in Turbo
  { id: 'fastHands', tiers: [200, 260, 320] }, // actions per minute (parsed replays)
  { id: 'courierHunter', tiers: [5, 20, 50] }, // couriers killed (parsed replays)
];

/** Which games a screen is about: the whole year, or one mode of it. */
export type Scope = 'all' | PlayMode;

export type ArchetypeId = 'loyalist' | 'grinder' | 'nightOwl' | 'chameleon' | 'support' | 'carry' | 'competitor';

export interface Archetype {
  id: ArchetypeId;
  /** The number behind the label (share %, matches, heroes), for the "because" line. */
  value: number;
}

export type RecordKind = 'kills' | 'kda' | 'heroDamage' | 'gpm' | 'towerDamage' | 'longest';

export type QuizMetric = 'matches' | 'heroDamage' | 'hours';

export type BadgeId =
  | 'noDaysOff' | 'marathon' | 'everyDay' | 'nightShift' | 'earlyBird' | 'weekend' | 'comeback'
  | 'winner' | 'onFire' | 'unbroken' | 'climber' | 'loyalist' | 'explorer'
  | 'butcher' | 'kdaKing' | 'bigHitter' | 'goldRush' | 'deathless' | 'farmer' | 'denier' | 'medic' | 'demolisher'
  | 'speedrun' | 'endless' | 'rapier' | 'aegis' | 'teamPlayer' | 'loneWolf' | 'turbo' | 'fastHands' | 'courierHunter';

/** 1 bronze, 2 silver, 3 gold; 0 not earned. */
export type BadgeTier = 0 | 1 | 2 | 3;

export interface Badge {
  id: BadgeId; earned: boolean; value: number | null;
  tier: BadgeTier;
  /** The bar of the tier reached (or of bronze when not earned). */
  bar: number;
}

type SlideBody =
  | { kind: 'intro'; split: { normal: number; turbo: number } | null }
  | { kind: 'quizMore'; metric: QuizMetric; value: number; guess: number }
  | { kind: 'quizHero'; answer: number; options: number[] }
  | { kind: 'kda'; kills: Sum; deaths: Sum; assists: Sum; deathless: number; deathlessN: number; worst: Moment | null }
  | { kind: 'damage'; heroDamage: Sum; towerDamage: Sum; healing: Sum }
  | { kind: 'economy'; gold: Sum; xp: Sum; lastHits: Sum; denies: Sum }
  | { kind: 'pool'; all: HeroCount[]; unique: number; attrs: Record<'str' | 'agi' | 'int' | 'all', number>; melee: number; ranged: number; once: number }
  | { kind: 'months'; months: { key: string; heroId: number; matches: number }[] }
  | { kind: 'heroFacts'; curse: (HeroCount & { winrate: number }) | null; discovery: (HeroCount & { first: number }) | null; once: number[] }
  | { kind: 'items'; favourite: ItemStat; winner: ItemStat | null; trap: ItemStat | null; rare: WrappedExtras['items']['rare']; neutral: WrappedExtras['items']['neutral']; top: ItemStat[]; n: number }
  | { kind: 'clock'; heatmap: number[][]; latest: WrappedExtras['moments']['latest']; dayStreak: WrappedExtras['clock']['dayStreak'] }
  | { kind: 'moments'; fastestWin: Moment | null; first: Moment | null; last: Moment | null; longestBreak: WrappedExtras['moments']['longestBreak'] }
  | { kind: 'marathon'; marathon: NonNullable<WrappedExtras['moments']['marathon']> }
  | { kind: 'squad'; party: WrappedExtras['party']; carry: PeerLine | null; met: EnemyHeroLine | null }
  | {
      kind: 'typical';
      kills: number | null; deaths: number | null; assists: number | null; gpm: number | null; xpm: number | null;
      lastHits: number | null; heroDamage: number | null; minutes: number | null; apm: number | null;
      parsed: WrappedExtras['parsed'];
    }
  | { kind: 'badges'; badges: Badge[] }
  | {
      kind: 'section'; mode: PlayMode;
      matches: number; wins: number; losses: number; winrate: number | null;
      hours: number | null;
      /** Share of all the year's matches, %. */
      share: number;
    }
  | {
      kind: 'grind';
      split: { normal: number; turbo: number } | null;
      matches: number; wins: number; losses: number; winrate: number | null;
      /** Time in matches only (sum of match durations), hours; null without durations. */
      hours: number | null;
      avgMinutes: number | null;
      days: number;
      streak: Streak | null;
      streakVerified: boolean;
    }
  | { kind: 'main'; hero: HeroLine; top: HeroLine[]; unique: number; top3Share: number | null }
  | { kind: 'strength'; hero: HeroLine; personal: number; base: number; diff: number; baseSample: number }
  | { kind: 'best'; hero: HeroLine }
  | { kind: 'rhythm'; months: Bucket[]; topMonth: Bucket | null; topWeekday: Bucket | null; topHour: Bucket | null; days: number; busiestDay: Bucket | null }
  | { kind: 'legendary'; headline: { kind: RecordKind; record: Record_ }; others: { kind: RecordKind; record: Record_ }[] }
  | { kind: 'rivals'; teammate: PeerLine | null; bestTeammate: PeerLine | null; rival: PeerLine | null; enemy: EnemyHeroLine | null; easy: EnemyHeroLine | null }
  | { kind: 'evolution'; first: HalfStats; second: HalfStats; change: number | null; rank: { first: number; last: number; peak: number } | null }
  | { kind: 'legacy'; archetype: Archetype };

/** A screen and the games it is about (its numbers come from that view of the year). */
export type Slide = SlideBody & { scope: Scope };

export type SlideKind = Slide['kind'];

export interface Story {
  slides: Slide[];
  archetype: Archetype;
  mainHero: Hero | null;
  /** The data behind each scope. */
  sources: Record<Scope, WrappedData>;
  /** The modes with their own part of the story, in order. */
  sections: PlayMode[];
  /** Both modes were played: screens of a mode's part carry its name. */
  mixed: boolean;
  /** Badges of the whole year (earned and not). */
  badges: Badge[];
}

/** The hero's public win rate (OpenDota pub totals in heroes.json) and its sample; null when too small. */
export function heroBenchmark(hero: Hero | undefined, minSample: number = STORY_CONFIG.strengthMinSample): { winrate: number; sample: number } | null {
  if (!hero || !(hero.pubPick >= minSample) || !Number.isFinite(hero.pubWin)) return null;
  return { winrate: (100 * hero.pubWin) / hero.pubPick, sample: hero.pubPick };
}

export function archetypeOf(data: WrappedData, heroById: Map<number, Hero>): Archetype {
  const s = data.stats;
  const c = STORY_CONFIG;
  const main = s.heroes.main;
  if (main && main.matches >= c.loyalistGames && (s.heroes.top1Share ?? 0) >= c.loyalistShare) return { id: 'loyalist', value: Math.round(s.heroes.top1Share!) };
  if (s.totals.matches >= c.grinderMatches) return { id: 'grinder', value: s.totals.matches };
  if (s.totals.matches >= c.nightOwlMinMatches) {
    const night = s.activity.byHour.slice(0, 5).reduce((n, b) => n + b.matches, 0);
    const share = (100 * night) / s.totals.matches;
    if (share >= c.nightOwlShare) return { id: 'nightOwl', value: Math.round(share) };
  }
  if (s.heroes.unique >= c.chameleonHeroes) return { id: 'chameleon', value: s.heroes.unique };
  // by the heroes' Dota role tags (what the heroes are, not an observed position)
  let support = 0, carry = 0, known = 0;
  for (const h of s.heroes.top) {
    const hero = heroById.get(h.heroId);
    if (!hero) continue;
    known += h.matches;
    const sup = hero.roles.includes('Support'), car = hero.roles.includes('Carry');
    if (sup && !car) support += h.matches;
    if (car && !sup) carry += h.matches;
  }
  if (known >= 10) {
    if ((100 * support) / known >= c.roleShare) return { id: 'support', value: Math.round((100 * support) / known) };
    if ((100 * carry) / known >= c.roleShare) return { id: 'carry', value: Math.round((100 * carry) / known) };
  }
  return { id: 'competitor', value: s.totals.matches };
}

type Part = 'intro' | 'grind' | 'main' | 'strength' | 'rhythm' | 'legendary' | 'rivals' | 'evolution';

/** The screens of one view of the year, in order; screens without data are left out. */
function screens(data: WrappedData, heroById: Map<number, Hero>, parts: Part[], scope: Scope, split: { normal: number; turbo: number } | null): Slide[] {
  const s = data.stats;
  const c = STORY_CONFIG;
  const main = s.heroes.main;
  const out: Slide[] = [];
  const want = new Set(parts);

  if (want.has('intro')) out.push({ kind: 'intro', split, scope });

  if (want.has('grind')) {
    const dur = s.totals.duration;
    const streak = s.activity.longestWinStreak;
    out.push({
      kind: 'grind', split, scope,
      matches: s.totals.matches, wins: s.totals.wins, losses: s.totals.losses, winrate: s.totals.winrate,
      hours: dur.n ? dur.total / 3600 : null,
      avgMinutes: dur.average != null ? dur.average / 60 : null,
      days: s.activity.uniqueDays,
      streak: streak && streak.length >= c.streakMin ? streak : null,
      streakVerified: s.completeness.streaksVerified,
    });
  }

  if (want.has('main') && main) out.push({ kind: 'main', hero: main, top: s.heroes.top.slice(0, 5), unique: s.heroes.unique, top3Share: s.heroes.top3Share, scope });

  if (want.has('strength')) {
    // the main hero against its public win rate — normal games only, enough of both
    const bench = s.mode === 'normal' && main && main.matches >= c.strengthMinGames && main.winrate != null ? heroBenchmark(heroById.get(main.heroId)) : null;
    if (main && bench && main.winrate != null) {
      out.push({ kind: 'strength', hero: main, personal: main.winrate, base: bench.winrate, diff: main.winrate - bench.winrate, baseSample: bench.sample, scope });
    } else if (s.heroes.best && s.heroes.best.heroId !== main?.heroId) {
      out.push({ kind: 'best', hero: s.heroes.best, scope });
    }
  }

  if (want.has('rhythm') && s.totals.matches >= c.rhythmMinMatches) {
    out.push({
      kind: 'rhythm', months: s.activity.byMonth, topMonth: s.activity.topMonth, topWeekday: s.activity.topWeekday,
      topHour: s.activity.topHour, days: s.activity.uniqueDays, busiestDay: s.activity.busiestDay, scope,
    });
  }

  if (want.has('legendary')) {
    const recs: { kind: RecordKind; record: Record_ | null }[] = [
      { kind: 'kills', record: s.records.kills },
      { kind: 'kda', record: s.records.kda },
      { kind: 'heroDamage', record: s.records.heroDamage },
      { kind: 'gpm', record: s.records.gpm },
      { kind: 'longest', record: s.records.longest },
    ];
    const have = recs.filter((r): r is { kind: RecordKind; record: Record_ } => r.record != null && r.record.value > 0);
    if (have.length) out.push({ kind: 'legendary', headline: have[0], others: have.slice(1, 5), scope });
  }

  const so = s.social;
  if (want.has('rivals') && (so.frequentTeammate || so.rival || so.toughestEnemyHero)) {
    out.push({
      kind: 'rivals', teammate: so.frequentTeammate,
      bestTeammate: so.bestTeammate && so.bestTeammate.accountId !== so.frequentTeammate?.accountId ? so.bestTeammate : null,
      rival: so.rival, enemy: so.toughestEnemyHero, easy: so.easiestEnemyHero, scope,
    });
  }

  if (want.has('evolution')) {
    const rank = s.rank && s.rank.points >= 2 && s.rank.first != null && s.rank.last != null && s.rank.peak != null
      ? { first: s.rank.first, last: s.rank.last, peak: s.rank.peak } : null;
    if (s.style.winrateChange != null || rank) {
      out.push({ kind: 'evolution', first: s.style.firstHalf, second: s.style.secondHalf, change: s.style.winrateChange, rank, scope });
    }
  }
  return out;
}

/** A small deterministic random from the player's id (same story on every visit). */
export function seeded(seed: number) {
  let x = (seed % 2147483647) || 1;
  return () => { x = (x * 48271) % 2147483647; return (x - 1) / 2147483646; };
}

/** A round number near the value, clearly above or below it (for "more or less?"). */
export function quizGuess(value: number, rnd: () => number): number {
  const up = rnd() < 0.5;
  const factor = up ? 1.25 + rnd() * 0.45 : 0.55 + rnd() * 0.25;
  const raw = value * factor;
  const step = raw >= 1e6 ? 1e6 : raw >= 1e5 ? 1e5 : raw >= 1e4 ? 1e4 : raw >= 1000 ? 100 : raw >= 200 ? 50 : 10;
  const g = Math.max(step, Math.round(raw / step) * step);
  return g === value ? g + step : g;
}

/** A rank tier (52 = Legend 2) as a count of stars from Herald 0. */
const floor = (v: number | null) => (v == null ? null : Math.floor(v));
const rankStars = (tier: number) => (Math.floor(tier / 10) - 1) * 5 + (tier % 10);

/**
 * Turbo inflates one-match records (gold, damage, KDA) and shortens games:
 * a Turbo record counts as this much of a normal one. Minutes: × factor.
 */
export const TURBO_RECORD = { kills: 0.75, kda: 0.6, heroDamage: 0.6, gpm: 0.55, minutes: 1.7 } as const;

/**
 * `turboShare`: % of the year's matches in Turbo. `modes`: the year split by
 * mode, so one-match records are read per mode and Turbo's are scaled down.
 */
export function badgesOf(data: WrappedData, turboShare: number | null = null, modes: { normal: WrappedData; turbo: WrappedData } | null = null): Badge[] {
  const s = data.stats, e = s.extras;
  const m = s.totals.matches;
  // one-match records: the normal one, or the Turbo one scaled down — whichever is higher
  const best = (get: (d: WrappedData) => number | null | undefined, k: 'kills' | 'kda' | 'heroDamage' | 'gpm'): number | null => {
    if (!modes) return get(data) ?? null;
    const n = get(modes.normal), t = get(modes.turbo);
    const vals = [n ?? null, t != null ? t * TURBO_RECORD[k] : null].filter((v): v is number => v != null);
    return vals.length ? Math.max(...vals) : null;
  };
  const minutes = (get: (d: WrappedData) => number | null | undefined, pick: (a: number, b: number) => number): number | null => {
    if (!modes) { const v = get(data); return v != null ? v / 60 : null; }
    const n = get(modes.normal), t = get(modes.turbo);
    const vals = [n != null ? n / 60 : null, t != null ? (t / 60) * TURBO_RECORD.minutes : null].filter((v): v is number => v != null);
    return vals.length ? vals.reduce(pick) : null;
  };
  const avg = (sum: { total: number; n: number }) => (sum.n >= 30 ? Math.round(sum.total / sum.n) : null);
  const pctOf = (a: number, b: number) => (b > 0 ? Math.round((100 * a) / b) : null);
  const hours = (from: number, to: number) => s.activity.byHour.slice(from, to).reduce((n, b) => n + b.matches, 0);
  const weekend = e.clock.heatmap.slice(5, 7).flat().reduce((a, b) => a + b, 0);
  const fastest = minutes((d) => d.stats.extras.moments.fastestWin?.duration, Math.min);
  const longest = minutes((d) => d.stats.records.longest?.value, Math.max);
  const rare = (key: string) => e.items.rare.find((r) => r.key === key)?.matches ?? (e.items.n ? 0 : null);
  const r = s.rank;
  const climb = r && r.first != null && r.last != null && r.points >= 2 ? rankStars(r.last) - rankStars(r.first) : null;
  const value: Record<BadgeId, number | null> = {
    noDaysOff: m,
    marathon: e.moments.marathon?.matches ?? null,
    everyDay: e.clock.dayStreak?.days ?? null,
    nightShift: m >= 30 ? pctOf(hours(0, 5), m) : null,
    earlyBird: m >= 30 ? pctOf(hours(6, 11), m) : null,
    weekend: m >= 30 ? pctOf(weekend, m) : null,
    comeback: e.moments.longestBreak?.days ?? null,
    winner: m >= 100 && s.totals.winrate != null ? Math.floor(s.totals.winrate) : null,
    onFire: s.activity.longestWinStreak?.length ?? null,
    unbroken: s.activity.longestLossStreak?.length ?? null,
    climber: climb,
    loyalist: m >= 30 && s.heroes.top1Share != null ? Math.round(s.heroes.top1Share) : null,
    explorer: s.heroes.unique,
    butcher: floor(best((d) => d.stats.records.kills?.value, 'kills')),
    kdaKing: floor(best((d) => d.stats.records.kda?.value, 'kda')),
    bigHitter: floor(best((d) => d.stats.records.heroDamage?.value, 'heroDamage')),
    goldRush: floor(best((d) => d.stats.records.gpm?.value, 'gpm')),
    deathless: e.moments.deathlessN ? e.moments.deathless : null,
    farmer: m >= 30 && s.style.lastHits.value != null ? Math.round(s.style.lastHits.value) : null,
    denier: avg(e.sums.denies),
    medic: avg(e.sums.heroHealing),
    demolisher: avg(e.sums.towerDamage),
    speedrun: fastest != null ? Math.ceil(fastest) : null,
    endless: longest != null ? Math.round(longest) : null,
    rapier: rare('rapier'),
    aegis: rare('aegis'),
    teamPlayer: e.party.n >= 30 ? pctOf(e.party.party.games, e.party.n) : null,
    loneWolf: e.party.n >= 30 ? pctOf(e.party.solo.games, e.party.n) : null,
    turbo: m >= 30 && turboShare != null ? Math.round(turboShare) : null,
    fastHands: s.style.parsedOnly.actionsPerMin.n >= 5 && s.style.parsedOnly.actionsPerMin.value != null ? Math.round(s.style.parsedOnly.actionsPerMin.value) : null,
    courierHunter: e.parsed.couriers.n ? Math.round(e.parsed.couriers.total) : null,
  };
  return BADGE_RULES.map(({ id, tiers, lower }) => {
    const v = value[id];
    const reached = (bar: number) => v != null && (lower ? v <= bar : v >= bar);
    const tier = (v == null ? 0 : reached(tiers[2]) ? 3 : reached(tiers[1]) ? 2 : reached(tiers[0]) ? 1 : 0) as BadgeTier;
    return { id, value: v, earned: tier > 0, tier, bar: tiers[Math.max(0, tier - 1)] };
  });
}

/** The earned badges, gold first (at most `max`). */
/** How rare a badge is at any tier (higher = rarer): breaks ties in the deal, so the rarest card comes last. */
export const BADGE_RARITY: Partial<Record<BadgeId, number>> = {
  rapier: 9, deathless: 8, aegis: 7, courierHunter: 7, unbroken: 6, onFire: 6, loneWolf: 6,
  kdaKing: 5, speedrun: 5, endless: 5, everyDay: 4, climber: 4, bigHitter: 4, marathon: 3, butcher: 3, demolisher: 3,
};

/** The earned badges as a deck: bronze first, gold last, and within a tier the rarer later. The last card is the reveal. */
export function dealOrder(badges: Badge[]): Badge[] {
  return badges.filter((b) => b.earned).map((b, i) => ({ b, i }))
    .sort((x, y) => x.b.tier - y.b.tier || (BADGE_RARITY[x.b.id] ?? 0) - (BADGE_RARITY[y.b.id] ?? 0) || x.i - y.i)
    .map((x) => x.b);
}

/** The player card's rarity, from the badges earned (their tiers added up, gold counted on its own). */
export type CardRarity = 'common' | 'rare' | 'epic' | 'legendary';
export const RARITY_ORDER: CardRarity[] = ['common', 'rare', 'epic', 'legendary'];

export function cardRarity(badges: Badge[]): CardRarity {
  const score = badges.reduce((a, b) => a + (b.earned ? b.tier : 0), 0);
  const gold = badges.filter((b) => b.earned && b.tier === 3).length;
  if (gold >= 6 || score >= 40) return 'legendary';
  if (gold >= 3 || score >= 24) return 'epic';
  if (gold >= 1 || score >= 10) return 'rare';
  return 'common';
}

export function topBadges(badges: Badge[], max = 9): Badge[] {
  return badges.filter((b) => b.earned).map((b, i) => ({ b, i })).sort((x, y) => y.b.tier - x.b.tier || x.i - y.i).slice(0, max).map((x) => x.b);
}

/** The overall part's extra screens, in story order, each placed after the core screen it follows. */
function extraScreens(data: WrappedData, heroById: Map<number, Hero>): Record<'afterIntro' | 'afterGrind' | 'beforeMain' | 'afterMain' | 'afterRhythm' | 'afterRivals', Slide[]> {
  const c = STORY_CONFIG;
  const s = data.stats, e = s.extras;
  const out = { afterIntro: [] as Slide[], afterGrind: [] as Slide[], beforeMain: [] as Slide[], afterMain: [] as Slide[], afterRhythm: [] as Slide[], afterRivals: [] as Slide[] };
  const scope = 'all' as const;
  if (s.totals.matches < c.extrasMinMatches) return out;
  const rnd = seeded(data.player.accountId + (s.year ?? 0));
  const quiz = s.totals.matches >= c.quizMinMatches;

  if (quiz) out.afterIntro.push({ kind: 'quizMore', metric: 'matches', value: s.totals.matches, guess: quizGuess(s.totals.matches, rnd), scope });

  // after the grind: K/D/A, then damage (with its quiz), then the economy
  if (e.sums.kills.n) {
    out.afterGrind.push({ kind: 'kda', kills: e.sums.kills, deaths: e.sums.deaths, assists: e.sums.assists, deathless: e.moments.deathless, deathlessN: e.moments.deathlessN, worst: e.moments.worstGame, scope });
  }
  if (e.sums.heroDamage.n) {
    if (quiz) out.afterGrind.push({ kind: 'quizMore', metric: 'heroDamage', value: Math.round(e.sums.heroDamage.total), guess: quizGuess(e.sums.heroDamage.total, rnd), scope });
    out.afterGrind.push({ kind: 'damage', heroDamage: e.sums.heroDamage, towerDamage: e.sums.towerDamage, healing: e.sums.heroHealing, scope });
  }
  if (e.sums.gold.n || e.sums.lastHits.n) out.afterGrind.push({ kind: 'economy', gold: e.sums.gold, xp: e.sums.xp, lastHits: e.sums.lastHits, denies: e.sums.denies, scope });
  // the numbers block ends with the match of an average day
  out.afterGrind.push({
    kind: 'typical',
    kills: s.totals.kills.value, deaths: s.totals.deaths.value, assists: s.totals.assists.value,
    gpm: s.style.gpm.value, xpm: s.style.xpm.value, lastHits: s.style.lastHits.value, heroDamage: s.style.heroDamage.value,
    minutes: s.totals.duration.average != null ? s.totals.duration.average / 60 : null,
    apm: s.style.parsedOnly.actionsPerMin.value, parsed: e.parsed, scope,
  });

  // the hero quiz: the main hero among three others of the year (or popular ones)
  const main = s.heroes.main;
  if (quiz && main) {
    const pool = e.heroes.all.map((h) => h.heroId).filter((id) => id !== main.heroId && heroById.has(id)).slice(0, 3);
    const popular = [...heroById.values()].sort((a, b) => b.pubPick - a.pubPick).map((h) => h.id);
    for (const id of popular) { if (pool.length >= 3) break; if (id !== main.heroId && !pool.includes(id)) pool.push(id); }
    if (pool.length === 3 && heroById.has(main.heroId)) {
      const options = [main.heroId, ...pool];
      for (let i = options.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [options[i], options[j]] = [options[j], options[i]]; }
      out.beforeMain.push({ kind: 'quizHero', answer: main.heroId, options, scope });
    }
  }

  // after the main hero: the pool, the months, the facts, the items
  const attrs = { str: 0, agi: 0, int: 0, all: 0 };
  let melee = 0, ranged = 0;
  for (const h of e.heroes.all) {
    const hero = heroById.get(h.heroId);
    if (!hero) continue;
    if (hero.primaryAttr in attrs) attrs[hero.primaryAttr as keyof typeof attrs] += h.matches;
    if (hero.attackType === 'Melee') melee += h.matches; else ranged += h.matches;
  }
  if (e.heroes.all.length >= 3) out.afterMain.push({ kind: 'pool', all: e.heroes.all, unique: s.heroes.unique, attrs, melee, ranged, once: e.heroes.once.length, scope });
  if (e.heroes.byMonth.length >= 3) out.afterMain.push({ kind: 'months', months: e.heroes.byMonth, scope });
  if (e.heroes.curse || e.heroes.discovery || e.heroes.once.length >= 3) out.afterMain.push({ kind: 'heroFacts', curse: e.heroes.curse, discovery: e.heroes.discovery, once: e.heroes.once, scope });
  if (e.items.favourite) {
    out.afterMain.push({ kind: 'items', favourite: e.items.favourite, winner: e.items.winner, trap: e.items.trap, rare: e.items.rare, neutral: e.items.neutral, top: e.items.top, n: e.items.n, scope });
  }

  // after the rhythm: the clock, the marathon, the moments
  out.afterRhythm.push({ kind: 'clock', heatmap: e.clock.heatmap, latest: e.moments.latest, dayStreak: e.clock.dayStreak, scope });
  if (e.moments.marathon && e.moments.marathon.matches >= c.marathonMin) out.afterRhythm.push({ kind: 'marathon', marathon: e.moments.marathon, scope });
  if (e.moments.fastestWin || e.moments.longestBreak || e.moments.first) {
    out.afterRhythm.push({ kind: 'moments', fastestWin: e.moments.fastestWin, first: e.moments.first, last: e.moments.last, longestBreak: e.moments.longestBreak, scope });
  }

  // after the rivals: company
  if (e.party.n >= 10 || s.social.bestTeammate || s.social.mostMetEnemyHero) {
    out.afterRivals.push({ kind: 'squad', party: e.party, carry: s.social.bestTeammate, met: s.social.mostMetEnemyHero, scope });
  }
  return out;
}

/**
 * The story of the year: first everything together (normal and Turbo), then a
 * part for each mode that has enough matches — its own heroes, records and
 * progress — then the legacy card for the whole year.
 */
export function buildStory(year: WrappedYear, heroById: Map<number, Hero>): Story {
  const c = STORY_CONFIG;
  const all = year.all;
  const sources: Record<Scope, WrappedData> = { all, normal: year.normal, turbo: year.turbo };
  const archetype = archetypeOf(all, heroById);
  const main = all.stats.heroes.main;
  const mainHero = main ? heroById.get(main.heroId) ?? null : null;
  const total = all.stats.totals.matches;
  if (total === 0) return { slides: [], archetype, mainHero, sources, sections: [], mixed: false, badges: [] };

  const count = { normal: year.normal.stats.totals.matches, turbo: year.turbo.stats.totals.matches };
  const split = count.normal > 0 && count.turbo > 0 ? count : null;
  const x = extraScreens(all, heroById);
  const core = screens(all, heroById, ['intro', 'grind', 'main', 'rhythm', 'rivals'], 'all', split);
  const slides: Slide[] = [];
  for (const sl of core) {
    if (sl.kind === 'grind') slides.push(...x.afterIntro);
    if (sl.kind === 'main') slides.push(...x.beforeMain);
    slides.push(sl);
    if (sl.kind === 'grind') slides.push(...x.afterGrind);
    if (sl.kind === 'main') slides.push(...x.afterMain);
    if (sl.kind === 'rhythm') slides.push(...x.afterRhythm);
    if (sl.kind === 'rivals') slides.push(...x.afterRivals);
  }
  // no rivals screen (no teammates seen): company still comes before the parts
  if (!core.some((sl) => sl.kind === 'rivals')) slides.push(...x.afterRivals);
  if (!core.some((sl) => sl.kind === 'rhythm')) slides.push(...x.afterRhythm);

  // one mode only: it is the whole year; both: each mode with enough matches gets a part
  const played = (['normal', 'turbo'] as const).filter((m) => count[m] > 0);
  const sections = played.length === 1 ? played : played.filter((m) => count[m] >= c.sectionMinMatches);
  // two small modes: the records of the whole year instead
  if (!sections.length) slides.push(...screens(all, heroById, ['legendary'], 'all', null));
  for (const m of sections) {
    const data = sources[m];
    const s = data.stats;
    const share = (100 * count[m]) / total;
    // nearly the whole year: the overall screens already told its totals and main hero
    const same = share >= c.sectionSameShare;
    if (!same) {
      const dur = s.totals.duration;
      slides.push({
        kind: 'section', mode: m, scope: m,
        matches: s.totals.matches, wins: s.totals.wins, losses: s.totals.losses, winrate: s.totals.winrate,
        hours: dur.n ? dur.total / 3600 : null, share,
      });
    }
    slides.push(...screens(data, heroById, same ? ['strength', 'legendary', 'evolution'] : ['main', 'strength', 'legendary', 'evolution'], m, null));
  }

  const badges = badgesOf(all, split ? (100 * count.turbo) / total : count.turbo > 0 ? 100 : 0, { normal: year.normal, turbo: year.turbo });
  if (total >= c.extrasMinMatches && badges.some((b) => b.earned)) slides.push({ kind: 'badges', badges, scope: 'all' });
  slides.push({ kind: 'legacy', archetype, scope: 'all' });
  return { slides, archetype, mainHero, sources, sections, mixed: split != null, badges };
}
