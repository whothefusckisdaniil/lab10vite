import type { MatchObjective } from '../model';
import type { KeyMoment, MomentFollowUp, Side, SummaryInput } from './types';

/**
 * The few events that changed the game. Candidates come from the existing
 * analyzers — teamfights (kills already grouped into fights), Roshan kills,
 * barracks pushes, gold swings — each scored on what it changed:
 *
 *   impact = losing side's deaths + gold swing (per 1 000) + 1 per core
 *            (pos 1–2) of the loser killed + 0.5 per buyback
 *            + what the winner took within 90 s after: Roshan 3, barracks 2,
 *              tower 1, the Ancient 10
 *
 * Events within 90 s of a picked one are the same moment (a fight and the
 * Roshan after it are one card). Up to three, at least `minImpact` each —
 * fewer cards rather than a made-up one. Shown in game order.
 */
export const MOMENTS = { max: 3, minImpact: 4, followUp: 90, apart: 90, minFightDeaths: 3, pushWindow: 120 } as const;

const W = { roshan: 3, barracks: 2, tower: 1, ancient: 10, core: 1, buyback: 0.5 } as const;
const sideOf = (radiant: boolean): Side => (radiant ? 'radiant' : 'dire');
const noFollowUp = (): MomentFollowUp => ({ roshan: 0, towers: 0, barracks: 0, ancient: false });

function followUp(objectives: MatchObjective[], radiant: boolean, from: number, to: number): MomentFollowUp {
  const f = noFollowUp();
  for (const o of objectives) {
    if (o.radiant !== radiant || o.time < from || o.time > to) continue;
    if (o.kind === 'roshan') f.roshan++;
    else if (o.kind === 'tower') f.towers++;
    else if (o.kind === 'barracks') f.barracks++;
    else if (o.kind === 'ancient') f.ancient = true;
  }
  return f;
}
const followValue = (f: MomentFollowUp) => f.roshan * W.roshan + f.barracks * W.barracks + f.towers * W.tower + (f.ancient ? W.ancient : 0);

export function getMatchKeyMoments(x: SummaryInput): KeyMoment[] {
  const { m } = x;
  const cands: KeyMoment[] = [];
  const isCore = (slot: number) => { const p = x.pos.get(slot); return p === 1 || p === 2; };

  // 1. teamfights
  for (const f of x.fights) {
    const deaths = f.radiantDeaths + f.direDeaths;
    if (deaths < MOMENTS.minFightDeaths) continue;
    const radiant = f.radiantWon;
    const fu = radiant == null ? noFollowUp() : followUp(m.objectives, radiant, f.start, f.end + MOMENTS.followUp);
    const loserDead = radiant == null ? [] : f.dead.filter((s) => m.players[s] && m.players[s].radiant !== radiant);
    const cores = loserDead.filter(isCore);
    const gold = radiant == null ? Math.abs(f.goldSwing) : Math.max(0, radiant ? f.goldSwing : -f.goldSwing);
    const impact = (radiant == null ? 0 : loserDead.length) + gold / 1000 + cores.length * W.core + f.buybacks.length * W.buyback + followValue(fu);
    cands.push({
      id: `fight-${f.start}`, time: f.start, kind: 'fight', side: radiant == null ? null : sideOf(radiant),
      radiantDeaths: f.radiantDeaths, direDeaths: f.direDeaths, gold, followUp: fu, coreDeaths: cores, buybacks: f.buybacks,
      dead: f.dead, killers: f.killers.map((k) => k.slot), impact, target: { slide: 'fights', time: f.start },
    });
  }

  // 2. Roshan kills (their follow-up: what the Aegis bought in the next 3 minutes)
  for (const o of m.objectives.filter((o) => o.kind === 'roshan')) {
    const fu = followUp(m.objectives.filter((x) => x.kind !== 'roshan'), o.radiant, o.time, o.time + 180);
    cands.push({
      id: `roshan-${o.time}`, time: o.time, kind: 'roshan', side: sideOf(o.radiant), radiantDeaths: 0, direDeaths: 0, gold: null,
      followUp: { ...fu, roshan: 1 }, coreDeaths: [], buybacks: [], dead: [], killers: [], impact: W.roshan + followValue(fu), target: { slide: 'flow', time: o.time },
    });
  }

  // 3. barracks pushes: one side's barracks within two minutes
  const rax = m.objectives.filter((o) => o.kind === 'barracks' || o.kind === 'ancient').sort((a, b) => a.time - b.time);
  for (let i = 0; i < rax.length;) {
    let j = i;
    while (j + 1 < rax.length && rax[j + 1].radiant === rax[i].radiant && rax[j + 1].time - rax[i].time <= MOMENTS.pushWindow) j++;
    const group = rax.slice(i, j + 1);
    const fu = followUp(group, rax[i].radiant, rax[i].time, rax[j].time);
    cands.push({
      id: `push-${rax[i].time}`, time: rax[i].time, kind: 'push', side: sideOf(rax[i].radiant), radiantDeaths: 0, direDeaths: 0, gold: null,
      followUp: fu, coreDeaths: [], buybacks: [], dead: [], killers: [], impact: followValue(fu), target: { slide: 'flow', time: rax[i].time },
    });
    i = j + 1;
  }

  // 4. gold swings without a fight behind them
  for (const s of x.swings) {
    const time = s.from * 60;
    cands.push({
      id: `swing-${time}`, time, kind: 'swing', side: sideOf(s.delta > 0), radiantDeaths: s.fight?.radiantDeaths ?? 0, direDeaths: s.fight?.direDeaths ?? 0,
      gold: Math.abs(s.delta), followUp: { roshan: s.roshan ? 1 : 0, towers: s.towers, barracks: s.barracks, ancient: false },
      coreDeaths: [], buybacks: [], dead: [], killers: [], impact: Math.abs(s.delta) / 1000, target: { slide: 'flow', time },
    });
  }

  // strongest first; an event near a picked one is the same moment; ties: earlier, then kind order
  const order = { fight: 0, roshan: 1, push: 2, swing: 3 } as const;
  cands.sort((a, b) => b.impact - a.impact || a.time - b.time || order[a.kind] - order[b.kind]);
  const picked: KeyMoment[] = [];
  for (const c of cands) {
    if (picked.length >= MOMENTS.max || c.impact < MOMENTS.minImpact) break;
    if (picked.some((p) => Math.abs(p.time - c.time) <= MOMENTS.apart)) continue;
    picked.push(c);
  }
  return picked.sort((a, b) => a.time - b.time);
}
