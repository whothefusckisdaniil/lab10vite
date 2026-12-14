/**
 * Hero win rates by day (the meta page's "30 days" line, "this week up / down"
 * and "winners and losers of the patch").
 *
 * STRATZ heroStats.winDay: wins and matches of every hero per UTC day, the
 * last ~29 days, filtered by rank and game mode. One request per rank group
 * (its two ranks), all heroes at once: 4 requests.
 *
 * Population: ranked All Pick, calibrated ranks. It is not the population of
 * the meta table (heroStats.stats per weekly bucket), and the levels differ by
 * up to a few points for some heroes — so the page shows only CHANGES from
 * this file (percentage points between periods), never its absolute rates.
 *
 * Output (public/data/daily.json):
 *   { v, source, population, generatedAt,
 *     days: [unix day …] (complete days, oldest first),
 *     dropped: [unix day …] (too few matches yet: STRATZ fills the last days late),
 *     brackets: { <bracket>: { <heroId>: [[games, wins] per day of `days`] } },
 *     patch: { name, releasedUtc, preDays: [unix day …], pre: { <bracket>: { <heroId>: [games, wins] } } } | null }
 * `patch.pre` is the week before the release, kept from run to run while the
 * patch is the same (the days themselves leave the 29-day window).
 */
import { BRACKETS, StratzTransport } from '../update-data-stratz.mjs';

const DAY = 86400;
/** Rank group → STRATZ's ranks. */
export const BRACKET_RANKS = {
  HERALD_GUARDIAN: ['HERALD', 'GUARDIAN'],
  CRUSADER_ARCHON: ['CRUSADER', 'ARCHON'],
  LEGEND_ANCIENT: ['LEGEND', 'ANCIENT'],
  DIVINE_IMMORTAL: ['DIVINE', 'IMMORTAL'],
};
/** A day counts when it has at least this share of the window's median matches. */
export const COMPLETE_SHARE = 0.5;
/** Days before the release kept as the patch baseline (at most), and the least that makes one. */
export const PRE_DAYS = 7;
export const MIN_PRE_DAYS = 3;

export function buildDailyQuery(heroIds, bracket, take = 31) {
  return `{ heroStats { winDay(heroIds: ${JSON.stringify(heroIds)}, take: ${take}, groupBy: HERO_ID, bracketIds: [${BRACKET_RANKS[bracket].join(', ')}], gameModeIds: [ALL_PICK_RANKED]) { day heroId matchCount winCount } } }`;
}

/** Raw rows: { bracket: [{ day, heroId, matchCount, winCount }] }. */
export async function fetchDailyFromStratz(heroIds, { token, log = console.log, brackets = BRACKETS } = {}) {
  log(`    Querying STRATZ win rates by day in ${brackets.length} requests…`);
  const transport = new StratzTransport(token);
  await transport.init();
  const out = {};
  try {
    for (const b of brackets) {
      const res = await transport.query(buildDailyQuery(heroIds, b));
      out[b] = res.data?.heroStats?.winDay ?? [];
    }
  } finally {
    await transport.close();
  }
  return out;
}

const median = (xs) => { const s = xs.slice().sort((a, b) => a - b); const m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0; };

/**
 * Raw rows → the published shape. Days of today (UTC) and days with fewer
 * than half the median matches are dropped. `patch`: { name, releasedUtc }
 * of the current patch; `previous`: the last published daily.json (its
 * baseline is kept while the patch is the same).
 */
export function finalizeDaily(raw, heroes, { now = new Date(), patch = null, previous = null } = {}) {
  const ids = heroes.map((h) => h.id);
  const brackets = Object.keys(raw);
  const today = Math.floor(now.getTime() / 1000 / DAY) * DAY;
  // matches per day: every match has 10 heroes
  const totals = new Map();
  const cell = {};
  for (const b of brackets) {
    cell[b] = new Map();
    for (const r of raw[b]) {
      const day = Number(r.day), id = Number(r.heroId);
      if (!Number.isInteger(day) || !Number.isInteger(id) || day >= today) continue;
      const g = Math.max(0, Math.round(Number(r.matchCount) || 0)), w = Math.min(g, Math.max(0, Math.round(Number(r.winCount) || 0)));
      cell[b].set(`${day}:${id}`, [g, w]);
      totals.set(day, (totals.get(day) ?? 0) + g / 10);
    }
  }
  const all = [...totals.keys()].sort((a, b) => a - b);
  const floor = COMPLETE_SHARE * median(all.map((d) => totals.get(d)));
  const days = all.filter((d) => totals.get(d) >= floor);
  const dropped = all.filter((d) => totals.get(d) < floor);
  const table = (b, ds) => Object.fromEntries(ids.map((id) => [id, ds.map((d) => cell[b].get(`${d}:${id}`) ?? [0, 0])]));
  const out = {
    v: 1,
    source: 'STRATZ heroStats.winDay',
    population: 'ranked All Pick (ALL_PICK_RANKED), calibrated ranks Herald–Immortal',
    generatedAt: now.toISOString(),
    days,
    dropped,
    brackets: Object.fromEntries(brackets.map((b) => [b, table(b, days)])),
    patch: null,
  };
  // the patch baseline: the last PRE_DAYS complete days before the release day
  if (patch?.name && patch.releasedUtc) {
    const release = Math.floor(Date.parse(patch.releasedUtc) / 1000 / DAY) * DAY;
    if (previous?.patch?.name === patch.name && previous.patch.pre) {
      out.patch = previous.patch;
    } else if (Number.isFinite(release)) {
      const preDays = days.filter((d) => d < release).slice(-PRE_DAYS);
      if (preDays.length >= MIN_PRE_DAYS) {
        const pre = {};
        for (const b of brackets) {
          pre[b] = Object.fromEntries(ids.map((id) => [id, preDays.reduce((a, d) => { const c = cell[b].get(`${d}:${id}`) ?? [0, 0]; return [a[0] + c[0], a[1] + c[1]]; }, [0, 0])]));
        }
        out.patch = { name: patch.name, releasedUtc: patch.releasedUtc, preDays, pre };
      }
    }
  }
  return out;
}

/**
 * Sanity contract: two weeks of days at least, every rank covers the roster,
 * and each day's population win rate sits at 50% (every match has five
 * winners among its ten heroes) — a broken or mis-mapped answer breaks that.
 */
export function validateDaily(daily, heroes, { brackets = BRACKETS } = {}) {
  const ids = heroes.map((h) => h.id);
  const problems = [];
  if (!Array.isArray(daily.days) || daily.days.length < 14) problems.push(`only ${daily.days?.length ?? 0} complete days`);
  for (const b of brackets) {
    const t = daily.brackets?.[b];
    if (!t) { problems.push(`no ${b} table`); continue; }
    if (Object.keys(t).length !== ids.length || ids.some((id) => !t[id])) { problems.push(`${b}: roster mismatch`); continue; }
    daily.days.forEach((d, i) => {
      let g = 0, w = 0;
      for (const id of ids) {
        const c = t[id][i];
        if (!c || !Number.isInteger(c[0]) || !Number.isInteger(c[1]) || c[1] > c[0] || c[1] < 0) { problems.push(`${b}: hero ${id} day ${d} malformed`); return; }
        g += c[0]; w += c[1];
      }
      if (g < 1000) problems.push(`${b}: day ${d} has ${g} hero games`);
      else if (Math.abs((100 * w) / g - 50) > 1) problems.push(`${b}: day ${d} population win rate ${((100 * w) / g).toFixed(1)}%`);
    });
    if (problems.length > 20) break;
  }
  if (problems.length) throw new Error(`Daily win rates contract failed: ${problems.slice(0, 5).join('; ')}${problems.length > 5 ? ` (+${problems.length - 5} more)` : ''}`);
  return { days: daily.days.length };
}
