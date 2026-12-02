import type { MatchModel } from '../model';
import type { KeyMoment } from '../summary';
import { lifetime } from '../analyze/wards';
import { buildingsFor, hasLayout, type BuildingType } from './layout';

/**
 * Interactive Match Map: the match's events where and when they happened.
 * Only what the data places goes on the map:
 *  - wards — the replay's coordinates;
 *  - deaths in a teamfight — the replay's coordinates (OpenDota `deaths_pos`);
 *  - a teamfight — the area around its deaths (nothing is guessed: no logged
 *    death positions, no place on the map);
 *  - buildings — their fixed place on the map (layout.ts).
 * Everything else (a death outside a teamfight, Roshan — his pit moves with
 * the time of day) is on the timeline only.
 */
export interface MapPoint { x: number; y: number }

export interface MapKill {
  kind: 'kill';
  id: string;
  time: number;
  /** Who died. */
  slot: number;
  radiant: boolean;
  /** Who killed them in that fight, when logged. */
  killers: number[];
  /** Index in MapData.fights, null outside a teamfight. */
  fight: number | null;
  at: MapPoint | null;
}

export interface MapFight {
  kind: 'fight';
  id: string;
  time: number;
  end: number;
  /** Its last death (or its end): where the timeline stops for it — every death of it on the map. */
  peak: number;
  radiantDeaths: number;
  direDeaths: number;
  /** The side with fewer deaths; null for an even trade. */
  winner: 'radiant' | 'dire' | null;
  dead: number[];
  /** Who took part: died, killed, dealt damage or bought back in it. */
  involved: number[];
  /**
   * Where it was: one circle per group of deaths close together (a fight can
   * run in two lanes at once), biggest group first. Empty when no death was placed.
   */
  areas: FightArea[];
  /** The biggest group's middle (null when no death was placed). */
  at: MapPoint | null;
  r: number;
}

export interface FightArea { at: MapPoint; r: number; deaths: number }

export interface MapWard {
  kind: 'obs' | 'sen';
  id: string;
  time: number;
  /** When it left the map (destroyed, expired, or the end of the match). */
  end: number;
  slot: number;
  radiant: boolean;
  killedBy: number | null;
  at: MapPoint;
}

export interface MapBuilding {
  kind: 'building';
  id: string;
  type: BuildingType;
  name: string;
  /** Its owner. */
  radiant: boolean;
  /** When it fell; null = standing at the end. */
  time: number | null;
  /** Hero who last-hit it, when logged. */
  by: number | null;
  /** Null when this match is on an older map. */
  at: MapPoint | null;
}

export interface MapRoshan {
  kind: 'roshan';
  id: string;
  time: number;
  /** Side that killed him. */
  radiant: boolean;
  by: number | null;
}

export type MapEvent = MapKill | MapFight | MapWard | MapBuilding | MapRoshan;
export type MapLayer = 'kills' | 'fights' | 'obs' | 'sen' | 'vision' | 'control' | 'buildings' | 'roshan';
export const MAP_LAYERS: MapLayer[] = ['kills', 'fights', 'obs', 'sen', 'vision', 'control', 'buildings', 'roshan'];
/** On at first: all but the control heatmap (it covers the map). */
export const DEFAULT_LAYERS: MapLayer[] = MAP_LAYERS.filter((l) => l !== 'control');

/**
 * Ward reach (game units; dotaconstants: ward_observer `vision_range_tooltip`,
 * ward_sentry `true_sight_range`) on the map: 0..1 spans OpenDota's cells
 * 64..192, 128 game units a cell — 16 384 units. A plain circle: trees and
 * high ground that block a ward's sight in the game are not in the data.
 */
export const WARD_RANGE = { obs: 1600, sen: 1050 } as const;
export const MAP_UNITS = 128 * 128;
export const wardRadius = (kind: 'obs' | 'sen') => WARD_RANGE[kind] / MAP_UNITS;

/**
 * Share of the map (0..1) one side's observers see at `t`: points of a
 * `grid`×`grid` net inside any of its standing observers' circles.
 */
export function visionShare(d: MapData, t: number, radiant: boolean, grid = 64): number {
  const r = wardRadius('obs');
  const up = d.wards.filter((w) => w.kind === 'obs' && w.radiant === radiant && w.time <= t && w.end > t);
  if (!up.length) return 0;
  let seen = 0;
  for (let i = 0; i < grid; i++) {
    const x = (i + 0.5) / grid;
    for (let j = 0; j < grid; j++) {
      const y = (j + 0.5) / grid;
      if (up.some((w) => (w.at.x - x) ** 2 + (w.at.y - y) ** 2 <= r * r)) seen++;
    }
  }
  return seen / (grid * grid);
}

export interface MapData {
  /** Timeline range (s): from the first ward before the horn (or 0) to the end. */
  from: number;
  to: number;
  kills: MapKill[];
  fights: MapFight[];
  wards: MapWard[];
  /** All buildings, standing or not (fallen ones with their time). */
  buildings: MapBuilding[];
  roshans: MapRoshan[];
  /** Anything to put on the map at all (a parsed replay). */
  placed: boolean;
}

const MIN_R = 0.035;

/** Deaths further apart than this (map units, ~2 900 game units) are separate places of one fight. */
export const FIGHT_SPLIT = 0.18;

function area(points: MapPoint[]): FightArea {
  const x = points.reduce((s, p) => s + p.x, 0) / points.length;
  const y = points.reduce((s, p) => s + p.y, 0) / points.length;
  const r = Math.max(MIN_R, ...points.map((p) => Math.hypot(p.x - x, p.y - y) + 0.02));
  return { at: { x, y }, r, deaths: points.length };
}

/** Groups of deaths: a death joins a group when it is within FIGHT_SPLIT of any death in it. */
export function fightAreas(points: MapPoint[]): FightArea[] {
  const group = points.map((_, i) => i);
  const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i])));
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      if (Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y) <= FIGHT_SPLIT) group[root(i)] = root(j);
    }
  }
  const by = new Map<number, MapPoint[]>();
  points.forEach((p, i) => by.set(root(i), [...(by.get(root(i)) ?? []), p]));
  return [...by.values()].map(area).sort((a, b) => b.deaths - a.deaths);
}

export function mapData(m: MatchModel): MapData {
  const used = m.players.map(() => new Set<number>());
  const kills: MapKill[] = [];

  const fights: MapFight[] = m.teamfights.map((f, fi) => {
    const window = (t: number) => t >= f.start - 3 && t <= f.end + 3;
    const bySlot = new Map<number, MapPoint[]>();
    for (const d of f.deathsAt) bySlot.set(d.slot, [...(bySlot.get(d.slot) ?? []), { x: d.x, y: d.y }]);
    for (const slot of f.dead) {
      const p = m.players[slot];
      if (!p) continue;
      // the fight says where, the player's death log says when (in order; the fight's end when not logged)
      const times = (p.deathTimes ?? []).map((t, k) => [t, k] as const).filter(([t, k]) => window(t) && !used[slot].has(k));
      const at = bySlot.get(slot) ?? [];
      const n = Math.max(f.players[slot]?.deaths ?? 0, at.length, 1);
      for (let k = 0; k < n; k++) {
        const tk = times[k];
        if (tk) used[slot].add(tk[1]);
        kills.push({
          kind: 'kill', id: `kill-${tk ? tk[0] : f.end}-${slot}-${k}`, time: tk ? tk[0] : f.end, slot, radiant: p.radiant,
          killers: [...new Set(f.kills.filter((x) => x.victim === slot).map((x) => x.killer))], fight: fi, at: at[k] ?? null,
        });
      }
    }
    const areas = fightAreas(f.deathsAt);
    const at = areas[0]?.at ?? null, r = areas[0]?.r ?? 0;
    const own = kills.filter((k) => k.fight === fi).map((k) => k.time);
    return {
      kind: 'fight', id: `fight-${f.start}`, time: f.start, end: f.end, peak: own.length ? Math.max(...own) : f.end, radiantDeaths: f.radiantDeaths, direDeaths: f.direDeaths,
      winner: f.radiantDeaths === f.direDeaths ? null : f.radiantDeaths < f.direDeaths ? 'radiant' : 'dire', dead: f.dead, areas, at, r,
      involved: f.players.flatMap((x, slot) => (x.deaths > 0 || x.kills > 0 || x.damage > 0 || x.buyback ? [slot] : [])),
    };
  });

  // deaths outside the teamfights: when, not where. The killer: the one enemy whose kill log has
  // that very second (two enemies with a kill in the same second: not said)
  m.players.forEach((p) => (p.deathTimes ?? []).forEach((t, k) => {
    if (used[p.slot].has(k)) return;
    const by = m.players.filter((q) => q.radiant !== p.radiant && q.killTimes?.includes(t)).map((q) => q.slot);
    kills.push({ kind: 'kill', id: `kill-${t}-${p.slot}-o`, time: t, slot: p.slot, radiant: p.radiant, killers: by.length === 1 ? by : [], fight: null, at: null });
  }));
  kills.sort((a, b) => a.time - b.time || a.slot - b.slot);

  const wards: MapWard[] = m.wards.map((w, k) => ({
    kind: w.kind, id: `${w.kind}-${w.time}-${w.slot}-${k}`, time: w.time, end: w.time + lifetime(w, m.duration),
    slot: w.slot, radiant: w.radiant, killedBy: w.killedBy, at: { x: w.x, y: w.y },
  }));

  // fallen buildings by name, in order (the two tier-4 towers share a name)
  const fallen = new Map<string, { time: number; by: number | null }[]>();
  for (const o of m.objectives) {
    if (!o.building || (o.kind !== 'tower' && o.kind !== 'barracks' && o.kind !== 'ancient')) continue;
    // o.radiant is the side that destroyed it: the owner is the other one
    const key = `${o.radiant ? 'bad' : 'good'}:${o.building}`;
    fallen.set(key, [...(fallen.get(key) ?? []), { time: o.time, by: o.by ?? null }]);
  }
  const layout = hasLayout(m.patchId);
  const seen = new Map<string, number>();
  // the match's own map; before 7.33 the buildings are listed (for the timeline) but not placed
  const buildings: MapBuilding[] = buildingsFor(layout ? m.patchId : null).map((b) => {
    const key = `${b.radiant ? 'good' : 'bad'}:${b.name}`;
    const i = seen.get(key) ?? 0;
    seen.set(key, i + 1);
    const f = fallen.get(key)?.[i];
    return { kind: 'building', id: `building-${key.replace(':', '-')}-${i}`, type: b.type, name: b.name, radiant: b.radiant, time: f?.time ?? null, by: f?.by ?? null, at: layout ? { x: b.x, y: b.y } : null };
  });

  const roshans: MapRoshan[] = m.objectives.filter((o) => o.kind === 'roshan')
    .map((o) => ({ kind: 'roshan', id: `roshan-${o.time}`, time: o.time, radiant: o.radiant, by: o.by ?? null }));

  const from = Math.min(0, ...wards.map((w) => w.time));
  return {
    from, to: m.duration, kills, fights, wards, buildings, roshans,
    placed: m.parsed && (wards.length > 0 || kills.some((k) => k.at) || buildings.some((b) => b.at && b.time != null)),
  };
}

export type MapMode = 'time' | 'history';
/** How long a death and a finished fight stay on the map in the time mode (s). */
export const RECENT = 45;

export interface MapView {
  kills: MapKill[];
  fights: MapFight[];
  wards: MapWard[];
  buildings: MapBuilding[];
}

/** Only what this player took part in; null = everyone. */
export type MapPlayer = number | null;

/** The player's part in an event: died or killed, was in the fight, placed or destroyed the ward, last-hit the building, took the Aegis. */
export function involves(e: MapEvent, slot: number): boolean {
  switch (e.kind) {
    case 'kill': return e.slot === slot || e.killers.includes(slot);
    case 'fight': return e.involved.includes(slot);
    case 'obs': case 'sen': return e.slot === slot || e.killedBy === slot;
    case 'building': case 'roshan': return e.by === slot;
  }
}

/**
 * What the map shows. By time: wards standing at `t`, deaths and fights of
 * the last RECENT seconds, every building as it stands at `t`. History: all
 * of it at once (buildings as they ended). With a player: only their events —
 * the buildings stay (they are the map's state), only the timeline narrows to
 * the ones they last-hit.
 */
export function mapView(d: MapData, t: number, mode: MapMode, layers: ReadonlySet<MapLayer>, side: 'both' | 'radiant' | 'dire', player: MapPlayer = null): MapView {
  const sideOk = (radiant: boolean) => side === 'both' || radiant === (side === 'radiant');
  const mine = (e: MapEvent) => player == null || involves(e, player);
  const at = mode === 'history' ? d.to : t;
  const recent = (time: number, end = time) => mode === 'history' || (time <= t && end > t - RECENT);
  return {
    // a death belongs to the side that lost the hero; a fight's deaths stay as long as the fight does
    kills: layers.has('kills') ? d.kills.filter((k) => k.at && sideOk(k.radiant) && mine(k) && recent(k.time, k.fight != null ? d.fights[k.fight].end : k.time)) : [],
    fights: layers.has('fights') ? d.fights.filter((f) => f.at && (side === 'both' || f.winner === side) && mine(f) && recent(f.time, f.end)) : [],
    wards: d.wards.filter((w) => layers.has(w.kind) && sideOk(w.radiant) && mine(w) && (mode === 'history' || (w.time <= t && w.end > t))),
    buildings: layers.has('buildings') ? d.buildings.filter((b) => b.at && sideOk(b.radiant)).map((b) => (b.time != null && b.time > at ? { ...b, time: null } : b)) : [],
  };
}

/** Timeline marks: what happened when (wards left out — there are too many to read as marks). */
export type TimelineMark = MapKill | MapFight | MapBuilding | MapRoshan;

export function timelineMarks(d: MapData, layers: ReadonlySet<MapLayer>, side: 'both' | 'radiant' | 'dire', player: MapPlayer = null): TimelineMark[] {
  const ok = (radiant: boolean) => side === 'both' || radiant === (side === 'radiant');
  const mine = (e: MapEvent) => player == null || involves(e, player);
  return [
    ...(layers.has('fights') ? d.fights.filter((f) => side === 'both' || f.winner === side) : []),
    ...(layers.has('kills') ? d.kills.filter((k) => ok(k.radiant)) : []),
    ...(layers.has('buildings') ? d.buildings.filter((b) => b.time != null && ok(b.radiant)) : []),
    // Roshan: the side that took him
    ...(layers.has('roshan') ? d.roshans.filter((r) => ok(r.radiant)) : []),
  ].filter(mine).sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
}

/**
 * Previous / next stop: fights, fallen buildings, Roshan, and deaths outside
 * fights (a fight's own deaths are inside its stop).
 */
export function stops(marks: TimelineMark[]): number[] {
  return [...new Set(marks.filter((x) => x.kind !== 'kill' || x.fight == null).map((x) => (x.kind === 'fight' ? x.peak : x.time ?? 0)))].sort((a, b) => a - b);
}
export const nextStop = (list: number[], t: number) => list.find((x) => x > t + 0.5) ?? null;
export const prevStop = (list: number[], t: number) => [...list].reverse().find((x) => x < t - 0.5) ?? null;

/** The key moment this map event is, if the feed has it (the same id scheme, or the same time and hero). */
export function momentOf(e: MapEvent, moments: KeyMoment[], d: MapData): KeyMoment | null {
  switch (e.kind) {
    case 'fight': return moments.find((k) => k.kind === 'fight' && k.time === e.time) ?? null;
    case 'roshan': return moments.find((k) => k.kind === 'roshan' && Math.abs(k.time - e.time) <= 2) ?? null;
    case 'kill':
      return moments.find((k) => k.kind === 'death' && k.death?.slot === e.slot && Math.abs(k.time - e.time) <= 2)
        ?? (e.fight != null ? moments.find((k) => k.kind === 'fight' && k.time === d.fights[e.fight!]?.time) ?? null : null);
    case 'building':
      // a push card starts at a barracks and follows up for a while
      return e.time == null ? null : moments.find((k) => k.kind === 'push' && e.time! >= k.time && e.time! <= k.followUntil) ?? null;
    default: return null;
  }
}

/**
 * A hero's trail: OpenDota has no timed path for a hero, only moments that
 * pin them down — so the trail is those, nothing in between.
 *  - death: where they died in a teamfight (the replay's position);
 *  - ward: they placed it — within its cast range (500) of it;
 *  - deward: they destroyed an enemy ward — within their attack range of it;
 *  - building: they last-hit it — within their attack range of it.
 * `near` is how far from the point they may have stood (map units, 0 = exact).
 */
export type TrackKind = 'death' | 'ward' | 'deward' | 'building';
export interface TrackPoint { time: number; at: MapPoint; kind: TrackKind; near: number }

/** Cast range of a ward; the longest usual attack range (a hero who last-hits a building or a ward stands within it). */
export const WARD_CAST = 500;
export const ATTACK_REACH = 700;

export function heroTrack(d: MapData, slot: number): TrackPoint[] {
  const cast = WARD_CAST / MAP_UNITS, reach = ATTACK_REACH / MAP_UNITS;
  return [
    ...d.kills.filter((k) => k.slot === slot && k.at).map((k) => ({ time: k.time, at: k.at!, kind: 'death' as const, near: 0 })),
    ...d.wards.filter((w) => w.slot === slot).map((w) => ({ time: w.time, at: w.at, kind: 'ward' as const, near: cast })),
    ...d.wards.filter((w) => w.killedBy === slot).map((w) => ({ time: w.end, at: w.at, kind: 'deward' as const, near: reach })),
    ...d.buildings.filter((b) => b.by === slot && b.at && b.time != null).map((b) => ({ time: b.time!, at: b.at!, kind: 'building' as const, near: reach })),
  ].sort((a, b) => a.time - b.time);
}

/** Points of a trail joined by a line only when close in time: a long gap is not a path. */
export const TRAIL_GAP = 120;

/** By time, the trail of the last TRAIL_RECENT seconds (and the last known point, however old). */
export const TRAIL_RECENT = 300;

/**
 * By time: the recent trail and the last point known at `t`, joined where close in time.
 * Whole match: every point, no lines (a match's worth of lines is a tangle, not a path).
 */
export function trailAt(track: TrackPoint[], t: number, mode: MapMode): { points: TrackPoint[]; last: TrackPoint | null; lines: boolean } {
  if (mode === 'history') return { points: track, last: null, lines: false };
  const known = track.filter((p) => p.time <= t);
  const last = known[known.length - 1] ?? null;
  return { points: known.filter((p) => p.time > t - TRAIL_RECENT || p === last), last, lines: true };
}

/** The laning heatmap: cells with their share of the busiest cell (0..1]. */
export function laningHeat(lanePos: { x: number; y: number; n: number }[] | null | undefined): { x: number; y: number; w: number }[] {
  if (!lanePos?.length) return [];
  const max = Math.max(...lanePos.map((c) => c.n));
  return lanePos.map((c) => ({ x: c.x, y: c.y, w: c.n / max }));
}
