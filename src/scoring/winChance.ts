import { APP_CONFIG } from '../config';
import type { MatchupRow } from '../types';
import { expectedSynergyWinrate, expectedWinrate, NEUTRAL_WINRATE } from './baseline';

/**
 * Win chance of a full 5 v 5 draft, from the same statistics as the picks.
 *
 * The draft edge of your team, in win-rate points, is the sum of three parts:
 *   heroes   — Σ (base win rate − 50) of your heroes minus the enemies';
 *   counters — Σ over all 25 pairs of your hero's matchup advantage vs that enemy;
 *   synergy  — Σ over your 10 teammate pairs of the same-team advantage minus the enemy's.
 * Advantages are shrunk by sample size exactly like the candidate scores.
 *
 * The chance is a logistic of the edge. The slope was fitted on ~4000 public
 * ranked matches (OpenDota, Nov 2026) with all-ranks tables: all three parts
 * got nearly the same weight (0.032 / 0.037 / 0.038), so one slope is used.
 * On held-out matches the draft alone picked the winner ~60% of the time —
 * a draft decides a game only partly, and the numbers stay modest on purpose.
 */
export const WIN_SLOPE = 0.0345;

export interface PairEdge {
  a: number; b: number;
  /** Win-rate points, shrunk by sample size (positive = your favour for a matchup / the pair's team for synergy). */
  delta: number;
  /** Matches behind it. */
  games: number;
}

/** One hero's part of the "heroes" edge: its base win rate − 50 (an enemy's counts against you). */
export interface HeroEdge { id: number; ours: boolean; winrate: number; edge: number }

export interface WinChance {
  /** Your team's chance, 0..1. */
  chance: number;
  /** Parts of the edge, in win-rate points (positive = your favour). */
  heroes: number;
  counters: number;
  synergy: number;
  /** Strongest single factors for the explanation. */
  bestCounter: PairEdge | null;
  worstCounter: PairEdge | null;
  /** Every matchup with data, best for your team first. */
  pairs: PairEdge[];
  /** The parts, one by one — they add up to heroes / synergy exactly. */
  heroEdges: HeroEdge[];
  /** Teammate pairs with data: delta for that pair's own team (an enemy pair's counts against you). */
  synergyPairs: { ours: PairEdge[]; theirs: PairEdge[] };
}

const shrink = (raw: number, games: number) => (raw * games) / (games + APP_CONFIG.scoring.shrinkageK);

function index(tables: Map<number, MatchupRow[]> | null | undefined) {
  const out = new Map<number, Map<number, MatchupRow>>();
  if (!tables) return out;
  for (const [id, rows] of tables) out.set(id, new Map(rows.map((r) => [r.hero_id, r])));
  return out;
}

export function winChance(args: {
  team: number[];
  enemies: number[];
  /** Rows of enemy E: wins of E vs hero_id. */
  matchupByEnemy: Map<number, MatchupRow[]>;
  /** Rows of hero A: wins of the team with A and hero_id. Null = no synergy layer. */
  synergyByHero: Map<number, MatchupRow[]> | null;
  baseWinrates: Map<number, number> | undefined;
}): WinChance {
  const { team, enemies, baseWinrates } = args;
  const mu = index(args.matchupByEnemy);
  const sy = index(args.synergyByHero);
  const base = (id: number) => (baseWinrates?.get(id) ?? NEUTRAL_WINRATE) - NEUTRAL_WINRATE;

  const heroEdges: HeroEdge[] = [
    ...team.map((id) => ({ id, ours: true, winrate: base(id) + NEUTRAL_WINRATE, edge: base(id) })),
    ...enemies.map((id) => ({ id, ours: false, winrate: base(id) + NEUTRAL_WINRATE, edge: -base(id) })),
  ];
  const heroes = heroEdges.reduce((s, h) => s + h.edge, 0);

  let counters = 0;
  const pairs: PairEdge[] = [];
  for (const a of team) {
    for (const e of enemies) {
      const r = mu.get(e)?.get(a);
      if (!r || r.games_played <= 0) continue;
      const wr = (100 * (r.games_played - r.wins)) / r.games_played;
      const delta = shrink(wr - expectedWinrate(baseWinrates, a, e), r.games_played);
      counters += delta;
      pairs.push({ a, b: e, delta, games: r.games_played });
    }
  }

  const teamPairs = (ids: number[]) => {
    const out: PairEdge[] = [];
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const r = sy.get(ids[i])?.get(ids[j]);
        if (!r || r.games_played <= 0) continue;
        out.push({ a: ids[i], b: ids[j], games: r.games_played, delta: shrink((100 * r.wins) / r.games_played - expectedSynergyWinrate(baseWinrates, ids[i], ids[j]), r.games_played) });
      }
    }
    return out.sort((x, y) => y.delta - x.delta);
  };
  const synergyPairs = { ours: teamPairs(team), theirs: teamPairs(enemies) };
  const sum = (l: PairEdge[]) => l.reduce((s, p) => s + p.delta, 0);
  const synergy = sum(synergyPairs.ours) - sum(synergyPairs.theirs);

  const edge = heroes + counters + synergy;
  pairs.sort((x, y) => y.delta - x.delta);
  return {
    chance: 1 / (1 + Math.exp(-WIN_SLOPE * edge)),
    heroes,
    counters,
    synergy,
    bestCounter: pairs[0] && pairs[0].delta > 0.5 ? pairs[0] : null,
    worstCounter: pairs.length && pairs[pairs.length - 1].delta < -0.5 ? pairs[pairs.length - 1] : null,
    pairs,
    heroEdges,
    synergyPairs,
  };
}
