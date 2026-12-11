import type { WrappedData } from './api';
import type { Badge } from './story';

/**
 * "Duel of the year": two players' years side by side, row by row. Each row
 * goes to whoever is ahead; a row either side has no number for is shown but
 * not scored. Pure: the page draws it, the share card draws it, tests check it.
 */

export type CompareId =
  | 'matches' | 'winrate' | 'hours' | 'kda' | 'gpm' | 'heroDamage' | 'killsRecord' | 'winStreak' | 'days' | 'badges';

export interface CompareRow {
  id: CompareId;
  a: number | null;
  b: number | null;
  /** Who is ahead; 'tie' when equal (within the row's step); null when a side has no number. */
  better: 'a' | 'b' | 'tie' | null;
}

export interface Duel {
  rows: CompareRow[];
  score: { a: number; b: number };
  winner: 'a' | 'b' | 'tie';
}

/** Equal within this much (a win rate 0.04 pp apart is a tie). */
const STEP: Partial<Record<CompareId, number>> = { winrate: 0.05, kda: 0.005, gpm: 0.5, heroDamage: 0.5, hours: 0.5 };

const avg = (v: { value: number | null; n: number } | null | undefined) => (v && v.n ? v.value : null);

function values(d: WrappedData, badges: Badge[]): Record<CompareId, number | null> {
  const s = d.stats;
  return {
    matches: s.totals.matches || null,
    winrate: s.totals.winrate,
    hours: s.totals.duration.n ? s.totals.duration.total / 3600 : null,
    kda: s.totals.kdaRatio.value,
    gpm: avg(s.style.gpm),
    heroDamage: avg(s.style.heroDamage),
    killsRecord: s.records.kills?.value ?? null,
    winStreak: s.activity.longestWinStreak?.length ?? null,
    days: s.activity.uniqueDays || null,
    badges: badges.filter((b) => b.earned).length,
  };
}

export const COMPARE_ROWS: CompareId[] = ['matches', 'winrate', 'hours', 'kda', 'gpm', 'heroDamage', 'killsRecord', 'winStreak', 'days', 'badges'];

export function compareYears(a: WrappedData, aBadges: Badge[], b: WrappedData, bBadges: Badge[]): Duel {
  const va = values(a, aBadges), vb = values(b, bBadges);
  const rows = COMPARE_ROWS.map((id): CompareRow => {
    const x = va[id], y = vb[id];
    if (x == null || y == null) return { id, a: x, b: y, better: null };
    const step = STEP[id] ?? 0;
    return { id, a: x, b: y, better: Math.abs(x - y) <= step ? 'tie' : x > y ? 'a' : 'b' };
  });
  const score = { a: rows.filter((r) => r.better === 'a').length, b: rows.filter((r) => r.better === 'b').length };
  return { rows, score, winner: score.a === score.b ? 'tie' : score.a > score.b ? 'a' : 'b' };
}

/** People to offer for a duel: the year's most frequent teammate, best duo and rival (named ones first), never the player. */
export interface DuelCandidate { accountId: number; name: string | null; avatar: string | null; why: 'teammate' | 'best' | 'rival' }

export function duelCandidates(d: WrappedData): DuelCandidate[] {
  const s = d.stats.social;
  const out: DuelCandidate[] = [];
  const add = (p: { accountId: number } | null, why: 'teammate' | 'best' | 'rival') => {
    if (!p || p.accountId === d.player.accountId || out.some((x) => x.accountId === p.accountId)) return;
    out.push({ accountId: p.accountId, name: d.people[p.accountId]?.name ?? null, avatar: d.people[p.accountId]?.avatar ?? null, why });
  };
  add(s.frequentTeammate, 'teammate');
  add(s.bestTeammate, 'best');
  add(s.rival, 'rival');
  return out;
}
