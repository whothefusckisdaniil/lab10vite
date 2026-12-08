import type { WrappedMatchRow } from './stats';

/**
 * Wrapped extras: the year in sums, items, heroes, moments, company, clock
 * and style — everything beyond the core stats (stats.ts), computed from the
 * same filtered, deduplicated matches. Pure; every number carries how many
 * matches it comes from (`n`), so a screen can say "by N matches".
 */

export const EXTRAS_CONFIG = {
  /** "Item of victory": this many matches with the item. */
  itemWinnerMinGames: 15,
  /** "Trap item": this many matches, and a win rate this far (pp) under the year's. */
  itemTrapMinGames: 20,
  itemTrapGap: 5,
  /** "Cursed hero": this many games and a win rate under this. */
  curseMinGames: 8,
  curseMaxWinrate: 45,
  /** "Discovery": this many games, first played no earlier than this month (1–12). */
  discoveryMinGames: 5,
  discoveryFromMonth: 4,
  /** A session ends when the next match starts this long (s) after the previous one ended. */
  sessionGap: 30 * 60,
  /** Duration assumed for a match without one (s), for sessions only. */
  sessionDefaultDuration: 40 * 60,
  /** "Fastest win" ignores games shorter than this (s): abandons and remakes. */
  fastestMinDuration: 600,
  /** "Worst game" from this many deaths. */
  worstMinDeaths: 10,
  /** "Longest break" from this many days. */
  breakMinDays: 3,
  /** Items listed in the item top. */
  topItems: 12,
} as const;

/** Items that are consumables or starting fodder: never "your favourite item". */
export const BORING_ITEMS = new Set([
  46, // tpscroll
  42, 43, // wards
  40, // dust
  188, // smoke
  44, // tango
  38, // clarity
  237, // faerie fire
  16, // branches
  39, // healing salve
  29, // boots (plain)
  218, 241, 257, // ward dispenser and variants (if present)
]);

/** Items worth a mention when they ended up in the inventory at all. */
export const RARE_ITEMS: { id: number; key: string }[] = [
  { id: 133, key: 'rapier' },
  { id: 117, key: 'aegis' },
  { id: 33, key: 'cheese' },
  { id: 30, key: 'gem' },
  { id: 110, key: 'refresher' },
  { id: 65, key: 'hand_of_midas' },
  { id: 137, key: 'radiance' },
  { id: 108, key: 'ultimate_scepter' },
];

export interface Sum { total: number; n: number }
export interface Moment {
  matchId: number; start: number; heroId: number | null; win: boolean | null;
  duration: number | null; kills: number | null; deaths: number | null; assists: number | null;
}
export interface ItemStat { itemId: number; matches: number; wins: number; winrate: number | null }
export interface HeroCount { heroId: number; matches: number; wins: number }

export interface WrappedExtras {
  /** Year totals; `n` = matches that had the field. Gold and XP are per-minute × duration (approximate). */
  sums: {
    heroDamage: Sum; towerDamage: Sum; heroHealing: Sum; gold: Sum; xp: Sum;
    kills: Sum; deaths: Sum; assists: Sum; lastHits: Sum; denies: Sum;
  };
  items: {
    /** Final-inventory items (not consumables), by matches. */
    top: ItemStat[];
    favourite: ItemStat | null;
    /** Highest win rate among frequent items. */
    winner: ItemStat | null;
    /** Frequent, but wins well under the year's rate. */
    trap: ItemStat | null;
    rare: { itemId: number; key: string; matches: number }[];
    neutral: { itemId: number; matches: number } | null;
    /** Matches with any inventory item / with a neutral item. */
    n: number;
    neutralN: number;
  };
  heroes: {
    /** Every hero played, by matches. */
    all: HeroCount[];
    curse: (HeroCount & { winrate: number }) | null;
    /** Played exactly once. */
    once: number[];
    /** The most played hero of each month that had matches ("2026-03"). */
    byMonth: { key: string; heroId: number; matches: number }[];
    discovery: (HeroCount & { first: number }) | null;
  };
  moments: {
    fastestWin: Moment | null;
    worstGame: Moment | null;
    deathless: number;
    /** Matches with deaths known. */
    deathlessN: number;
    first: Moment | null;
    last: Moment | null;
    marathon: { matches: number; wins: number; seconds: number; start: number; end: number } | null;
    longestBreak: { days: number; from: number; to: number; comeback: Moment } | null;
    /** The latest local time of day a match started (nights count as late: 00–05 after 23). */
    latest: (Moment & { hour: number; minute: number; night: boolean }) | null;
  };
  party: { solo: { games: number; wins: number }; party: { games: number; wins: number }; n: number };
  clock: {
    /** [weekday 0 = Monday][hour] matches. */
    heatmap: number[][];
    /** Most consecutive local days with a match. */
    dayStreak: { days: number; from: string; to: string } | null;
  };
  /** Parsed replays only: each over its own n. */
  parsed: {
    n: number;
    towers: Sum; couriers: Sum; neutrals: Sum; stuns: Sum;
    /** lane_role 1 safe, 2 mid, 3 off, 4 jungle. */
    lanes: Record<1 | 2 | 3 | 4, number>;
    lanesN: number;
    laneEfficiency: { value: number | null; n: number };
  };
}

/** What extras need of each match (built inside wrappedStats). */
export interface ExtrasGame {
  row: WrappedMatchRow;
  win: boolean | null;
  /** Local date and time in the stats' zone. */
  z: { year: number; month: number; day: number; hour: number; minute: number; weekday: number };
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const SLOTS = ['item_0', 'item_1', 'item_2', 'item_3', 'item_4', 'item_5'] as const;
const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (z: ExtrasGame['z']) => `${z.year}-${pad(z.month)}-${pad(z.day)}`;
const dayNumber = (z: ExtrasGame['z']) => Date.UTC(z.year, z.month - 1, z.day) / 864e5;

function sum(games: ExtrasGame[], value: (g: ExtrasGame) => number | null): Sum {
  let total = 0, n = 0;
  for (const g of games) { const v = value(g); if (v != null) { total += v; n++; } }
  return { total, n };
}

function moment(g: ExtrasGame): Moment {
  const r = g.row;
  return {
    matchId: r.match_id, start: r.start_time, heroId: num(r.hero_id), win: g.win, duration: num(r.duration),
    kills: num(r.kills), deaths: num(r.deaths), assists: num(r.assists),
  };
}

const winrateOf = (wins: number, matches: number) => (matches ? (100 * wins) / matches : null);

/** `games` sorted by start time; `yearWinrate` the year's win rate (for the trap item). */
export function wrappedExtras(games: ExtrasGame[], yearWinrate: number | null): WrappedExtras {
  const c = EXTRAS_CONFIG;
  const f = (k: keyof WrappedMatchRow) => (g: ExtrasGame) => num(g.row[k]);
  const perMinute = (k: 'gold_per_min' | 'xp_per_min') => (g: ExtrasGame) => {
    const v = num(g.row[k]), d = num(g.row.duration);
    return v != null && d != null ? (v * d) / 60 : null;
  };

  /* Sums. */
  const sums: WrappedExtras['sums'] = {
    heroDamage: sum(games, f('hero_damage')),
    towerDamage: sum(games, f('tower_damage')),
    heroHealing: sum(games, f('hero_healing')),
    gold: sum(games, perMinute('gold_per_min')),
    xp: sum(games, perMinute('xp_per_min')),
    kills: sum(games, f('kills')),
    deaths: sum(games, f('deaths')),
    assists: sum(games, f('assists')),
    lastHits: sum(games, f('last_hits')),
    denies: sum(games, f('denies')),
  };

  /* Items: once per match. */
  const itemT = new Map<number, { matches: number; wins: number }>();
  const rareT = new Map<number, number>();
  const neutralT = new Map<number, number>();
  let itemN = 0, neutralN = 0;
  const rareIds = new Set(RARE_ITEMS.map((r) => r.id));
  for (const g of games) {
    const ids = new Set<number>();
    for (const s of SLOTS) { const id = num(g.row[s]); if (id != null && id > 0) ids.add(id); }
    if (ids.size) itemN++;
    for (const id of ids) {
      if (rareIds.has(id)) rareT.set(id, (rareT.get(id) ?? 0) + 1);
      if (BORING_ITEMS.has(id)) continue;
      const e = itemT.get(id) ?? { matches: 0, wins: 0 };
      e.matches++;
      if (g.win === true) e.wins++;
      itemT.set(id, e);
    }
    const nid = num(g.row.item_neutral);
    if (nid != null && nid > 0) { neutralN++; neutralT.set(nid, (neutralT.get(nid) ?? 0) + 1); }
  }
  const itemLines: ItemStat[] = [...itemT.entries()]
    .map(([itemId, e]) => ({ itemId, matches: e.matches, wins: e.wins, winrate: winrateOf(e.wins, e.matches) }))
    .sort((a, b) => b.matches - a.matches || a.itemId - b.itemId);
  const winner = itemLines.filter((i) => i.matches >= c.itemWinnerMinGames)
    .sort((a, b) => (b.winrate ?? 0) - (a.winrate ?? 0) || b.matches - a.matches)[0] ?? null;
  const trap = yearWinrate == null ? null : itemLines
    .filter((i) => i.matches >= c.itemTrapMinGames && i.winrate != null && i.winrate <= yearWinrate - c.itemTrapGap && i.itemId !== winner?.itemId)
    .sort((a, b) => (a.winrate ?? 0) - (b.winrate ?? 0) || b.matches - a.matches)[0] ?? null;
  const neutralTop = [...neutralT.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];

  /* Heroes. */
  const heroT = new Map<number, HeroCount & { first: number }>();
  const monthT = new Map<string, Map<number, number>>();
  for (const g of games) {
    const id = num(g.row.hero_id);
    if (id == null || id <= 0) continue;
    const e = heroT.get(id) ?? { heroId: id, matches: 0, wins: 0, first: g.row.start_time };
    e.matches++;
    if (g.win === true) e.wins++;
    heroT.set(id, e);
    const mk = `${g.z.year}-${pad(g.z.month)}`;
    const m = monthT.get(mk) ?? new Map<number, number>();
    m.set(id, (m.get(id) ?? 0) + 1);
    monthT.set(mk, m);
  }
  const heroesAll = [...heroT.values()].sort((a, b) => b.matches - a.matches || a.heroId - b.heroId);
  const curse = heroesAll
    .filter((h) => h.matches >= c.curseMinGames)
    .map((h) => ({ heroId: h.heroId, matches: h.matches, wins: h.wins, winrate: (100 * h.wins) / h.matches }))
    .filter((h) => h.winrate < c.curseMaxWinrate)
    .sort((a, b) => a.winrate - b.winrate || b.matches - a.matches)[0] ?? null;
  const firstMonthOf = (t: number) => games.find((g) => g.row.start_time === t)?.z.month ?? 1;
  const discovery = heroesAll
    .filter((h) => h.matches >= c.discoveryMinGames && firstMonthOf(h.first) >= c.discoveryFromMonth && h.heroId !== heroesAll[0]?.heroId)
    .sort((a, b) => b.matches - a.matches || b.first - a.first)[0] ?? null;
  const byMonth = [...monthT.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([key, m]) => {
    const [heroId, matches] = [...m.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
    return { key, heroId, matches };
  });

  /* Moments. */
  const decided = (g: ExtrasGame) => g.win != null;
  let fastestWin: ExtrasGame | null = null, worst: ExtrasGame | null = null;
  let deathless = 0, deathlessN = 0;
  for (const g of games) {
    const d = num(g.row.duration), deaths = num(g.row.deaths);
    if (g.win === true && d != null && d >= c.fastestMinDuration && (!fastestWin || d < num(fastestWin.row.duration)!)) fastestWin = g;
    if (deaths != null) {
      deathlessN++;
      if (deaths === 0 && num(g.row.kills) != null) deathless++;
      if (deaths >= c.worstMinDeaths && (!worst || deaths > num(worst.row.deaths)!)) worst = g;
    }
  }

  // sessions: matches back to back
  let marathon: WrappedExtras['moments']['marathon'] = null;
  let i = 0;
  while (i < games.length) {
    let j = i;
    let end = games[i].row.start_time + (num(games[i].row.duration) ?? c.sessionDefaultDuration);
    while (j + 1 < games.length && games[j + 1].row.start_time - end <= c.sessionGap) {
      j++;
      end = Math.max(end, games[j].row.start_time + (num(games[j].row.duration) ?? c.sessionDefaultDuration));
    }
    const count = j - i + 1;
    const seconds = end - games[i].row.start_time;
    if (count >= 2 && (!marathon || count > marathon.matches || (count === marathon.matches && seconds > marathon.seconds))) {
      marathon = { matches: count, wins: games.slice(i, j + 1).filter((g) => g.win === true).length, seconds, start: games[i].row.start_time, end };
    }
    i = j + 1;
  }

  let longestBreak: WrappedExtras['moments']['longestBreak'] = null;
  for (let k = 1; k < games.length; k++) {
    const days = (games[k].row.start_time - games[k - 1].row.start_time) / 86400;
    if (days >= c.breakMinDays && (!longestBreak || days > longestBreak.days)) {
      longestBreak = { days: Math.floor(days), from: games[k - 1].row.start_time, to: games[k].row.start_time, comeback: moment(games[k]) };
    }
  }

  // the latest start in the day: 00:00–05:59 counts as later than 23:59
  let latest: WrappedExtras['moments']['latest'] = null;
  let latestScore = -1;
  for (const g of games) {
    const mins = g.z.hour * 60 + g.z.minute;
    const score = g.z.hour < 6 ? 24 * 60 + mins : mins;
    if (score > latestScore) { latestScore = score; latest = { ...moment(g), hour: g.z.hour, minute: g.z.minute, night: g.z.hour < 6 }; }
  }

  /* Company. */
  const party = { solo: { games: 0, wins: 0 }, party: { games: 0, wins: 0 }, n: 0 };
  for (const g of games) {
    const p = num(g.row.party_size);
    if (p == null || p < 1 || !decided(g)) continue;
    party.n++;
    const b = p > 1 ? party.party : party.solo;
    b.games++;
    if (g.win) b.wins++;
  }

  /* Clock. */
  const heatmap = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  for (const g of games) heatmap[g.z.weekday][g.z.hour]++;
  const dayNums = [...new Map(games.map((g) => [dayNumber(g.z), dayKey(g.z)])).entries()].sort((a, b) => a[0] - b[0]);
  let dayStreak: WrappedExtras['clock']['dayStreak'] = null;
  let runStart = 0;
  for (let k = 0; k < dayNums.length; k++) {
    if (k > 0 && dayNums[k][0] !== dayNums[k - 1][0] + 1) runStart = k;
    const days = k - runStart + 1;
    if (!dayStreak || days > dayStreak.days) dayStreak = { days, from: dayNums[runStart][1], to: dayNums[k][1] };
  }

  /* Parsed replays. */
  const parsedGames = games.filter((g) => g.row.version != null);
  const lanes: Record<1 | 2 | 3 | 4, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  let lanesN = 0;
  for (const g of parsedGames) {
    const l = num(g.row.lane_role);
    if (l === 1 || l === 2 || l === 3 || l === 4) { lanes[l]++; lanesN++; }
  }
  const eff = sum(parsedGames, f('lane_efficiency_pct'));

  return {
    sums,
    items: {
      top: itemLines.slice(0, c.topItems),
      favourite: itemLines[0] ?? null,
      winner,
      trap,
      rare: RARE_ITEMS.filter((r) => rareT.has(r.id)).map((r) => ({ itemId: r.id, key: r.key, matches: rareT.get(r.id)! })),
      neutral: neutralTop ? { itemId: neutralTop[0], matches: neutralTop[1] } : null,
      n: itemN,
      neutralN,
    },
    heroes: {
      all: heroesAll.map(({ heroId, matches, wins }) => ({ heroId, matches, wins })),
      curse,
      once: heroesAll.filter((h) => h.matches === 1).map((h) => h.heroId),
      byMonth,
      discovery: discovery ? { heroId: discovery.heroId, matches: discovery.matches, wins: discovery.wins, first: discovery.first } : null,
    },
    moments: {
      fastestWin: fastestWin ? moment(fastestWin) : null,
      worstGame: worst ? moment(worst) : null,
      deathless,
      deathlessN,
      first: games[0] ? moment(games[0]) : null,
      last: games.length ? moment(games[games.length - 1]) : null,
      marathon,
      longestBreak,
      latest,
    },
    party,
    clock: { heatmap, dayStreak },
    parsed: {
      n: parsedGames.length,
      towers: sum(parsedGames, f('tower_kills')),
      couriers: sum(parsedGames, f('courier_kills')),
      neutrals: sum(parsedGames, f('neutral_kills')),
      stuns: sum(parsedGames, f('stuns')),
      lanes,
      lanesN,
      laneEfficiency: { value: eff.n ? eff.total / eff.n : null, n: eff.n },
    },
  };
}
