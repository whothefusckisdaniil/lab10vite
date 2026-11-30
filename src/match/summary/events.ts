import type { MatchObjective } from '../model';
import type { KeyMoment, MomentFollowUp, Side, SummaryInput } from './types';

/**
 * The Match Events Engine: every significant, checkable event of a match in
 * one list — the source for both the summary's top three and the full Key
 * Moments feed (same objects: same id, time, wording, score).
 *
 * Candidates come from the existing analyzers only:
 *   teamfights (kills already grouped)    → fight
 *   Roshan kills, barracks / Ancient       → roshan, push
 *   costly deaths outside a teamfight      → death (what the enemy took after it)
 *   gold swings not explained by the above → swing
 *
 * impact (how much it changed the game):
 *   fight  = loser deaths + gold swing / 1000 + 1 per core (pos 1–2) of the
 *            loser killed + 0.5 per buyback + what the winner took within 90 s
 *            (Roshan 3, barracks 2, tower 1, Ancient 10)
 *   roshan = 3 + what the Aegis bought in 3 minutes; push = what fell
 *   death  = what the enemy took (death analyzer score) + 1 for a core + 1.5
 *            with no buyback in time + 0.5 per teammate who fell with them
 *   swing  = gold / 1000, scaled down later in the game (3k at minute 10 is
 *            more than 3k at minute 50): × 20 / max(20, minute)
 * confidence: logged events (fights, buildings) high; inferred ones lower.
 */
export const EVENTS = { minImpact: 2, minConfidence: 0.5, followUp: 90, aegis: 180, deathWindow: 90, pushWindow: 120, minFightDeaths: 3, inFight: 15, swingNear: 120, dealtShare: 0.15, dealtMin: 200 } as const;

const W = { roshan: 3, barracks: 2, tower: 1, ancient: 10, core: 1, buyback: 0.5, noBuyback: 1.5, groupMate: 0.5 } as const;
const CONF = { fight: 0.9, roshan: 1, push: 1, death: 0.75, swing: 0.7 } as const;
const sideOf = (radiant: boolean): Side => (radiant ? 'radiant' : 'dire');
const noFollowUp = (): MomentFollowUp => ({ roshan: 0, towers: 0, barracks: 0, ancient: false });

export function followUp(objectives: MatchObjective[], radiant: boolean, from: number, to: number): MomentFollowUp {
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
export const followValue = (f: MomentFollowUp) => f.roshan * W.roshan + f.barracks * W.barracks + f.towers * W.tower + (f.ancient ? W.ancient : 0);

const blank = { radiantDeaths: 0, direDeaths: 0, gold: null, coreDeaths: [], buybacks: [], dead: [], killers: [], dealt: [], lastHit: [], involved: [] } as const;
const uniq = (...lists: number[][]) => [...new Set(lists.flat())];

/** All significant events, in game order (impact ≥ 2, confidence ≥ 0.5). Deterministic. */
export function getMatchEvents(x: SummaryInput): KeyMoment[] {
  const { m } = x;
  const out: KeyMoment[] = [];
  const isCore = (slot: number) => { const p = x.pos.get(slot); return p === 1 || p === 2; };

  // 1. teamfights
  const fightWindows: [number, number][] = [];
  for (const f of x.fights) {
    const deaths = f.radiantDeaths + f.direDeaths;
    if (deaths < EVENTS.minFightDeaths) continue;
    fightWindows.push([f.start, f.end]);
    const radiant = f.radiantWon;
    const fu = radiant == null ? noFollowUp() : followUp(m.objectives, radiant, f.start, f.end + EVENTS.followUp);
    const loserDead = radiant == null ? [] : f.dead.filter((s) => m.players[s] && m.players[s].radiant !== radiant);
    const cores = loserDead.filter(isCore);
    const gold = radiant == null ? Math.abs(f.goldSwing) : Math.max(0, radiant ? f.goldSwing : -f.goldSwing);
    const killers = f.killers.map((k) => k.slot);
    // real damage, not a stray hit: a share of the fight's top damage
    const top = Math.max(0, ...(f.damage ?? []));
    const dealt = (f.damage ?? []).flatMap((d, slot) => (d > 0 && d >= Math.max(EVENTS.dealtMin, top * EVENTS.dealtShare) ? [slot] : []));
    out.push({
      id: `fight-${f.start}`, time: f.start, kind: 'fight', side: radiant == null ? null : sideOf(radiant),
      radiantDeaths: f.radiantDeaths, direDeaths: f.direDeaths, gold, followUp: fu, coreDeaths: cores, buybacks: f.buybacks,
      dead: f.dead, killers, dealt, lastHit: [], involved: uniq(f.dead, killers, dealt, f.buybacks), followUntil: f.end + EVENTS.followUp,
      impact: (radiant == null ? 0 : loserDead.length) + gold / 1000 + cores.length * W.core + f.buybacks.length * W.buyback + followValue(fu),
      confidence: CONF.fight, target: { slide: 'fights', time: f.start },
    });
  }
  const inAFight = (t: number) => fightWindows.some(([a, b]) => t >= a - EVENTS.inFight && t <= b + EVENTS.inFight);

  // 2. Roshan (its follow-up: what the Aegis bought in the next 3 minutes)
  for (const o of m.objectives.filter((o) => o.kind === 'roshan')) {
    const fu = followUp(m.objectives.filter((y) => y.kind !== 'roshan'), o.radiant, o.time, o.time + EVENTS.aegis);
    const by = o.by != null ? [o.by] : [];
    out.push({
      id: `roshan-${o.time}`, time: o.time, kind: 'roshan', side: sideOf(o.radiant), ...blank, coreDeaths: [], buybacks: [], dead: [], killers: [], dealt: [],
      lastHit: by, involved: by, followUntil: o.time + EVENTS.aegis,
      followUp: { ...fu, roshan: 1 }, impact: W.roshan + followValue(fu), confidence: CONF.roshan, target: { slide: 'objectives', time: o.time },
    });
  }

  // 3. barracks / Ancient pushes: one side's within two minutes
  const rax = m.objectives.filter((o) => o.kind === 'barracks' || o.kind === 'ancient').sort((a, b) => a.time - b.time);
  for (let i = 0; i < rax.length;) {
    let j = i;
    while (j + 1 < rax.length && rax[j + 1].radiant === rax[i].radiant && rax[j + 1].time - rax[i].time <= EVENTS.pushWindow) j++;
    const fu = followUp(rax.slice(i, j + 1), rax[i].radiant, rax[i].time, rax[j].time);
    const by = uniq(rax.slice(i, j + 1).flatMap((o) => (o.by != null ? [o.by] : [])));
    out.push({
      id: `push-${rax[i].time}`, time: rax[i].time, kind: 'push', side: sideOf(rax[i].radiant), ...blank, coreDeaths: [], buybacks: [], dead: [], killers: [], dealt: [],
      lastHit: by, involved: by, followUntil: rax[j].time,
      followUp: fu, impact: followValue(fu), confidence: CONF.push, target: { slide: 'objectives', time: rax[i].time },
    });
    i = j + 1;
  }

  // 4. costly deaths outside teamfights (a fight already counts its deaths)
  for (const d of x.deaths?.costly ?? []) {
    if (inAFight(d.time)) continue;
    const p = m.players[d.slot];
    if (!p) continue;
    const gainer = !p.radiant;
    const fu = { roshan: d.took.roshan, towers: d.took.tower, barracks: d.took.barracks, ancient: d.took.ancient > 0 };
    out.push({
      id: `death-${d.time}-${d.slot}`, time: d.time, kind: 'death', side: sideOf(gainer), ...blank, gold: null,
      radiantDeaths: d.group.filter((s) => m.players[s]?.radiant).length, direDeaths: d.group.filter((s) => m.players[s] && !m.players[s].radiant).length,
      coreDeaths: d.group.filter(isCore), buybacks: [], dead: d.group, killers: [], dealt: [], lastHit: [], involved: d.group, followUp: fu,
      followUntil: d.time + EVENTS.deathWindow,
      impact: d.score + (isCore(d.slot) ? W.core : 0) + (d.noBuyback === true ? W.noBuyback : 0) + Math.max(0, d.group.length - 1) * W.groupMate,
      confidence: CONF.death, death: { slot: d.slot, noBuyback: d.noBuyback }, target: { slide: 'deaths', time: d.time },
    });
  }

  // 5. gold swings that nothing above explains
  const explained = out.map((e) => e.time);
  for (const s of x.swings) {
    const time = s.from * 60;
    if (explained.some((t) => t >= time - EVENTS.swingNear && t <= (s.to * 60) + EVENTS.swingNear / 2)) continue;
    const scale = 20 / Math.max(20, s.from);
    out.push({
      id: `swing-${time}`, time, kind: 'swing', side: sideOf(s.delta > 0), ...blank, coreDeaths: [], buybacks: [], dead: [], killers: [], dealt: [], lastHit: [], involved: [],
      followUntil: s.to * 60,
      radiantDeaths: s.fight?.radiantDeaths ?? 0, direDeaths: s.fight?.direDeaths ?? 0, gold: Math.abs(s.delta),
      followUp: { roshan: s.roshan ? 1 : 0, towers: s.towers, barracks: s.barracks, ancient: false },
      impact: (Math.abs(s.delta) / 1000) * scale, confidence: CONF.swing, target: { slide: 'economy', time },
    });
  }

  const order = { fight: 0, roshan: 1, push: 2, death: 3, swing: 4 } as const;
  return out
    .filter((e) => e.impact >= EVENTS.minImpact && e.confidence >= EVENTS.minConfidence)
    .sort((a, b) => a.time - b.time || order[a.kind] - order[b.kind]);
}

/** How many events the feed shows at most, by match length (a guide, not a quota). */
export const feedLimit = (minutes: number) => (minutes <= 20 ? 5 : minutes <= 35 ? 7 : minutes <= 50 ? 10 : 12);
export const FEED = { minImpact: 3, deaths: 2 } as const;

/**
 * The Key Moments feed (events with impact ≥ 3), in game order. Not just the
 * biggest fights: every Roshan and push is kept, and the two costliest
 * deaths, then the strongest of the rest up to feedLimit.
 */
export function feedOf(events: KeyMoment[], minutes: number): KeyMoment[] {
  const strong = events.filter((e) => e.impact >= FEED.minImpact);
  const byImpact = (a: KeyMoment, b: KeyMoment) => b.impact - a.impact || a.time - b.time;
  const kept = [
    ...strong.filter((e) => e.kind === 'roshan' || e.kind === 'push'),
    ...strong.filter((e) => e.kind === 'death').sort(byImpact).slice(0, FEED.deaths),
  ];
  const ids = new Set(kept.map((e) => e.id));
  const rest = strong.filter((e) => !ids.has(e.id)).sort(byImpact).slice(0, Math.max(0, feedLimit(minutes) - kept.length));
  return [...kept, ...rest].sort((a, b) => a.time - b.time);
}

/** "My moments": every event the player took part in by a confirmed action (see KeyMoment.involved), in game order. */
export const mineOf = (events: KeyMoment[], slot: number): KeyMoment[] => events.filter((e) => e.involved.includes(slot));

/** How an event reads for a side: good, bad, or even (a trade, no side). */
export const sentimentFor = (e: KeyMoment, side: Side): 'positive' | 'negative' | 'neutral' => (e.side == null ? 'neutral' : e.side === side ? 'positive' : 'negative');

/**
 * What of an event's follow-up another card already shows: a Roshan or a
 * barracks push of the same side within its follow-up window, among the
 * cards on screen. The text then leaves it out (it still counts in impact).
 */
export function shownElsewhere(k: KeyMoment, shown: readonly KeyMoment[]): { roshan: boolean; barracks: boolean } {
  const near = (e: KeyMoment) => e.id !== k.id && e.side === k.side && e.time >= k.time && e.time <= k.followUntil;
  return {
    roshan: shown.some((e) => e.kind === 'roshan' && near(e)),
    barracks: shown.some((e) => e.kind === 'push' && near(e)),
  };
}
