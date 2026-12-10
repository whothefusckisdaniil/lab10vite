import { get, PlayerError, type PlayerErrorKind } from '../player/api';
import { WRAPPED_YEAR, wrappedSeason } from './entry';
import { loadFullHistory, type HistoryEvent, type HistoryStatus } from './history';
import { resolveTimeZone, wrappedStats, type WrappedMode, yearPeriod, type WrappedMatchRow, type WrappedRatingRow, type WrappedStats } from './stats';

/**
 * LastPick Wrapped — data loader. From the browser, like the profile
 * (src/player/api.ts: same `get`, same timeout and error kinds, limits per
 * viewer IP).
 *
 * Requests (at most 3 + up to 3 small ones for names):
 *   required  /players/{id}                       profile, hidden history flag
 *   required  /players/{id}/matches?date=N&significant=0&project=…
 *             every match OpenDota knows since ~1 January, both modes in one
 *             response; cut to the exact [from, to) of the year in the chosen
 *             time zone, the mode picked here. `project=heroes` brings the ten
 *             players of each match, so teammates, rivals and enemy heroes are
 *             counted for the exact period — /peers and /heroes (relative
 *             `date` windows) are not needed.
 *   optional  /api/wrapped-history (ours → STRATZ) the full year, page by page:
 *             OpenDota only has what it saw while tracking the player (its
 *             refresh brings back just the last ~500 matches), STRATZ has
 *             every public match. Merged by match id, the fuller row wins
 *             (a parsed OpenDota row over everything). Skipped for a hidden
 *             profile; while our server is busy the page waits in line.
 *   optional  /players/{id}/ratings                rank points, cut by timestamp
 *   optional  /players/{x}                         names of the teammate / rival shown (≤ 3)
 *
 * Not requested: /heroes, /peers, /totals, /counts, /wardmap — they only take
 * a relative `date`, and nothing in Wrapped 1.0 needs them (stuns and APM come
 * exactly from the matches).
 *
 * Caching:
 *   memory        the raw rows per player and year (≈ 1–2 MB for an active
 *                 player) for 30 minutes — a time zone or mode switch costs no
 *                 request; never written to localStorage;
 *   localStorage  `lp.wrapped`: the computed result (a few KB) per player,
 *                 year, time zone and mode, 6 hours, the last 6; an older
 *                 copy is shown when OpenDota is over the limit or down.
 */

const STORE_KEY = 'lp.wrapped';
const STORE_MAX = 9; // three per player (all, normal, Turbo)
/** Bump when the stored shape changes. 4: full history (copies from OpenDota alone were often short). */
const STORE_VERSION = 4;
export const WRAPPED_TTL_MS = 6 * 3600 * 1000;
export const WRAPPED_RAW_TTL_MS = 30 * 60 * 1000;
/** UTC+14 is the earliest New Year: the request starts that much before 1 January UTC. */
const EARLIEST_ZONE_S = 14 * 3600;
const DAY = 86400;

/** The match fields Wrapped reads (see WrappedMatchRow). */
export const WRAPPED_MATCH_FIELDS = [
  'match_id', 'start_time', 'duration', 'player_slot', 'radiant_win', 'game_mode', 'lobby_type', 'hero_id',
  'kills', 'deaths', 'assists', 'gold_per_min', 'xp_per_min', 'last_hits', 'denies',
  'hero_damage', 'tower_damage', 'hero_healing',
  'item_0', 'item_1', 'item_2', 'item_3', 'item_4', 'item_5',
  'stuns', 'actions_per_min', 'version', 'heroes',
  'item_neutral', 'party_size', 'tower_kills', 'courier_kills', 'neutral_kills', 'lane_role', 'lane_efficiency_pct',
] as const;

/** `closed`: the season is over (from 16 Jan 2027) or the year is not 2026. */
export type WrappedErrorKind = PlayerErrorKind | 'badResponse' | 'futurePeriod' | 'closed';
export class WrappedError extends Error {
  constructor(public kind: WrappedErrorKind) { super(kind); }
}

/** How a request went. `skipped`: not needed; `empty`: answered with nothing. */
export type EndpointStatus = 'ok' | 'empty' | 'skipped' | WrappedErrorKind;

export interface WrappedLoadInput {
  accountId: number;
  year: number;
  /** IANA zone; an unknown one falls back to UTC. */
  timeZone?: string;
  mode?: WrappedMode;
  /** Skip the caches (the "refresh" button). */
  fresh?: boolean;
  /** Milliseconds; tests. */
  now?: number;
  /** What the loader is doing right now — for an honest loading screen. */
  onStep?: (step: WrappedStep) => void;
  /** Full-history progress and the place in line (step `history`). */
  onHistory?: (e: HistoryEvent) => void;
  /** Aborted = stop waiting for the full history, show what there is. */
  signal?: AbortSignal;
  /** The other modes of the same load: take the rows in memory as they are (even a short year). */
  reuseRaw?: boolean;
}

/** `request`: profile + OpenDota matches + rank; `history`: the full year; `compute`: counting; `people`: names of teammates. */
export type WrappedStep = 'request' | 'history' | 'compute' | 'people';

export interface WrappedPerson { name: string | null; avatar: string | null }

export interface WrappedData {
  v: number;
  /** accountId:year:timeZone:mode */
  key: string;
  stats: WrappedStats;
  player: { accountId: number; name: string | null; avatar: string | null; rankTier: number | null; hidden: boolean };
  /** Names for the people in stats.social. */
  people: Record<number, WrappedPerson>;
  source: {
    fetchedAt: number;
    /** Rows /matches and the full history returned (all modes, before any filter). */
    received: number;
    /** The full history (STRATZ): `full` = the whole year is there. */
    history: HistoryStatus;
    /** The relative window asked for: `date` days back from `now`, unix seconds. */
    request: { days: number; from: number; to: number };
    /** The time span of the rows that came back; null without rows. */
    sample: { first: number; last: number } | null;
    endpoints: { profile: EndpointStatus; matches: EndpointStatus; ratings: EndpointStatus; people: EndpointStatus };
  };
  /** An older stored copy, shown because OpenDota could not be reached. */
  stale: boolean;
}

interface RawProfile {
  profile?: { account_id?: number; personaname?: string | null; avatarfull?: string | null; fh_unavailable?: boolean | null } | null;
  rank_tier?: number | null;
}

/* ───────────── URLs ───────────── */

/** Days back from `nowSec` that reach the first possible New Year moment of `year`. */
export function requestDays(year: number, nowSec: number): number {
  const earliest = Date.UTC(year, 0, 1) / 1000 - EARLIEST_ZONE_S;
  return Math.max(1, Math.ceil((nowSec - earliest) / DAY));
}

export const wrappedUrls = (accountId: number, days: number) => ({
  profile: `/players/${accountId}`,
  matches: `/players/${accountId}/matches?date=${days}&significant=0&${WRAPPED_MATCH_FIELDS.map((f) => `project=${f}`).join('&')}`,
  ratings: `/players/${accountId}/ratings`,
});

/* ───────────── Caches ───────────── */

interface Raw {
  fetchedAt: number;
  rows: WrappedMatchRow[];
  received: number;
  days: number;
  profile: RawProfile;
  ratings: WrappedRatingRow[] | null;
  ratingsStatus: EndpointStatus;
  history: HistoryStatus;
}

const rawMem = new Map<string, Raw>();
const rawInflight = new Map<string, Promise<Raw>>();
const peopleMem = new Map<number, WrappedPerson>();

export const wrappedKey = (accountId: number, year: number, timeZone: string, mode: WrappedMode) => `${accountId}:${year}:${timeZone}:${mode}`;

function readStore(): Record<string, WrappedData> {
  try {
    const all = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}') as Record<string, WrappedData>;
    return Object.fromEntries(Object.entries(all).filter(([, d]) => d?.v === STORE_VERSION && d.stats));
  } catch {
    return {};
  }
}

function writeStore(d: WrappedData) {
  try {
    const all = readStore();
    all[d.key] = { ...d, stale: false };
    const keep = Object.entries(all).sort((a, b) => b[1].source.fetchedAt - a[1].source.fetchedAt).slice(0, STORE_MAX);
    localStorage.setItem(STORE_KEY, JSON.stringify(Object.fromEntries(keep)));
  } catch { /* storage full or blocked */ }
}

/** The stored result, however old (null if none). */
export function cachedWrapped(accountId: number, year: number, timeZone: string, mode: WrappedMode = 'normal'): WrappedData | null {
  return readStore()[wrappedKey(accountId, year, resolveTimeZone(timeZone), mode)] ?? null;
}

export function clearWrappedCache() {
  rawMem.clear();
  rawInflight.clear();
  peopleMem.clear();
  try { localStorage.removeItem(STORE_KEY); } catch { /* ignore */ }
}

/* ───────────── Requests ───────────── */

const kindOf = (e: unknown): WrappedErrorKind => (e instanceof WrappedError || e instanceof PlayerError ? e.kind : 'badResponse');

/** The required pair, then ratings (optional): one response serves every zone and both modes. */
/**
 * A copy is current while it is young and the year has not ended since it
 * was taken: rows fetched on 31 December miss the last hours of the year, so
 * from 1 January they are refetched (still usable as a stale fallback).
 */
export function wrappedCopyCurrent(fetchedAt: number, now: number, periodEndMs: number, ttl: number): boolean {
  return now - fetchedAt < ttl && !(fetchedAt < periodEndMs && now >= periodEndMs);
}

interface RawOptions { onStep?: (s: WrappedStep) => void; onHistory?: (e: HistoryEvent) => void; signal?: AbortSignal; reuse?: boolean }
/** A copy with the whole year (or all there can be): a new load may reuse it. */
const complete = (h: HistoryStatus) => h === 'full' || h === 'hidden' || h === 'unavailable';

async function loadRaw(accountId: number, year: number, now: number, fresh: boolean, periodEndMs: number, opt: RawOptions = {}): Promise<Raw> {
  const key = `${accountId}:${year}`;
  const hit = rawMem.get(key);
  if (hit && !fresh && wrappedCopyCurrent(hit.fetchedAt, now, periodEndMs, WRAPPED_RAW_TTL_MS) && (opt.reuse || complete(hit.history))) return hit;
  const running = rawInflight.get(key);
  if (running && !fresh) return running;

  const job = (async (): Promise<Raw> => {
    const days = requestDays(year, now / 1000);
    const urls = wrappedUrls(accountId, days);
    const ratingsJob = get<unknown>(urls.ratings).then(
      (r): [WrappedRatingRow[] | null, EndpointStatus] => (Array.isArray(r) ? [r as WrappedRatingRow[], r.length ? 'ok' : 'empty'] : [null, 'badResponse']),
      (e): [null, EndpointStatus] => [null, kindOf(e)],
    );
    let profile: unknown, rows: unknown;
    try {
      [profile, rows] = await Promise.all([get<unknown>(urls.profile), get<unknown>(urls.matches)]);
    } catch (e) {
      await ratingsJob;
      throw new WrappedError(kindOf(e));
    }
    const p = profile as RawProfile | null;
    if (!p || typeof p !== 'object' || !p.profile || typeof p.profile !== 'object') throw new WrappedError('notFound');
    if (!Array.isArray(rows)) throw new WrappedError('badResponse');
    // the full year where OpenDota has holes (not for a profile that hides its matches)
    let history: HistoryStatus = 'hidden';
    let more: WrappedMatchRow[] = [];
    if (!p.profile.fh_unavailable) {
      opt.onStep?.('history');
      const full = await loadFullHistory({
        accountId,
        from: Date.UTC(year, 0, 1) / 1000 - EARLIEST_ZONE_S,
        to: Date.UTC(year + 1, 0, 1) / 1000 + 12 * 3600,
        nowSec: now / 1000,
        onEvent: opt.onHistory,
        signal: opt.signal,
      });
      history = full.status;
      more = full.rows;
    }
    const [ratings, ratingsStatus] = await ratingsJob;
    const all = [...(rows as WrappedMatchRow[]), ...more];
    const raw: Raw = { fetchedAt: now, rows: all, received: all.length, days, profile: p, ratings, ratingsStatus, history };
    // a short year serves the other modes of this load only; the next load tries the whole year again
    rawMem.set(key, raw);
    return raw;
  })();
  rawInflight.set(key, job);
  try { return await job; } finally { if (rawInflight.get(key) === job) rawInflight.delete(key); }
}

/** Names and avatars of the people shown; each failure only leaves a name out. */
async function loadPeople(ids: number[]): Promise<{ people: Record<number, WrappedPerson>; status: EndpointStatus }> {
  const people: Record<number, WrappedPerson> = {};
  if (!ids.length) return { people, status: 'skipped' };
  let failed: EndpointStatus | null = null;
  await Promise.all(ids.map(async (id) => {
    const hit = peopleMem.get(id);
    if (hit) { people[id] = hit; return; }
    try {
      const p = (await get<RawProfile>(`/players/${id}`))?.profile;
      const person = { name: p?.personaname || null, avatar: p?.avatarfull || null };
      peopleMem.set(id, person);
      people[id] = person;
    } catch (e) {
      failed = kindOf(e);
    }
  }));
  return { people, status: failed ?? 'ok' };
}

/* ───────────── Loader ───────────── */

/**
 * Wrapped for one player, year, time zone and mode. Throws WrappedError on
 * the required data (profile, matches) unless a stored copy exists — then
 * that copy comes back with `stale: true`.
 */
export async function loadWrappedData(input: WrappedLoadInput): Promise<WrappedData> {
  const now = input.now ?? Date.now();
  const mode: WrappedMode = input.mode ?? 'normal';
  const timeZone = resolveTimeZone(input.timeZone);
  const { accountId, year } = input;
  const key = wrappedKey(accountId, year, timeZone, mode);
  // one edition only: 2026, and nothing at all once its season is over
  if (year !== WRAPPED_YEAR || wrappedSeason(new Date(now), timeZone) === 'over') throw new WrappedError('closed');
  const period = yearPeriod(year, timeZone);
  if (period.from > now / 1000) throw new WrappedError('futurePeriod');
  const periodEndMs = period.to * 1000;

  const stored = readStore()[key];
  if (stored && !input.fresh && wrappedCopyCurrent(stored.source.fetchedAt, now, periodEndMs, WRAPPED_TTL_MS)) return { ...stored, stale: false };

  let raw: Raw;
  try {
    input.onStep?.('request');
    raw = await loadRaw(accountId, year, now, !!input.fresh, periodEndMs, { onStep: input.onStep, onHistory: input.onHistory, signal: input.signal, reuse: input.reuseRaw });
  } catch (e) {
    const kind = kindOf(e);
    if (stored && kind !== 'notFound') return { ...stored, stale: true };
    throw e instanceof WrappedError ? e : new WrappedError(kind);
  }

  const hidden = !!raw.profile.profile?.fh_unavailable;
  input.onStep?.('compute');
  const stats = wrappedStats({
    accountId,
    profile: { hidden },
    matches: raw.rows,
    // the full year was asked for and not all came (failed, or the viewer did
    // not wait): months may be missing, streaks and the like are not "verified".
    // No history server at all (`unavailable`) = OpenDota alone, as before.
    historyIncomplete: !complete(raw.history),
    // rank tiers are for normal ranked games only
    ratings: mode === 'normal' ? raw.ratings : null,
    year,
    timeZone,
    mode,
    now: now / 1000,
  });

  const shown = [stats.social.frequentTeammate, stats.social.bestTeammate, stats.social.rival]
    .map((p) => p?.accountId)
    .filter((id, i, all): id is number => id != null && all.indexOf(id) === i);
  if (shown.length) input.onStep?.('people');
  const { people, status: peopleStatus } = await loadPeople(shown);

  let first = Infinity, last = -Infinity;
  for (const r of raw.rows) {
    const t = r?.start_time;
    if (typeof t === 'number' && Number.isFinite(t)) { first = Math.min(first, t); last = Math.max(last, t); }
  }
  const askedAt = Math.floor(raw.fetchedAt / 1000);
  const data: WrappedData = {
    v: STORE_VERSION,
    key,
    stats,
    player: {
      accountId,
      name: raw.profile.profile?.personaname || null,
      avatar: raw.profile.profile?.avatarfull || null,
      rankTier: typeof raw.profile.rank_tier === 'number' ? raw.profile.rank_tier : null,
      hidden,
    },
    people,
    source: {
      fetchedAt: raw.fetchedAt,
      received: raw.received,
      history: raw.history,
      request: { days: raw.days, from: askedAt - raw.days * DAY, to: askedAt },
      sample: first <= last ? { first, last } : null,
      endpoints: {
        profile: 'ok',
        matches: raw.received ? 'ok' : 'empty',
        ratings: mode === 'normal' ? raw.ratingsStatus : 'skipped',
        people: peopleStatus,
      },
    },
    stale: false,
  };
  // a short year is not saved for 6 hours: the next visit tries the full one
  if (complete(raw.history)) writeStore(data);
  return data;
}

/** The whole year of one player: both modes together, and each on its own. */
export interface WrappedYear {
  all: WrappedData;
  normal: WrappedData;
  turbo: WrappedData;
}

/**
 * All three views of the year. One request set: the first load fetches the
 * rows (both modes in one response), the other two are computed from the
 * same rows in memory.
 */
export async function loadWrappedYear(input: Omit<WrappedLoadInput, 'mode'>): Promise<WrappedYear> {
  const all = await loadWrappedData({ ...input, mode: 'all' });
  const rest = { ...input, fresh: false, onStep: undefined, onHistory: undefined, reuseRaw: true };
  const [normal, turbo] = await Promise.all([loadWrappedData({ ...rest, mode: 'normal' }), loadWrappedData({ ...rest, mode: 'turbo' })]);
  return { all, normal, turbo };
}
