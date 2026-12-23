import { env } from './env.js';

/**
 * What a signed-in player keeps on the server: favourite heroes, roles and
 * improvement goals.
 * Keyed by the Dota account id Steam confirmed. Upstash Redis over its REST
 * API (no client library); the interface keeps the storage swappable.
 */
export interface UserSettings {
  favorites: number[];
  roles: string[];
  /** Improvement goals (src/goals): the active one and the finished ones; absent = never synced. */
  goals?: SyncedGoals;
  /** ms */
  updatedAt: number;
}

export interface SettingsStore {
  get(accountId: number): Promise<UserSettings | null>;
  set(accountId: number, s: UserSettings): Promise<void>;
  delete(accountId: number): Promise<void>;
}

const key = (accountId: number) => `lp:settings:${accountId}`;

export function redisStore(url = env.redisUrl(), token = env.redisToken(), fetchImpl: typeof fetch = fetch): SettingsStore | null {
  if (!url || !token) return null;
  const cmd = async (args: (string | number)[]) => {
    const res = await fetchImpl(url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args), signal: AbortSignal.timeout(3_000) });
    if (!res.ok) throw new Error(`redis ${res.status}`);
    return ((await res.json()) as { result: unknown }).result;
  };
  return {
    async get(id) {
      const raw = await cmd(['GET', key(id)]);
      if (typeof raw !== 'string') return null;
      try { return cleanSettings(JSON.parse(raw)); } catch { return null; }
    },
    async set(id, s) { await cmd(['SET', key(id), JSON.stringify(s)]); },
    async delete(id) { await cmd(['DEL', key(id)]); },
  };
}

export interface SyncedGoals { active: Record<string, unknown> | null; past: Record<string, unknown>[] }

export const MAX_FAVORITES = 10;
/** Finished goals kept, newest first. */
export const MAX_PAST_GOALS = 30;
const METRICS = ['gpm', 'xpm', 'lastHits', 'deaths', 'ka', 'damage', 'towers', 'healing'];
const STATUSES = ['active', 'completed', 'replaced'];
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** One goal, only its known fields, each of the right type; null when it is not a goal. */
function cleanGoal(x: unknown): Record<string, unknown> | null {
  if (!x || typeof x !== 'object') return null;
  const g = x as Record<string, unknown>;
  const b = g.baseline as Record<string, unknown> | undefined;
  if (typeof g.id !== 'string' || g.id.length > 64 || !num(g.accountId) || !num(g.heroId) || !num(g.gameMode)
    || typeof g.metric !== 'string' || !METRICS.includes(g.metric) || typeof g.status !== 'string' || !STATUSES.includes(g.status)
    || !b || !num(b.value) || !num(b.sample) || !num(g.createdAt) || !num(g.sourceMatchId)) return null;
  const out: Record<string, unknown> = {
    id: g.id, accountId: g.accountId, heroId: g.heroId, gameMode: g.gameMode, metric: g.metric, lowerIsBetter: g.lowerIsBetter === true,
    baseline: { value: b.value, sample: b.sample }, sourceMatchId: g.sourceMatchId, createdAt: g.createdAt, status: g.status,
  };
  if (num(g.endedAt)) out.endedAt = g.endedAt;
  const o = g.outcome as Record<string, unknown> | undefined;
  if (o && typeof o === 'object') {
    if (o.kind === 'measured' && num(o.value) && num(o.count) && ['better', 'worse', 'same'].includes(o.trend as string)) out.outcome = { kind: 'measured', value: o.value, count: o.count, trend: o.trend };
    else if (o.kind === 'insufficient' && num(o.count) && num(o.needed)) out.outcome = { kind: 'insufficient', count: o.count, needed: o.needed };
    else if (o.kind === 'unknown') out.outcome = { kind: 'unknown' };
  }
  return out;
}

/** Goals as stored: a valid active one (or none), at most MAX_PAST_GOALS finished ones; null when not goals at all. */
export function cleanGoals(x: unknown): SyncedGoals | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as { active?: unknown; past?: unknown };
  if (!Array.isArray(o.past)) return null;
  const active = cleanGoal(o.active);
  return {
    active: active && active.status === 'active' ? active : null,
    past: o.past.slice(0, MAX_PAST_GOALS * 2).map(cleanGoal).filter((g): g is Record<string, unknown> => !!g && g.status !== 'active').slice(0, MAX_PAST_GOALS),
  };
}
const ROLES = ['1', '2', '3', '4', '5'];

/** Only valid data is ever stored: ≤ 10 distinct hero ids, known roles. */
export function cleanSettings(x: unknown, now = Date.now()): UserSettings | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as { favorites?: unknown; roles?: unknown; updatedAt?: unknown };
  if (!Array.isArray(o.favorites) || !Array.isArray(o.roles)) return null;
  const favorites = [...new Set(o.favorites.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0 && n < 1000))].slice(0, MAX_FAVORITES);
  const roles = ROLES.filter((r) => (o.roles as unknown[]).includes(r));
  const updatedAt = typeof o.updatedAt === 'number' && Number.isFinite(o.updatedAt) ? o.updatedAt : now;
  const goals = cleanGoals((x as { goals?: unknown }).goals);
  return goals ? { favorites, roles, goals, updatedAt } : { favorites, roles, updatedAt };
}
