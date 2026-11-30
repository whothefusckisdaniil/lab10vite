import type { Verdict, Swing } from '../analyze/story';
import type { FightSummary } from '../analyze/fights';
import type { Laning } from '../analyze/lanes';
import type { DeathsSummary } from '../analyze/deaths';
import type { MatchModel } from '../model';
import type { Pos } from '../analyze/players';

/**
 * Match Summary 2.0: a short, rule-based story of the match built only from
 * the existing analyzers (verdict, swings, fights, deaths, laning) — no
 * second version of any of them, no generated prose. Texts are i18n keys
 * filled with these numbers, so the same match always reads the same.
 */
export interface SummaryInput {
  m: MatchModel;
  verdict: Verdict;
  swings: Swing[];
  fights: FightSummary[];
  laning: Laning | null;
  deaths: DeathsSummary | null;
  pos: Map<number, Pos>;
}

export type Side = 'radiant' | 'dire';

/** Why the winner won — the first rule that the data supports, else 'none'. */
export type OverviewReason = 'comeback' | 'stomp' | 'close' | 'lanes' | 'objectives' | 'fights' | 'lateGame' | 'steady' | 'none';

export type OverviewFact =
  | { kind: 'fights'; won: number; total: number }
  | { kind: 'roshan'; n: number }
  | { kind: 'lanes'; won: number; total: number }
  | { kind: 'lead'; gold: number; minute: number }
  | { kind: 'deficit'; gold: number }
  | { kind: 'barracks'; n: number };

export interface MatchOverview {
  winner: Side;
  reason: OverviewReason;
  minute: number;
  /** Up to three numbers that back the reason. */
  facts: OverviewFact[];
  /** 0..1: how much of the match the data covers (timelines, fights). */
  confidence: number;
}

export type MomentKind = 'fight' | 'roshan' | 'push' | 'swing';

export interface MomentFollowUp { roshan: number; towers: number; barracks: number; ancient: boolean }

export interface KeyMoment {
  id: string;
  /** Seconds from the start. */
  time: number;
  kind: MomentKind;
  /** Who gained from it; null for an even trade. */
  side: Side | null;
  /** Deaths of each side in it (fights). */
  radiantDeaths: number;
  direDeaths: number;
  /** Gold change in the gaining side's favour over the moment (≥ 0 when known). */
  gold: number | null;
  /** What the gaining side took right after. */
  followUp: MomentFollowUp;
  /** Cores (positions 1–2) of the losing side who died in it. */
  coreDeaths: number[];
  buybacks: number[];
  /** Everyone who died in it (slots). */
  dead: number[];
  /** Everyone who got a kill in it (slots). */
  killers: number[];
  impact: number;
  /** Where the existing analysis shows it. */
  target: { slide: 'fights' | 'flow' | 'deaths'; time: number };
}
