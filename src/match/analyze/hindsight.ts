import type { Hero, MatchupRow, PositionDataset } from '../../types';
import { scoreCandidates } from '../../scoring/engine';
import type { Lane } from '../../scoring/positionsExtra';
import { winChance } from '../../scoring/winChance';
import type { MatchModel } from '../model';

/**
 * "What should you have picked": the draft assistant asked at the moment of
 * your pick (the allies and enemies already picked then, today's tables for
 * the lobby's rank), where your hero stood in its list for your position,
 * its top 3 instead, and the final draft's win chance with each of them in
 * your hero's place.
 */
export interface Hindsight {
  pos: Lane;
  heroId: number;
  /** Your hero's place in the list (1 = first); null = not in it (off-role for this position, or too few games). */
  rank: number | null;
  /** How many heroes the list has. */
  total: number;
  /** What was known when you picked (empty when the pick order is not known: the final draft is used). */
  known: { allies: number[]; enemies: number[]; bans: number[] };
  /** True when the list is as of your pick; false: against the final draft (first pick, or no pick order). */
  atPick: boolean;
  /** The final draft's win chance for your team, 0..1. */
  win: number;
  /** The list's best heroes other than yours, with the final draft's win chance had you picked them. */
  alternatives: { heroId: number; win: number }[];
}

export interface HindsightTables {
  heroes: Hero[];
  heroById: Map<number, Hero>;
  positions: PositionDataset;
  matchups: Map<number, MatchupRow[]>;
  synergy: Map<number, MatchupRow[]> | null;
  baseWinrates: Map<number, number> | undefined;
}

const TOP = 3;

export function hindsight(m: MatchModel, slot: number, pos: 1 | 2 | 3 | 4 | 5, t: HindsightTables): Hindsight | null {
  const me = m.players[slot];
  if (!me || m.players.length !== 10) return null;
  const lane = String(pos) as Lane;
  const ours = m.players.filter((p) => p.radiant === me.radiant);
  const theirs = m.players.filter((p) => p.radiant !== me.radiant).map((p) => p.heroId);
  const allies = ours.filter((p) => p.slot !== slot).map((p) => p.heroId);
  const bans = m.picksBans.filter((x) => !x.pick).map((x) => x.heroId);

  // what was on the board when you picked
  const order = [...m.picksBans].sort((a, b) => a.order - b.order);
  const at = order.findIndex((x) => x.pick && x.heroId === me.heroId);
  const before = at >= 0 ? order.slice(0, at) : [];
  const known = {
    allies: before.filter((x) => x.pick && x.radiant === me.radiant).map((x) => x.heroId),
    enemies: before.filter((x) => x.pick && x.radiant !== me.radiant).map((x) => x.heroId),
    bans: before.filter((x) => !x.pick).map((x) => x.heroId),
  };
  const atPick = at >= 0 && known.allies.length + known.enemies.length > 0;
  const askAllies = atPick ? known.allies : allies;
  const askEnemies = atPick ? known.enemies : theirs;

  // every hero in this match but yours, and every ban, is not a candidate (a teammate's later hero would be no advice)
  const taken = m.players.filter((p) => p.slot !== slot).map((p) => p.heroId);
  const list = scoreCandidates({
    heroes: t.heroes, heroById: t.heroById, positions: t.positions, baseWinrates: t.baseWinrates,
    matchupByEnemy: t.matchups, enemyIds: askEnemies,
    allyIds: askAllies, synergyByAlly: t.synergy,
    excludeIds: [...new Set([...bans, ...taken.filter((id) => !askAllies.includes(id) && !askEnemies.includes(id))])],
  }, lane, { topN: 1000 });
  if (!list.length) return null;

  const chance = (hero: number) => winChance({ team: [...allies, hero], enemies: theirs, matchupByEnemy: t.matchups, synergyByHero: t.synergy, baseWinrates: t.baseWinrates }).chance;
  const i = list.findIndex((c) => c.hero.id === me.heroId);
  return {
    pos: lane,
    heroId: me.heroId,
    rank: i >= 0 ? i + 1 : null,
    total: list.length,
    known: atPick ? known : { allies: [], enemies: [], bans: [] },
    atPick,
    win: chance(me.heroId),
    alternatives: list.filter((c) => c.hero.id !== me.heroId).slice(0, TOP).map((c) => ({ heroId: c.hero.id, win: chance(c.hero.id) })),
  };
}
