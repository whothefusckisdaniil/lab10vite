import { countsAsPlayed } from '../match/modes';
import { TURBO_GAME_MODE, type PlayMode } from '../player/api';
import { wrappedExtras, type WrappedExtras } from './extras';

/** Normal games, Turbo, or both together (`all`). */
export type WrappedMode = PlayMode | 'all';

/**
 * LastPick Wrapped — statistics core. Pure functions: no React, no fetch, no
 * storage. Rows come in the shape OpenDota returns them (any field may be
 * missing or null); everything is computed for one period and one mode
 * (normal or Turbo, never mixed).
 *
 * Rules every metric follows:
 * - a missing value is never read as 0: each average / record says how many
 *   matches it was computed from (`n`), and is null when there are none;
 * - a match is counted once (deduplicated by match_id);
 * - the period is [from, to) in unix seconds. Given as `year`, its bounds are
 *   midnight 1 January in the chosen time zone, and the same zone puts the
 *   matches into months, days, weekdays and hours — one calendar for both;
 * - "win" comes from player_slot + radiant_win; a match without them counts as
 *   played but not as a win or a loss;
 * - nothing here claims the player's whole Dota history: at best it is every
 *   match OpenDota knows (`completeness.history`).
 */

/* ───────────── Settings ───────────── */

export const WRAPPED_CONFIG = {
  /** Heroes listed in the top. */
  topHeroes: 10,
  /** Items listed in the top. */
  topItems: 6,
  /** "Best hero" needs this many games on it. */
  bestHeroMinGames: 10,
  /** Best / worst enemy hero: this many games against it. */
  enemyHeroMinGames: 10,
  /** Most frequent teammate: this many games together. */
  teammateMinGames: 5,
  /** Best teammate by win rate: this many games together. */
  bestTeammateMinGames: 10,
  /** Main rival (a human met on the other side): this many games against. */
  rivalMinGames: 5,
  /** Each half of the period needs this many decided matches to compare them. */
  halfMinMatches: 10,
  /** Win rate against a benchmark: own decided matches and the benchmark's sample. */
  benchmarkMinMatches: 50,
  benchmarkMinSample: 1000,
  /** "Shortest match" ignores games shorter than this (seconds): early abandons and remakes. */
  shortestMinDuration: 600,
} as const;

export type WrappedConfig = { -readonly [K in keyof typeof WRAPPED_CONFIG]: number };

/* ───────────── Input ───────────── */

/** One player of a match in /players/{id}/matches?project=heroes, keyed by player_slot. */
export interface WrappedSlotPlayer {
  hero_id?: number | null;
  /** Absent (or 4294967295) for a player who hides their data. */
  account_id?: number | null;
}

/** A row of /players/{id}/matches (with `project=` fields). */
export interface WrappedMatchRow {
  match_id: number;
  start_time: number;
  player_slot?: number | null;
  radiant_win?: boolean | null;
  hero_id?: number | null;
  duration?: number | null;
  game_mode?: number | null;
  lobby_type?: number | null;
  kills?: number | null;
  deaths?: number | null;
  assists?: number | null;
  gold_per_min?: number | null;
  xp_per_min?: number | null;
  last_hits?: number | null;
  denies?: number | null;
  hero_damage?: number | null;
  tower_damage?: number | null;
  hero_healing?: number | null;
  item_0?: number | null;
  item_1?: number | null;
  item_2?: number | null;
  item_3?: number | null;
  item_4?: number | null;
  item_5?: number | null;
  /** The neutral item slot at the end. */
  item_neutral?: number | null;
  /** 1 = solo; null when unknown (about half of older matches). */
  party_size?: number | null;
  /** Parsed replays only. */
  stuns?: number | null;
  actions_per_min?: number | null;
  tower_kills?: number | null;
  courier_kills?: number | null;
  neutral_kills?: number | null;
  /** 1 safe, 2 mid, 3 off, 4 jungle. */
  lane_role?: number | null;
  lane_efficiency_pct?: number | null;
  /** Everyone in the match, by player_slot. */
  heroes?: Record<string, WrappedSlotPlayer | null> | null;
  /** Set when OpenDota has parsed the replay. */
  version?: number | null;
}

/** A row of /players/{id}/heroes?date=… — enemy heroes when the matches carry no `heroes` (approximate period). */
export interface WrappedHeroRow {
  hero_id: number | string;
  games?: number | null;
  win?: number | null;
  against_games?: number | null;
  against_win?: number | null;
}

/** A row of /players/{id}/peers?date=… — teammates when the matches carry no `heroes` (approximate period). */
export interface WrappedPeerRow {
  account_id: number;
  with_games?: number | null;
  with_win?: number | null;
  against_games?: number | null;
  against_win?: number | null;
}

/** A row of /players/{id}/ratings. `time` is an ISO string or unix seconds. */
export interface WrappedRatingRow {
  time: string | number;
  rank_tier?: number | null;
}

/** A row of /players/{id}/totals: `n` is how many matches had the field. Approximate period. */
export interface WrappedTotalRow {
  field: string;
  n: number;
  sum: number;
}

export interface WrappedInput {
  accountId: number;
  /** `hidden`: OpenDota cannot read the match history (profile.fh_unavailable). */
  profile?: { hidden?: boolean | null } | null;
  matches: WrappedMatchRow[];
  /** Fallbacks for social metrics (used only when no match has `heroes`; marked approximate). */
  heroes?: WrappedHeroRow[] | null;
  peers?: WrappedPeerRow[] | null;
  ratings?: WrappedRatingRow[] | null;
  /** Optional /totals aggregates — kept apart from the exact numbers (style.aggregates). */
  totals?: WrappedTotalRow[] | null;
  /** A calendar year in `timeZone` (preferred). */
  year?: number;
  /** Or explicit [from, to) in unix seconds; ignored when `year` is given. */
  period?: { from: number; to: number };
  /** IANA zone for the year's bounds and for months, days, weekdays, hours. Default UTC; an unknown zone falls back to UTC. */
  timeZone?: string;
  mode?: WrappedMode;
  /** Unix seconds "now": tells whether the period is over. Default: the end of the period. */
  now?: number;
  /**
   * The caller knows the match list may be cut (a request failed, rows came
   * broken…). History is then "partial" and streaks are not claimed continuous.
   */
  historyIncomplete?: boolean;
  /** Average win rate to compare with (%), and how many matches it is based on. */
  benchmark?: { winrate: number; sample: number } | null;
  config?: Partial<WrappedConfig>;
}

/* ───────────── Output ───────────── */

/** An average and how many matches it is computed from; null when n is 0. */
export interface Avg { value: number | null; n: number }

export interface Record_ { value: number; matchId: number; heroId: number | null; start: number }

export interface HeroLine { heroId: number; matches: number; wins: number; losses: number; winrate: number | null; share: number }

export interface ItemLine { itemId: number; matches: number; share: number }

export interface Streak { length: number; fromMatchId: number; toMatchId: number; from: number; to: number }

export interface Bucket { key: string; matches: number; wins: number; losses: number }

export interface HalfStats {
  matches: number; wins: number; losses: number; winrate: number | null; gpm: Avg;
  /** (ΣK + ΣA) / max(1, ΣD) over the half. */
  kdaRatio: number | null;
  /** @deprecated same as kdaRatio. */
  kda: number | null;
}

export interface PeerLine { accountId: number; games: number; wins: number; winrate: number }

export interface EnemyHeroLine { heroId: number; games: number; wins: number; winrate: number }

export type MatchField =
  | 'duration' | 'kills' | 'deaths' | 'assists' | 'gold_per_min' | 'xp_per_min' | 'last_hits' | 'denies'
  | 'hero_damage' | 'tower_damage' | 'hero_healing' | 'hero_id' | 'stuns' | 'actions_per_min'
  | 'result' | 'items' | 'players';

/**
 * - `opendota`: every match OpenDota knows for the period — the best there
 *   is, still not a guarantee of the whole history;
 * - `partial`: the caller or the data say matches may be missing;
 * - `hidden`: the player hides match data; only matches seen through others.
 */
export type HistoryStatus = 'opendota' | 'partial' | 'hidden';

export interface WrappedStats {
  accountId: number;
  mode: WrappedMode;
  /** The calendar year, when the period was given as one. */
  year: number | null;
  period: { from: number; to: number };
  timeZone: string;
  completeness: {
    /** Matches counted (in period, in mode, played, deduplicated). */
    total: number;
    /** Of them, with a parsed replay. */
    parsed: number;
    /** parsed / total, %; null without matches. */
    parsedShare: number | null;
    /** How many counted matches had each field. */
    fields: Record<MatchField, number>;
    /** Rows dropped and why. */
    dropped: { duplicate: number; outOfPeriod: number; otherMode: number; notPlayed: number; invalid: number };
    history: HistoryStatus;
    hiddenProfile: boolean;
    /** The period has not ended yet (`now` < to). */
    periodOngoing: boolean;
    /** Streaks are continuous within what OpenDota knows: history `opendota` and every match has a result. */
    streaksVerified: boolean;
    firstMatch: number | null;
    lastMatch: number | null;
  };
  totals: {
    matches: number;
    wins: number;
    losses: number;
    /** Played but no result in the data. */
    unknown: number;
    winrate: number | null;
    duration: { total: number; n: number; average: number | null };
    kills: Avg; deaths: Avg; assists: Avg;
    /** For the year: (ΣK + ΣA) / max(1, ΣD) over the matches that have all three. */
    kdaRatio: { value: number | null; n: number; deathless: boolean };
    /** The average of each match's (K + A) / max(1, D). */
    avgMatchKda: Avg;
    /** @deprecated same as kdaRatio. */
    kda: { value: number | null; n: number; deathless: boolean };
    vsBenchmark: number | null;
  };
  heroes: {
    top: HeroLine[];
    main: HeroLine | null;
    best: HeroLine | null;
    unique: number;
    /** Share of matches on the top 1 / top 3 heroes, %. */
    top1Share: number | null;
    top3Share: number | null;
    /** Inverse Simpson index: "plays like N heroes equally". */
    effectiveHeroes: number | null;
  };
  /** Items in the final inventory (slots 0–5), counted once per match. */
  items: { top: ItemLine[]; n: number };
  activity: {
    byMonth: Bucket[];
    topMonth: Bucket | null;
    /** 0 = Monday … 6 = Sunday. */
    byWeekday: Bucket[];
    topWeekday: Bucket | null;
    byHour: Bucket[];
    topHour: Bucket | null;
    uniqueDays: number;
    busiestDay: Bucket | null;
    longestWinStreak: Streak | null;
    longestLossStreak: Streak | null;
  };
  records: {
    kills: Record_ | null;
    gpm: Record_ | null;
    xpm: Record_ | null;
    heroDamage: Record_ | null;
    towerDamage: Record_ | null;
    longest: Record_ | null;
    shortest: Record_ | null;
    kda: Record_ | null;
  };
  style: {
    gpm: Avg; xpm: Avg; lastHits: Avg; denies: Avg; heroDamage: Avg; towerDamage: Avg; heroHealing: Avg;
    /** Parsed replays only, exact period, each over its own n. */
    parsedOnly: { stuns: Avg; actionsPerMin: Avg };
    /** /totals rows if the caller passed them: a relative window, not the exact period. */
    aggregates: { approximate: true; values: Record<string, Avg> } | null;
    firstHalf: HalfStats;
    secondHalf: HalfStats;
    /** Second half minus first, pp; null when a half has too few matches. */
    winrateChange: number | null;
  };
  social: {
    /** `matches`: exact, from the players of each match; `aggregates`: /peers + /heroes, approximate period. */
    source: 'matches' | 'aggregates' | null;
    approximate: boolean;
    /** Matches the social numbers come from (source `matches`). */
    n: number;
    frequentTeammate: PeerLine | null;
    bestTeammate: PeerLine | null;
    rival: PeerLine | null;
    toughestEnemyHero: EnemyHeroLine | null;
    easiestEnemyHero: EnemyHeroLine | null;
    /** The enemy hero met most often (any win rate). */
    mostMetEnemyHero: EnemyHeroLine | null;
  };
  rank: { first: number | null; last: number | null; peak: number | null; points: number } | null;
  /** Sums, items, heroes, moments, company, clock, parsed extras (extras.ts). */
  extras: WrappedExtras;
}

/* ───────────── Helpers ───────────── */

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

const pct = (a: number, b: number) => (b > 0 ? (100 * a) / b : null);

const avgOf = (values: (number | null)[]): Avg => {
  let sum = 0, n = 0;
  for (const v of values) if (v != null) { sum += v; n++; }
  return { value: n ? sum / n : null, n };
};

/** Steam's "anonymous" account id. */
const ANONYMOUS = 4294967295;

/** true / false from the slot and the result; null when either is missing. */
export function matchWon(row: Pick<WrappedMatchRow, 'player_slot' | 'radiant_win'>): boolean | null {
  const slot = num(row.player_slot);
  if (slot == null || typeof row.radiant_win !== 'boolean') return null;
  return (slot < 128) === row.radiant_win;
}

/** Normal and Turbo are separate worlds: Turbo is game mode 23, everything else played is normal; `all` is both. */
export function inMode(row: Pick<WrappedMatchRow, 'game_mode'>, mode: WrappedMode): boolean {
  if (mode === 'all') return true;
  return mode === 'turbo' ? row.game_mode === TURBO_GAME_MODE : row.game_mode !== TURBO_GAME_MODE;
}

interface Zoned { year: number; month: number; day: number; hour: number; minute: number; second: number; weekday: number }

const formatters = new Map<string, Intl.DateTimeFormat>();
const WEEKDAYS: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

/** A valid IANA zone, or UTC. */
export function resolveTimeZone(tz: string | undefined | null): string {
  if (!tz) return 'UTC';
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return tz; } catch { return 'UTC'; }
}

function zoned(t: number, tz: string): Zoned {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23', weekday: 'short',
    });
    formatters.set(tz, f);
  }
  const p: Record<string, string> = {};
  for (const part of f.formatToParts(new Date(t * 1000))) p[part.type] = part.value;
  return { year: +p.year, month: +p.month, day: +p.day, hour: +p.hour % 24, minute: +p.minute, second: +p.second, weekday: WEEKDAYS[p.weekday] ?? 0 };
}

/** The zone's offset from UTC at instant t, in seconds. */
function offsetAt(t: number, tz: string): number {
  const z = zoned(t, tz);
  return Date.UTC(z.year, z.month - 1, z.day, z.hour, z.minute, z.second) / 1000 - t;
}

/** Unix seconds of local midnight on the date in the zone (DST-safe). */
export function zonedMidnight(year: number, month: number, day: number, timeZone: string): number {
  const tz = resolveTimeZone(timeZone);
  const local = Date.UTC(year, month - 1, day) / 1000;
  const first = local - offsetAt(local, tz);
  return local - offsetAt(first, tz);
}

/** [1 January year, 1 January year+1) in the zone. */
export function yearPeriod(year: number, timeZone: string): { from: number; to: number } {
  return { from: zonedMidnight(year, 1, 1, timeZone), to: zonedMidnight(year + 1, 1, 1, timeZone) };
}

const two = (n: number) => String(n).padStart(2, '0');
const monthKey = (z: Zoned) => `${z.year}-${two(z.month)}`;
const dayKey = (z: Zoned) => `${monthKey(z)}-${two(z.day)}`;

const bucket = (key: string): Bucket => ({ key, matches: 0, wins: 0, losses: 0 });
const add = (b: Bucket, win: boolean | null) => { b.matches++; if (win === true) b.wins++; else if (win === false) b.losses++; };
/** Most matches; ties go to the earlier bucket. */
const topOf = (bs: Bucket[]): Bucket | null => bs.reduce<Bucket | null>((best, b) => (b.matches > 0 && (!best || b.matches > best.matches) ? b : best), null);

/** Months touched by [from, to) in the zone, in order. */
function monthsOf(from: number, to: number, tz: string): string[] {
  const a = zoned(from, tz), b = zoned(Math.max(from, to - 1), tz);
  const keys: string[] = [];
  for (let y = a.year, m = a.month; y < b.year || (y === b.year && m <= b.month); m === 12 ? (y++, (m = 1)) : m++) keys.push(`${y}-${two(m)}`);
  return keys;
}

/** The fuller row wins (a parsed one over an unparsed one). */
const fullness = (r: WrappedMatchRow) => (r.version != null ? 1000 : 0) + Object.values(r).filter((v) => v != null).length;

const ITEM_SLOTS = ['item_0', 'item_1', 'item_2', 'item_3', 'item_4', 'item_5'] as const;

/* ───────────── Core ───────────── */

interface Game { row: WrappedMatchRow; win: boolean | null; z: Zoned }

type Tally = Map<number, { games: number; wins: number }>;
const tally = (m: Tally, id: number, win: boolean) => {
  const e = m.get(id) ?? { games: 0, wins: 0 };
  e.games++;
  if (win) e.wins++;
  m.set(id, e);
};

export function wrappedStats(input: WrappedInput): WrappedStats {
  const cfg: WrappedConfig = { ...WRAPPED_CONFIG, ...input.config };
  const mode: WrappedMode = input.mode ?? 'normal';
  const tz = resolveTimeZone(input.timeZone);
  const year = input.year ?? null;
  const period = year != null ? yearPeriod(year, tz) : input.period;
  if (!period) throw new Error('wrappedStats: give a year or a period');
  const { from, to } = period;
  const hidden = !!input.profile?.hidden;
  const me = input.accountId;
  // while the period runs it ends at "now": nothing after it counts
  const now = input.now ?? to;

  /* Filter and deduplicate. */
  const dropped = { duplicate: 0, outOfPeriod: 0, otherMode: 0, notPlayed: 0, invalid: 0 };
  const byId = new Map<number, WrappedMatchRow>();
  for (const row of input.matches ?? []) {
    const id = num(row?.match_id), start = num(row?.start_time);
    if (id == null || start == null) { dropped.invalid++; continue; }
    if (start < from || start >= to || start > now) { dropped.outOfPeriod++; continue; }
    if (!countsAsPlayed(row.game_mode, row.lobby_type)) { dropped.notPlayed++; continue; }
    if (!inMode(row, mode)) { dropped.otherMode++; continue; }
    const prev = byId.get(id);
    if (prev) { dropped.duplicate++; if (fullness(row) <= fullness(prev)) continue; }
    byId.set(id, row);
  }
  const games: Game[] = [...byId.values()]
    .sort((a, b) => a.start_time - b.start_time || a.match_id - b.match_id)
    .map((row) => ({ row, win: matchWon(row), z: zoned(row.start_time, tz) }));

  /* Completeness. */
  const numeric: MatchField[] = ['duration', 'kills', 'deaths', 'assists', 'gold_per_min', 'xp_per_min', 'last_hits', 'denies', 'hero_damage', 'tower_damage', 'hero_healing', 'hero_id', 'stuns', 'actions_per_min'];
  const fields = Object.fromEntries(numeric.map((f) => [f, games.filter((g) => num(g.row[f as keyof WrappedMatchRow]) != null).length])) as Record<MatchField, number>;
  fields.result = games.filter((g) => g.win != null).length;
  fields.items = games.filter((g) => ITEM_SLOTS.some((s) => num(g.row[s]) != null)).length;
  fields.players = games.filter((g) => g.row.heroes && typeof g.row.heroes === 'object').length;
  const parsed = games.filter((g) => g.row.version != null).length;
  const history: HistoryStatus = hidden ? 'hidden' : input.historyIncomplete || dropped.invalid > 0 ? 'partial' : 'opendota';
  const streaksVerified = history === 'opendota' && fields.result === games.length;

  /* Totals. */
  const wins = games.filter((g) => g.win === true).length;
  const losses = games.filter((g) => g.win === false).length;
  const durations = games.map((g) => num(g.row.duration));
  const durAvg = avgOf(durations);
  const hasKda = (g: Game) => num(g.row.kills) != null && num(g.row.deaths) != null && num(g.row.assists) != null;
  const matchKda = (g: Game) => (hasKda(g) ? (g.row.kills! + g.row.assists!) / Math.max(1, g.row.deaths!) : null);
  const kdaRows = games.filter(hasKda);
  const sum = (gs: Game[], f: keyof WrappedMatchRow) => gs.reduce((s, g) => s + (num(g.row[f]) ?? 0), 0);
  const kdaRatioOf = (gs: Game[]) => {
    const rows = gs.filter(hasKda);
    return rows.length ? (sum(rows, 'kills') + sum(rows, 'assists')) / Math.max(1, sum(rows, 'deaths')) : null;
  };
  const kdaRatio = { value: kdaRatioOf(games), n: kdaRows.length, deathless: kdaRows.length > 0 && sum(kdaRows, 'deaths') === 0 };
  const decided = wins + losses;
  const bm = input.benchmark;
  const vsBenchmark = bm && Number.isFinite(bm.winrate) && bm.sample >= cfg.benchmarkMinSample && decided >= cfg.benchmarkMinMatches
    ? (100 * wins) / decided - bm.winrate : null;

  /* Heroes. */
  const heroMap = new Map<number, { matches: number; wins: number; losses: number; last: number }>();
  for (const g of games) {
    const h = num(g.row.hero_id);
    if (h == null || h <= 0) continue;
    const e = heroMap.get(h) ?? { matches: 0, wins: 0, losses: 0, last: 0 };
    e.matches++;
    if (g.win === true) e.wins++; else if (g.win === false) e.losses++;
    e.last = Math.max(e.last, g.row.start_time);
    heroMap.set(h, e);
  }
  const withHero = [...heroMap.values()].reduce((s, e) => s + e.matches, 0);
  const heroLines = [...heroMap.entries()]
    .sort((a, b) => b[1].matches - a[1].matches || b[1].wins - a[1].wins || b[1].last - a[1].last || a[0] - b[0])
    .map(([heroId, e]): HeroLine => ({ heroId, matches: e.matches, wins: e.wins, losses: e.losses, winrate: pct(e.wins, e.wins + e.losses), share: (100 * e.matches) / withHero }));
  const best = heroLines
    .filter((h) => h.matches >= cfg.bestHeroMinGames && h.winrate != null)
    .sort((a, b) => b.winrate! - a.winrate! || b.matches - a.matches)[0] ?? null;
  const shareSum = (k: number) => heroLines.slice(0, k).reduce((s, h) => s + h.matches, 0);
  const simpson = heroLines.reduce((s, h) => s + (h.matches / withHero) ** 2, 0);

  /* Items. */
  const itemMap = new Map<number, number>();
  for (const g of games) {
    const seen = new Set<number>();
    for (const s of ITEM_SLOTS) { const it = num(g.row[s]); if (it != null && it > 0) seen.add(it); }
    for (const it of seen) itemMap.set(it, (itemMap.get(it) ?? 0) + 1);
  }
  const itemTop = [...itemMap.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, cfg.topItems)
    .map(([itemId, matches]): ItemLine => ({ itemId, matches, share: (100 * matches) / fields.items }));

  /* Activity. */
  const months = monthsOf(from, to, tz).map(bucket);
  const monthIdx = new Map(months.map((b, i) => [b.key, i]));
  const weekdays = Array.from({ length: 7 }, (_, i) => bucket(String(i)));
  const hours = Array.from({ length: 24 }, (_, i) => bucket(String(i)));
  const days = new Map<string, Bucket>();
  for (const g of games) {
    const mi = monthIdx.get(monthKey(g.z));
    if (mi != null) add(months[mi], g.win);
    add(weekdays[g.z.weekday], g.win);
    add(hours[g.z.hour], g.win);
    const dk = dayKey(g.z);
    const d = days.get(dk) ?? bucket(dk);
    add(d, g.win);
    days.set(dk, d);
  }

  /* Streaks: a match without a result breaks the run. */
  const streak = (want: boolean): Streak | null => {
    let bestS: Streak | null = null;
    let start = -1;
    games.forEach((g, i) => {
      if (g.win !== want) { start = -1; return; }
      if (start < 0) start = i;
      const length = i - start + 1;
      if (!bestS || length > bestS.length) {
        const first = games[start].row;
        bestS = { length, fromMatchId: first.match_id, toMatchId: g.row.match_id, from: first.start_time, to: g.row.start_time };
      }
    });
    return bestS;
  };

  /* Records: the first match to reach the value wins a tie. */
  const record = (value: (g: Game) => number | null, lowest = false): Record_ | null => {
    let r: Record_ | null = null;
    for (const g of games) {
      const v = value(g);
      if (v == null) continue;
      if (!r || (lowest ? v < r.value : v > r.value)) r = { value: v, matchId: g.row.match_id, heroId: num(g.row.hero_id), start: g.row.start_time };
    }
    return r;
  };
  const field = (f: keyof WrappedMatchRow) => (g: Game) => num(g.row[f]);

  /* Halves: the first half of the period's months against the second. */
  const splitAt = Math.ceil(months.length / 2);
  const firstKeys = new Set(months.slice(0, splitAt).map((b) => b.key));
  const half = (gs: Game[]): HalfStats => {
    const w = gs.filter((g) => g.win === true).length, l = gs.filter((g) => g.win === false).length;
    const r = kdaRatioOf(gs);
    return { matches: gs.length, wins: w, losses: l, winrate: pct(w, w + l), gpm: avgOf(gs.map(field('gold_per_min'))), kdaRatio: r, kda: r };
  };
  const firstHalf = half(games.filter((g) => firstKeys.has(monthKey(g.z))));
  const secondHalf = half(games.filter((g) => !firstKeys.has(monthKey(g.z))));
  const halvesOk = months.length > 1
    && firstHalf.wins + firstHalf.losses >= cfg.halfMinMatches && secondHalf.wins + secondHalf.losses >= cfg.halfMinMatches;

  /* Teammates, rivals, enemy heroes: exact from each match's players when present. */
  const withT: Tally = new Map(), vsT: Tally = new Map(), enemyT: Tally = new Map();
  let socialN = 0;
  for (const g of games) {
    const players = g.row.heroes, slot = num(g.row.player_slot);
    if (!players || typeof players !== 'object' || slot == null || g.win == null) continue;
    socialN++;
    const radiant = slot < 128;
    for (const [k, p] of Object.entries(players)) {
      const s = Number(k);
      if (!p || !Number.isFinite(s) || s === slot) continue;
      const ally = (s < 128) === radiant;
      const acc = num(p.account_id);
      if (acc != null && acc > 0 && acc !== ANONYMOUS && acc !== me) tally(ally ? withT : vsT, acc, g.win);
      const hid = num(p.hero_id);
      if (!ally && hid != null && hid > 0) tally(enemyT, hid, g.win);
    }
  }
  const toLines = <K extends string>(t: Tally, key: K) => [...t.entries()].map(([id, e]) => ({ [key]: id, games: e.games, wins: e.wins, winrate: (100 * e.wins) / e.games }) as { [P in K]: number } & { games: number; wins: number; winrate: number });

  let source: WrappedStats['social']['source'] = null;
  let withs: PeerLine[] = [], againsts: PeerLine[] = [], enemies: EnemyHeroLine[] = [];
  if (socialN > 0) {
    source = 'matches';
    withs = toLines(withT, 'accountId');
    againsts = toLines(vsT, 'accountId');
    enemies = toLines(enemyT, 'heroId');
  } else if (input.peers?.length || input.heroes?.length) {
    source = 'aggregates';
    const peers = (input.peers ?? []).filter((p) => num(p?.account_id) != null && p.account_id !== me);
    const line = (accountId: number, g: unknown, w: unknown): PeerLine => {
      const games_ = num(g) ?? 0, wins_ = num(w) ?? 0;
      return { accountId, games: games_, wins: wins_, winrate: games_ ? (100 * wins_) / games_ : 0 };
    };
    withs = peers.map((p) => line(p.account_id, p.with_games, p.with_win));
    againsts = peers.map((p) => line(p.account_id, p.against_games, p.against_win));
    enemies = (input.heroes ?? [])
      .map((h) => ({ heroId: Number(h.hero_id), games: num(h.against_games) ?? 0, wins: num(h.against_win) ?? 0 }))
      .filter((h) => Number.isFinite(h.heroId) && h.heroId > 0 && h.games > 0)
      .map((h) => ({ ...h, winrate: (100 * h.wins) / h.games }));
  }
  const pick = <T extends { games: number; winrate: number }>(rows: T[], min: number, by: (a: T, b: T) => number) =>
    rows.filter((r) => r.games >= min).sort(by)[0] ?? null;

  /* Rank inside the period. */
  const ratingPoints = (input.ratings ?? [])
    .map((r) => ({ t: typeof r?.time === 'number' ? r.time : typeof r?.time === 'string' ? Date.parse(r.time) / 1000 : NaN, rank: num(r?.rank_tier) }))
    .filter((r): r is { t: number; rank: number } => Number.isFinite(r.t) && r.t >= from && r.t < to && r.rank != null && r.rank > 0)
    .sort((a, b) => a.t - b.t);

  let aggregates: WrappedStats['style']['aggregates'] = null;
  if (input.totals?.length) {
    const values: Record<string, Avg> = {};
    for (const t of input.totals) {
      if (!t || typeof t.field !== 'string') continue;
      const n = num(t.n) ?? 0, s = num(t.sum);
      values[t.field] = { value: n > 0 && s != null ? s / n : null, n: n > 0 && s != null ? n : 0 };
    }
    aggregates = { approximate: true, values };
  }

  return {
    accountId: me,
    mode,
    year,
    period: { from, to },
    timeZone: tz,
    completeness: {
      total: games.length,
      parsed,
      parsedShare: pct(parsed, games.length),
      fields,
      dropped,
      history,
      hiddenProfile: hidden,
      periodOngoing: now < to,
      streaksVerified,
      firstMatch: games[0]?.row.start_time ?? null,
      lastMatch: games[games.length - 1]?.row.start_time ?? null,
    },
    totals: {
      matches: games.length,
      wins,
      losses,
      unknown: games.length - decided,
      winrate: pct(wins, decided),
      duration: { total: durAvg.n ? durations.reduce<number>((s, d) => s + (d ?? 0), 0) : 0, n: durAvg.n, average: durAvg.value },
      kills: avgOf(games.map(field('kills'))),
      deaths: avgOf(games.map(field('deaths'))),
      assists: avgOf(games.map(field('assists'))),
      kdaRatio,
      avgMatchKda: avgOf(games.map(matchKda)),
      kda: kdaRatio,
      vsBenchmark,
    },
    heroes: {
      top: heroLines.slice(0, cfg.topHeroes),
      main: heroLines[0] ?? null,
      best,
      unique: heroLines.length,
      top1Share: withHero ? (100 * shareSum(1)) / withHero : null,
      top3Share: withHero ? (100 * shareSum(3)) / withHero : null,
      effectiveHeroes: withHero ? 1 / simpson : null,
    },
    items: { top: itemTop, n: fields.items },
    activity: {
      byMonth: months,
      topMonth: topOf(months),
      byWeekday: weekdays,
      topWeekday: topOf(weekdays),
      byHour: hours,
      topHour: topOf(hours),
      uniqueDays: days.size,
      busiestDay: topOf([...days.values()]),
      longestWinStreak: streak(true),
      longestLossStreak: streak(false),
    },
    records: {
      kills: record(field('kills')),
      gpm: record(field('gold_per_min')),
      xpm: record(field('xp_per_min')),
      heroDamage: record(field('hero_damage')),
      towerDamage: record(field('tower_damage')),
      longest: record(field('duration')),
      shortest: record((g) => { const d = num(g.row.duration); return d != null && d >= cfg.shortestMinDuration ? d : null; }, true),
      kda: record(matchKda),
    },
    style: {
      gpm: avgOf(games.map(field('gold_per_min'))),
      xpm: avgOf(games.map(field('xp_per_min'))),
      lastHits: avgOf(games.map(field('last_hits'))),
      denies: avgOf(games.map(field('denies'))),
      heroDamage: avgOf(games.map(field('hero_damage'))),
      towerDamage: avgOf(games.map(field('tower_damage'))),
      heroHealing: avgOf(games.map(field('hero_healing'))),
      parsedOnly: { stuns: avgOf(games.map(field('stuns'))), actionsPerMin: avgOf(games.map(field('actions_per_min'))) },
      aggregates,
      firstHalf,
      secondHalf,
      winrateChange: halvesOk ? secondHalf.winrate! - firstHalf.winrate! : null,
    },
    social: {
      source,
      approximate: source === 'aggregates',
      n: socialN,
      frequentTeammate: pick(withs, cfg.teammateMinGames, (a, b) => b.games - a.games || b.winrate - a.winrate || a.accountId - b.accountId),
      bestTeammate: pick(withs, cfg.bestTeammateMinGames, (a, b) => b.winrate - a.winrate || b.games - a.games || a.accountId - b.accountId),
      rival: pick(againsts, cfg.rivalMinGames, (a, b) => b.games - a.games || a.winrate - b.winrate || a.accountId - b.accountId),
      toughestEnemyHero: pick(enemies, cfg.enemyHeroMinGames, (a, b) => a.winrate - b.winrate || b.games - a.games || a.heroId - b.heroId),
      easiestEnemyHero: pick(enemies, cfg.enemyHeroMinGames, (a, b) => b.winrate - a.winrate || b.games - a.games || a.heroId - b.heroId),
      mostMetEnemyHero: pick(enemies, 1, (a, b) => b.games - a.games || a.heroId - b.heroId),
    },
    rank: ratingPoints.length
      ? { first: ratingPoints[0].rank, last: ratingPoints[ratingPoints.length - 1].rank, peak: Math.max(...ratingPoints.map((r) => r.rank)), points: ratingPoints.length }
      : null,
    extras: wrappedExtras(games, pct(wins, decided)),
  };
}
