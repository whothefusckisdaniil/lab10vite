/**
 * Our own model of a finished match. Everything in src/match works on this,
 * never on the raw OpenDota response: if OpenDota ever stops being enough,
 * only normalize.ts changes.
 */

/** Per-player numbers the match review compares. */
export type ReviewStat = 'gpm' | 'xpm' | 'lastHits' | 'heroDamage' | 'towerDamage' | 'heroHealing';

export interface MatchPurchase { key: string; time: number }

export interface MatchPlayer {
  /** 0..4 Radiant, 5..9 Dire. */
  slot: number;
  radiant: boolean;
  heroId: number;
  /** Null when the profile is private. */
  accountId: number | null;
  name: string | null;
  /** OpenDota rank tier (e.g. 74 = Divine 4), null when unknown. */
  rankTier: number | null;
  kills: number;
  deaths: number;
  assists: number;
  lastHits: number;
  denies: number;
  gpm: number;
  xpm: number;
  netWorth: number;
  heroDamage: number;
  towerDamage: number;
  heroHealing: number;
  level: number;
  /** Final inventory (item ids, empty slots dropped). */
  items: number[];
  backpack: number[];
  neutral: number | null;
  scepter: boolean;
  shard: boolean;
  /** Abandoned the game. */
  leaver: boolean;
  /** Parsed only: 1 safe, 2 mid, 3 off, 4 jungle. */
  laneRole: number | null;
  roaming: boolean;
  /** Parsed only. */
  purchases: MatchPurchase[] | null;
  /** Parsed only: gold / last hits by minute. */
  goldT: number[] | null;
  lhT: number[] | null;
  xpT: number[] | null;
  dnT: number[] | null;
  /** OpenDota's lane efficiency at 10 min (0..1 of the ideal lane gold), parsed only. */
  laneEff: number | null;
  /** Seconds spent dead, parsed only. */
  deadSeconds: number | null;
  /** Parsed only: when the player died (seconds). */
  deathTimes: number[] | null;
  /**
   * Parsed only: where the hero was from the pre-game to 10:00 — OpenDota samples the position
   * every second (lane_pos), map 0..1 with the seconds spent in each cell. Not timed.
   */
  lanePos?: { x: number; y: number; n: number }[] | null;
  /** Parsed only: when the player killed an enemy hero (seconds, from their kills log). */
  killTimes: number[] | null;
  /** When the player bought back (seconds); null = no buyback log (not "no buybacks"). */
  buybackTimes: number[] | null;
  obsPlaced: number | null;
  campsStacked: number | null;
  stuns: number | null;
  /** 0..1, parsed only. */
  teamfightShare: number | null;
  /** Stats OpenDota did not return for this player (shown as 0 elsewhere, but unknown — not zero). */
  missing?: ReviewStat[];
  /** OpenDota per-hero percentiles (0..1) over all ranks. */
  bench: { gpm: number | null; xpm: number | null; lhpm: number | null; damage: number | null };
}

export type ObjectiveKind = 'firstblood' | 'roshan' | 'tower' | 'barracks' | 'ancient';

export interface MatchObjective {
  time: number;
  kind: ObjectiveKind;
  /** Side that got it (killed the building, Roshan, drew first blood). */
  radiant: boolean;
  /** The hero who did it, when logged: last hit on a building, the Aegis pickup after Roshan (slot). */
  by?: number;
  /** Buildings: which one, without its owner — tower1_top, melee_rax_mid, tower4, fort. */
  building?: string;
}

export interface MatchTeamfight {
  start: number;
  end: number;
  radiantDeaths: number;
  direDeaths: number;
  /** Gold change of Radiant minus Dire over the fight. */
  goldSwing: number;
  /** Slots of players who died in it. */
  dead: number[];
  /** Per player (index = slot). */
  players: { deaths: number; kills: number; goldDelta: number; damage: number; buyback: boolean }[];
  /** Who killed whom (slots), from each player's "killed" list; n = times in this fight. */
  kills: { killer: number; victim: number; n: number }[];
  /** Where each death in it happened (map 0..1, y up), from the replay; empty when not logged. */
  deathsAt: { slot: number; x: number; y: number }[];
}

export interface MatchWard {
  slot: number;
  radiant: boolean;
  kind: 'obs' | 'sen';
  time: number;
  /** Map position 0..1, x to the right (east), y up (towards Dire). */
  x: number;
  y: number;
  /** When it left the map (expired or destroyed); null = until the end. */
  end: number | null;
  /** Slot of the enemy hero that destroyed it, null otherwise. */
  killedBy: number | null;
}

export interface PickBan { heroId: number; pick: boolean; radiant: boolean; order: number }

/**
 * Bump on any change of MatchModel's shape: cached models (localStorage) of an
 * older version are dropped and refetched instead of crashing new code.
 */
export const MODEL_VERSION = 5;

export interface MatchModel {
  id: number;
  startTime: number;
  duration: number;
  radiantWin: boolean;
  gameMode: number;
  lobbyType: number;
  patchId: number | null;
  /** Replay parsed: timelines, purchases, teamfights. */
  parsed: boolean;
  radiantScore: number;
  direScore: number;
  picksBans: PickBan[];
  players: MatchPlayer[];
  /** Per minute, Radiant minus Dire. Parsed only. */
  goldAdv: number[] | null;
  xpAdv: number[] | null;
  objectives: MatchObjective[];
  teamfights: MatchTeamfight[];
  /** Parsed only (empty otherwise). */
  wards: MatchWard[];
}

/** All Pick, Captains Mode, Random/Single/Captains Draft, Ranked All Pick. */
const DRAFT_MODES = new Set([1, 2, 3, 4, 8, 16, 22]);

/** Modes where a draft verdict makes sense (not Turbo, Ability Draft, customs). */
export function hasRealDraft(m: Pick<MatchModel, 'gameMode' | 'players'>): boolean {
  return DRAFT_MODES.has(m.gameMode) && m.players.length === 10;
}

export const team = (m: MatchModel, radiant: boolean) => m.players.filter((p) => p.radiant === radiant);

/** Turbo: faster gold, experience and respawns — never compared with the norms of normal games. */
export const TURBO_MODE = 23;
export const isTurbo = (m: Pick<MatchModel, 'gameMode'> | { gameMode: number }) => m.gameMode === TURBO_MODE;
