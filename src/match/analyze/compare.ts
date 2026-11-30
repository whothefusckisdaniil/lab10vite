import type { MatchModel, MatchPlayer } from '../model';
import type { KeyMoment } from '../summary/types';
import { keyPurchases } from './builds';

/**
 * Player vs Player: two players of one match, side by side over the game.
 *
 * Only real data, never the final number spread over time. A value is one of
 *  - a per-minute record from the parsed replay (gold earned, XP, last hits,
 *    denies — OpenDota gold_t / xp_t / lh_t / dn_t, exact at each minute);
 *  - a count of logged events up to the moment (kills, deaths, buybacks,
 *    purchases);
 *  - a rate from those (GPM(t) = gold earned by t / t, XPM, LH per minute);
 *  - a final total, at the end only (net worth, damage, assists, healing…).
 * Anything else is null — "not available at this moment" — and never 0.
 * Each value carries the second it is taken at.
 */

export type Checkpoint = 10 | 20 | 30 | 'end';
export const CHECKPOINTS: Checkpoint[] = [10, 20, 30, 'end'];

export type MetricGroup = 'economy' | 'combat' | 'farming' | 'survival';
export type MetricId =
  | 'netWorth' | 'gold' | 'gpm' | 'xp' | 'xpm' | 'level'
  | 'kills' | 'deaths' | 'assists' | 'kp' | 'heroDamage' | 'towerDamage' | 'healing'
  | 'lastHits' | 'denies' | 'lhpm'
  | 'buybacks' | 'deadTime' | 'lifeTime';

export interface MetricDef {
  id: MetricId;
  group: MetricGroup;
  /** How it is formatted: an amount, a per-minute rate, a share, seconds. */
  unit: 'n' | 'gold' | 'rate' | 'pct' | 'sec';
  /** Only the final total exists (no per-minute record). */
  endOnly?: boolean;
}

export const METRICS: MetricDef[] = [
  { id: 'gold', group: 'economy', unit: 'gold' },
  { id: 'gpm', group: 'economy', unit: 'rate' },
  { id: 'netWorth', group: 'economy', unit: 'gold', endOnly: true },
  { id: 'xp', group: 'economy', unit: 'n' },
  { id: 'xpm', group: 'economy', unit: 'rate' },
  { id: 'level', group: 'economy', unit: 'n', endOnly: true },
  { id: 'kills', group: 'combat', unit: 'n' },
  { id: 'deaths', group: 'combat', unit: 'n' },
  { id: 'assists', group: 'combat', unit: 'n', endOnly: true },
  { id: 'kp', group: 'combat', unit: 'pct', endOnly: true },
  { id: 'heroDamage', group: 'combat', unit: 'n', endOnly: true },
  { id: 'towerDamage', group: 'combat', unit: 'n', endOnly: true },
  { id: 'healing', group: 'combat', unit: 'n', endOnly: true },
  { id: 'lastHits', group: 'farming', unit: 'n' },
  { id: 'denies', group: 'farming', unit: 'n' },
  { id: 'lhpm', group: 'farming', unit: 'rate' },
  { id: 'buybacks', group: 'survival', unit: 'n' },
  { id: 'lifeTime', group: 'survival', unit: 'sec', endOnly: true },
  { id: 'deadTime', group: 'survival', unit: 'sec', endOnly: true },
];
export const GROUPS: MetricGroup[] = ['economy', 'combat', 'farming', 'survival'];

/** A value and the second it describes; null value = not available then. */
export interface Reading { value: number | null; at: number }

/** The moment a checkpoint stands for, in seconds; null when the game was shorter. */
export function checkpointTime(m: MatchModel, cp: Checkpoint): number | null {
  if (cp === 'end') return m.duration;
  return cp * 60 <= m.duration ? cp * 60 : null;
}

/** Per-minute records exist for both (a parsed replay). */
export const hasTimeline = (p: MatchPlayer) => !!(p.goldT && p.xpT && p.lhT);

/** Which checkpoints can be shown: the end always; a minute when the game lasted that long and the replay has it. */
export function checkpointsFor(m: MatchModel, a: MatchPlayer, b: MatchPlayer): { cp: Checkpoint; available: boolean; reason: 'short' | 'noTimeline' | null }[] {
  return CHECKPOINTS.map((cp) => {
    if (cp === 'end') return { cp, available: true, reason: null };
    if (checkpointTime(m, cp) == null) return { cp, available: false, reason: 'short' };
    const minuteIn = (s: number[] | null) => !!s && s.length > cp;
    if (!(hasTimeline(a) && hasTimeline(b) && minuteIn(a.goldT) && minuteIn(b.goldT))) return { cp, available: false, reason: 'noTimeline' };
    return { cp, available: true, reason: null };
  });
}

/** Longer than any respawn (level 30 plus extensions): a death this long before the end was followed by a life. */
export const RESPAWN_MAX = 150;

/**
 * How many stretches alive the player had: deaths + 1 when they were alive at the end — no deaths,
 * a buyback after the last death, or the last death long enough before the end to have respawned.
 * A death close to the end may have left them dead when it ended (deaths, not deaths + 1): unknown,
 * so null — an exact-looking average is not shown on a guess.
 */
export function livesOf(m: MatchModel, p: MatchPlayer): number | null {
  if (p.deaths === 0) return 1;
  const times = p.deathTimes;
  if (!times || times.length === 0) return null;
  const last = Math.max(...times);
  if (m.duration - last >= RESPAWN_MAX) return p.deaths + 1;
  if (p.buybackTimes?.some((b) => b >= last)) return p.deaths + 1;
  return null;
}

/** The checkpoint to show for this pair: the asked one when available, else the end. */
export function shownCheckpoint(m: MatchModel, a: MatchPlayer | null, b: MatchPlayer | null, at: Checkpoint): Checkpoint {
  if (!a || !b || at === 'end') return at;
  return checkpointsFor(m, a, b).find((c) => c.cp === at)?.available ? at : 'end';
}

const upTo = (times: number[] | null | undefined, t: number) => (times ? times.filter((x) => x <= t).length : null);

/** The last per-minute record (the end of the series) and its second. */
const lastOf = (s: number[] | null): Reading => (s && s.length ? { value: s[s.length - 1], at: (s.length - 1) * 60 } : { value: null, at: 0 });

/** One metric of one player at a checkpoint. */
export function readMetric(m: MatchModel, p: MatchPlayer, id: MetricId, cp: Checkpoint): Reading {
  const def = METRICS.find((x) => x.id === id)!;
  const end = cp === 'end';
  const t = checkpointTime(m, cp);
  if (t == null) return { value: null, at: 0 };
  const min = t / 60;
  const at = (s: number[] | null): number | null => (s && s.length > Math.round(min) ? s[Math.round(min)] : null);
  if (!end && def.endOnly) return { value: null, at: t };
  // a minute needs the replay: without it even an empty log (no buybacks) means "unknown", not 0
  if (!end && !hasTimeline(p)) return { value: null, at: t };
  const teamKills = p.radiant ? m.radiantScore : m.direScore;

  switch (id) {
    // economy
    case 'gold': return end ? lastOf(p.goldT) : { value: at(p.goldT), at: t };
    case 'gpm': return end ? { value: p.gpm, at: t } : { value: at(p.goldT) != null ? at(p.goldT)! / min : null, at: t };
    case 'netWorth': return { value: p.netWorth || null, at: t };
    case 'xp': return end ? lastOf(p.xpT) : { value: at(p.xpT), at: t };
    case 'xpm': return end ? { value: p.xpm, at: t } : { value: at(p.xpT) != null ? at(p.xpT)! / min : null, at: t };
    case 'level': return { value: p.level || null, at: t };
    // combat
    case 'kills': return { value: end ? p.kills : upTo(p.killTimes, t), at: t };
    case 'deaths': return { value: end ? p.deaths : upTo(p.deathTimes, t), at: t };
    case 'assists': return { value: p.assists, at: t };
    case 'kp': return { value: teamKills > 0 ? (100 * (p.kills + p.assists)) / teamKills : null, at: t };
    case 'heroDamage': return { value: p.heroDamage, at: t };
    case 'towerDamage': return { value: p.towerDamage, at: t };
    case 'healing': return { value: p.heroHealing, at: t };
    // farming
    case 'lastHits': return { value: end ? p.lastHits : at(p.lhT), at: t };
    case 'denies': return { value: end ? p.denies : at(p.dnT), at: t };
    case 'lhpm': return { value: end ? p.lastHits / min : at(p.lhT) != null ? at(p.lhT)! / min : null, at: t };
    // survival
    // no buyback log = unknown (null), an empty one = none (0)
    case 'buybacks': return { value: p.buybackTimes == null ? null : end ? p.buybackTimes.length : upTo(p.buybackTimes, t), at: t };
    case 'lifeTime': {
      // time actually alive per life: (game time - time dead) / lives. Time dead is a match total
      // only, so this exists at the end only; and only when the number of lives is known (livesOf).
      const lives = livesOf(m, p);
      if (p.deadSeconds == null || lives == null) return { value: null, at: t };
      return { value: Math.max(0, m.duration - p.deadSeconds) / lives, at: t };
    }
    case 'deadTime': return { value: p.deadSeconds, at: t };
  }
}

/* ---------- the lead over the game ---------- */

export type LeadMetric = 'gold' | 'xp' | 'lastHits';
/** Below this the two are level: no leader, and no lead change. */
export const LEAD_MARGIN: Record<LeadMetric, number> = { gold: 300, xp: 300, lastHits: 5 };

const seriesOf = (p: MatchPlayer, k: LeadMetric) => (k === 'gold' ? p.goldT : k === 'xp' ? p.xpT : p.lhT);

export interface LeadStretch { leader: 'a' | 'b' | null; from: number; to: number }
export interface Advantage {
  /** a − b by minute (index = minute). */
  diff: number[];
  stretches: LeadStretch[];
  /** Minutes the lead passed from one to the other. */
  changes: number[];
}

/**
 * Who was ahead, minute by minute. A lead counts once it is at least the
 * margin; inside the margin the previous leader keeps it (no flapping), and
 * a change is the lead passing from one player to the other.
 */
export function advantage(a: MatchPlayer, b: MatchPlayer, k: LeadMetric): Advantage | null {
  const sa = seriesOf(a, k), sb = seriesOf(b, k);
  if (!sa || !sb) return null;
  const n = Math.min(sa.length, sb.length);
  if (n < 2) return null;
  const diff = Array.from({ length: n }, (_, i) => sa[i] - sb[i]);
  const stretches: LeadStretch[] = [];
  const changes: number[] = [];
  let leader: 'a' | 'b' | null = null;
  for (let i = 0; i < n; i++) {
    const next: 'a' | 'b' | null = diff[i] >= LEAD_MARGIN[k] ? 'a' : diff[i] <= -LEAD_MARGIN[k] ? 'b' : leader;
    if (next !== leader && leader != null && next != null) changes.push(i);
    if (!stretches.length || next !== leader) stretches.push({ leader: next, from: i, to: i });
    else stretches[stretches.length - 1].to = i;
    leader = next;
  }
  return { diff, stretches, changes };
}

/** Key moments around a lead change that either player took part in — they coincided, no cause is claimed. */
export function momentsNear(events: KeyMoment[], minute: number, slots: number[], before = 3): KeyMoment[] {
  return events.filter((e) => e.time >= (minute - before) * 60 && e.time <= minute * 60 && e.involved.some((s) => slots.includes(s))).slice(0, 3);
}

/* ---------- items ---------- */

export interface ItemTiming { key: string; a: number | null; b: number | null }

/** Both players' key items, in the order first bought; null without purchase logs. */
export function itemTimings(a: MatchPlayer, b: MatchPlayer, components?: Map<string, string[]>): ItemTiming[] | null {
  const la = keyPurchases(a, components), lb = keyPurchases(b, components);
  if (!la || !lb) return null;
  const keys = [...new Set([...la, ...lb].sort((x, y) => x.time - y.time).map((x) => x.key))];
  const at = (l: { key: string; time: number }[], k: string) => l.find((x) => x.key === k)?.time ?? null;
  return keys.map((key) => ({ key, a: at(la, key), b: at(lb, key) }));
}

/* ---------- findings ---------- */

export type InsightKind = 'earlyGold' | 'leadChange' | 'item' | 'earlyFarm' | 'kp';
export interface Insight {
  kind: InsightKind;
  /** The player it is about: 'a' or 'b'. */
  who: 'a' | 'b';
  /** Numbers for the wording. */
  n?: number;
  minute?: number;
  item?: string;
  times?: [number, number];
  pcts?: [number, number];
  /** Key moments that coincided (lead changes). */
  momentIds?: string[];
}

export const INSIGHT = { earlyGold: 500, earlyLh: 10, item: 60, kp: 15, max: 4, itemFrom: 8 * 60 } as const;
/** Bought by nearly everyone early: a timing difference on them says little. */
const COMMON_ITEM = /boots|treads|bottle|wand|stick|bracer|wraith|null_talisman|soul_ring|vanguard|urn_of_shadows/;

/**
 * Up to four differences the data shows plainly: who started better (gold,
 * last hits at 10:00), when the lead changed hands (and the key moments that
 * coincided), who got a shared item sooner, who took part in more of the
 * team's kills. No overall "better player" — a carry and a support play
 * different games.
 */
export function insights(m: MatchModel, a: MatchPlayer, b: MatchPlayer, events: KeyMoment[], components?: Map<string, string[]>): Insight[] {
  const out: Insight[] = [];
  const side = (v: number): 'a' | 'b' => (v > 0 ? 'a' : 'b');
  const ten = checkpointsFor(m, a, b).find((x) => x.cp === 10)?.available;
  if (ten) {
    const g = (readMetric(m, a, 'gold', 10).value ?? 0) - (readMetric(m, b, 'gold', 10).value ?? 0);
    if (Math.abs(g) >= INSIGHT.earlyGold) out.push({ kind: 'earlyGold', who: side(g), n: Math.abs(g) });
  }
  const adv = advantage(a, b, 'gold');
  if (adv && adv.changes.length) {
    const minute = adv.changes[0];
    const who = adv.stretches.find((s) => s.from === minute)?.leader ?? side(adv.diff[minute]);
    out.push({ kind: 'leadChange', who, minute, n: adv.changes.length, momentIds: momentsNear(events, minute, [a.slot, b.slot]).map((e) => e.id) });
  }
  const items = itemTimings(a, b, components);
  const shared = items?.find((x) => x.a != null && x.b != null && !COMMON_ITEM.test(x.key)
    && Math.min(x.a, x.b) >= INSIGHT.itemFrom && Math.abs(x.a - x.b) >= INSIGHT.item);
  if (shared) out.push({ kind: 'item', who: shared.a! < shared.b! ? 'a' : 'b', item: shared.key, times: shared.a! < shared.b! ? [shared.a!, shared.b!] : [shared.b!, shared.a!] });
  if (ten) {
    const lh = (readMetric(m, a, 'lastHits', 10).value ?? 0) - (readMetric(m, b, 'lastHits', 10).value ?? 0);
    if (Math.abs(lh) >= INSIGHT.earlyLh) out.push({ kind: 'earlyFarm', who: side(lh), n: Math.abs(lh) });
  }
  const ka = readMetric(m, a, 'kp', 'end').value, kb = readMetric(m, b, 'kp', 'end').value;
  if (ka != null && kb != null && Math.abs(ka - kb) >= INSIGHT.kp) {
    const who = side(ka - kb);
    out.push({ kind: 'kp', who, pcts: who === 'a' ? [Math.round(ka), Math.round(kb)] : [Math.round(kb), Math.round(ka)] });
  }
  return out.slice(0, INSIGHT.max);
}

/* ---------- who to compare ---------- */

export type Pos = 1 | 2 | 3 | 4 | 5;

/**
 * The first pair to show: you (if chosen) against the enemy at your position
 * — only when positions come from the lanes, not guessed. Otherwise none:
 * the viewer picks.
 */
export function defaultPair(m: MatchModel, me: number | null, pos: Map<number, Pos>, guessed: boolean): [number | null, number | null] {
  if (me == null) return [null, null];
  return [me, guessed ? null : opponentOf(m, me, pos)];
}

/** The enemy at the same position, when positions are known. */
export function opponentOf(m: MatchModel, slot: number, pos: Map<number, Pos>): number | null {
  const p = pos.get(slot);
  const me = m.players[slot];
  if (!p || !me) return null;
  return m.players.find((x) => x.radiant !== me.radiant && pos.get(x.slot) === p)?.slot ?? null;
}

/** Both teams' players at a position: [Radiant, Dire]. */
export function atPosition(m: MatchModel, p: Pos, pos: Map<number, Pos>): [number, number] | null {
  const r = m.players.find((x) => x.radiant && pos.get(x.slot) === p);
  const d = m.players.find((x) => !x.radiant && pos.get(x.slot) === p);
  return r && d ? [r.slot, d.slot] : null;
}
