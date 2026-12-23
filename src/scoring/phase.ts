import { APP_CONFIG } from '../config';
import type { CandidateScore, Hero, MatchupRow } from '../types';
import { expectedWinrate } from './baseline';
import type { BanSuggestion } from './bans';

/**
 * The order of the draft. Early in it most enemies are still unknown: a pick
 * that loses hard to heroes still open can be countered by the next enemy
 * pick. Late in it everything is known: a pure counter pick is right.
 *
 *  - counterRisk: how badly a hero does against the heroes the enemy can still
 *    pick — the mean of its K worst shrunk matchups among them (pp, ≤ 0 usually).
 *  - applyPhase: the candidates' score moves by their risk relative to the
 *    list's median, weighted by the share of enemy picks still to come
 *    (5 to come → full weight, 0 → none: the ranking is the counter pick).
 *    Only the list the counter scoring already chose is reordered: its bar
 *    for "good against these enemies" stays.
 */

export const PHASE = {
  /** Worst matchups averaged into the risk. */
  worstK: 3,
  /** Score points per point of risk with every enemy pick still to come. */
  weight: 0.6,
  /** A counter shown as a hero's danger from this shrunk delta (pp) down. */
  showFrom: -1.5,
} as const;

export type DraftPhase = 'first' | 'early' | 'mid' | 'counter';

/** By the enemies already known: none → first pick, all five → counter pick. */
export function draftPhase(enemyCount: number): DraftPhase {
  const left = 5 - enemyCount;
  return left >= 5 ? 'first' : left >= 3 ? 'early' : left >= 1 ? 'mid' : 'counter';
}

export interface CounterRisk {
  /** Mean of the K worst shrunk matchups against heroes still open (pp). */
  value: number;
  /** The heroes still open that beat it most (shrunk delta ≤ PHASE.showFrom), worst first. */
  counters: number[];
}

type Index = Map<number, Map<number, MatchupRow>>;
const indexes = new WeakMap<Map<number, MatchupRow[]>, Index>();
function indexOf(tables: Map<number, MatchupRow[]>): Index {
  let ix = indexes.get(tables);
  if (!ix) {
    ix = new Map();
    for (const [id, rows] of tables) ix.set(id, new Map(rows.map((r) => [r.hero_id, r])));
    indexes.set(tables, ix);
  }
  return ix;
}

/** `heroId` against every hero in `open` (rows of the open hero: its wins vs heroId). */
export function counterRisk(heroId: number, open: number[], matchupByEnemy: Map<number, MatchupRow[]>, base: Map<number, number> | undefined): CounterRisk | null {
  const cfg = APP_CONFIG.scoring;
  const ix = indexOf(matchupByEnemy);
  const deltas: { id: number; d: number }[] = [];
  for (const e of open) {
    if (e === heroId) continue;
    const row = ix.get(e)?.get(heroId);
    if (!row || row.games_played < cfg.minMatchesPerPair) continue;
    const wr = (100 * (row.games_played - row.wins)) / row.games_played;
    const raw = wr - (base ? expectedWinrate(base, heroId, e) : cfg.neutralWinrate);
    deltas.push({ id: e, d: (raw * row.games_played) / (row.games_played + cfg.shrinkageK) });
  }
  if (deltas.length < PHASE.worstK) return null;
  deltas.sort((a, b) => a.d - b.d);
  const worst = deltas.slice(0, PHASE.worstK);
  return { value: worst.reduce((s, x) => s + x.d, 0) / worst.length, counters: worst.filter((x) => x.d <= PHASE.showFrom).map((x) => x.id) };
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0; };

/**
 * Reorder a lane's candidates for the phase: finalScore moves by
 * weight × (enemy picks to come / 5) × (risk − the list's median risk);
 * `phase` on each candidate says by how much and who counters it.
 */
export function applyPhase(list: CandidateScore[], args: {
  enemyCount: number;
  /** Heroes the enemy can still pick: every hero not on the board or banned. */
  open: number[];
  matchupByEnemy: Map<number, MatchupRow[]>;
  baseWinrates: Map<number, number> | undefined;
  limit?: number;
}): CandidateScore[] {
  const share = Math.max(0, 5 - args.enemyCount) / 5;
  const limit = args.limit ?? APP_CONFIG.scoring.topN;
  if (share === 0 || !list.length) return list.slice(0, limit);
  const risks = list.map((c) => counterRisk(c.hero.id, args.open, args.matchupByEnemy, args.baseWinrates));
  const mid = median(risks.flatMap((r) => (r ? [r.value] : [])));
  return list
    .map((c, i) => {
      const r = risks[i];
      if (!r) return c;
      const adj = PHASE.weight * share * (r.value - mid);
      return { ...c, finalScore: c.finalScore + adj, phase: { adj, counters: r.counters } };
    })
    .sort((a, b) => b.finalScore - a.finalScore)
    .slice(0, limit);
}

/**
 * The first pick (nothing known): heroes strong on the position in this rank
 * (its shrunk win rate there, 50 = average) that are hard to counter by
 * anything still open. score = win rate edge + weight × (risk − median risk).
 */
export function safeFirstPicks<T extends { hero: Hero; score: number }>(strong: T[], args: {
  open: number[];
  matchupByEnemy: Map<number, MatchupRow[]>;
  baseWinrates: Map<number, number> | undefined;
  limit?: number;
}): (T & { risk: CounterRisk | null; safeScore: number })[] {
  const risks = strong.map((x) => counterRisk(x.hero.id, args.open, args.matchupByEnemy, args.baseWinrates));
  const mid = median(risks.flatMap((r) => (r ? [r.value] : [])));
  return strong
    .map((x, i) => ({ ...x, risk: risks[i], safeScore: x.score + PHASE.weight * ((risks[i]?.value ?? mid) - mid) }))
    .sort((a, b) => b.safeScore - a.safeScore)
    .slice(0, args.limit ?? 10);
}

/**
 * Bans before any pick (the ban phase): the heroes strongest in this rank
 * right now (shrunk base win rate), when there is no hero of yours to protect.
 */
export function metaBans(heroes: Hero[], base: Map<number, number> | undefined, exclude: number[], limit = APP_CONFIG.scoring.banSuggestions): BanSuggestion[] {
  if (!base) return [];
  const out = new Set(exclude);
  return heroes
    .filter((h) => !out.has(h.id) && base.has(h.id))
    .map((h) => ({ hero: h, score: (base.get(h.id) ?? 50) - 50, threats: [], fits: [] }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
