import type { MatchOverview, OverviewFact, OverviewReason, Side, SummaryInput } from './types';

/** Thresholds for the overview rules (gold, minutes, shares). */
export const OVERVIEW = { laneMajority: 2, fightShare: 0.6, minFights: 3, lateMinute: 30, lateEvenGold: 3000, lateLength: 40, objectivesRoshan: 2 } as const;

const sideOf = (radiant: boolean): Side => (radiant ? 'radiant' : 'dire');

/**
 * What happened, in one reason with the numbers behind it. Rules in a fixed
 * order (first match wins); when none is supported by the data, 'none' —
 * the card then says only who won.
 */
export function matchOverview(x: SummaryInput): MatchOverview {
  const { m, verdict: v } = x;
  const winner = sideOf(m.radiantWin);
  const forWinner = (adv: number) => (m.radiantWin ? adv : -adv);
  const decided = x.fights.filter((f) => f.radiantWon != null);
  const fightsWon = decided.filter((f) => f.radiantWon === m.radiantWin).length;
  const lanes = x.laning?.lanes.filter((l) => l.winner !== 'even') ?? [];
  const lanesWon = lanes.filter((l) => l.winner === winner).length;
  const rosh = m.objectives.filter((o) => o.kind === 'roshan');
  const roshWinner = rosh.filter((o) => o.radiant === m.radiantWin).length;
  const raxWinner = m.objectives.filter((o) => o.kind === 'barracks' && o.radiant === m.radiantWin).length;
  const adv = m.goldAdv ?? null;
  const leadAt = (minute: number) => (adv && adv.length > minute ? forWinner(adv[minute]) : null);
  const peak = adv ? adv.reduce((best, g, i) => (forWinner(g) > best.gold ? { gold: forWinner(g), minute: i } : best), { gold: 0, minute: 0 }) : null;

  const facts: OverviewFact[] = [];
  const addFights = () => { if (decided.length >= OVERVIEW.minFights) facts.push({ kind: 'fights', won: fightsWon, total: decided.length }); };
  const addRosh = () => { if (roshWinner > 0) facts.push({ kind: 'roshan', n: roshWinner }); };
  // lanes back a reason only when the winner won most of them
  const addLanes = () => { if (x.laning && lanesWon >= OVERVIEW.laneMajority) facts.push({ kind: 'lanes', won: lanesWon, total: x.laning.lanes.length }); };
  const addLead = () => { if (peak && peak.gold > 0) facts.push({ kind: 'lead', gold: peak.gold, minute: peak.minute }); };

  let reason: OverviewReason;
  if (v.kind === 'comeback' && v.deficit != null) { reason = 'comeback'; facts.push({ kind: 'deficit', gold: v.deficit }); addFights(); addRosh(); }
  else if (v.kind === 'stomp') { reason = 'stomp'; addLead(); addLanes(); addFights(); }
  else if (v.kind === 'close' && adv) { reason = 'close'; addFights(); addRosh(); }
  else if (lanes.length && lanesWon >= OVERVIEW.laneMajority && (leadAt(10) ?? 0) > 0 && adv && adv.slice(10).every((g) => forWinner(g) >= 0)) { reason = 'lanes'; addLanes(); addLead(); }
  else if (roshWinner >= OVERVIEW.objectivesRoshan && roshWinner > rosh.length - roshWinner) { reason = 'objectives'; addRosh(); if (raxWinner) facts.push({ kind: 'barracks', n: raxWinner }); addFights(); }
  else if (decided.length >= OVERVIEW.minFights && fightsWon / decided.length >= OVERVIEW.fightShare) { reason = 'fights'; addFights(); addRosh(); }
  else if (v.minute >= OVERVIEW.lateLength && (leadAt(OVERVIEW.lateMinute) ?? Infinity) <= OVERVIEW.lateEvenGold) { reason = 'lateGame'; addLead(); addFights(); }
  else if (adv) { reason = 'steady'; addLead(); addFights(); }
  else reason = 'none';

  const confidence = adv && m.parsed ? 1 : adv ? 0.6 : 0.3;
  return { winner, reason, minute: v.minute, facts: facts.slice(0, 3), confidence };
}
