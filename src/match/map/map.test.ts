import { describe, expect, it } from 'vitest';
import parsedRaw from '../fixtures/parsed-ranked.json';
import unparsedRaw from '../fixtures/unparsed-ranked.json';
import heroesRaw from '../../../public/data/heroes.json';
import { normalizeMatch, type RawMatch } from '../normalize';
import { getMatchEvents } from '../summary';
import { swings, verdict } from '../analyze/story';
import { positions } from '../analyze/players';
import { fights } from '../analyze/fights';
import { laning } from '../analyze/lanes';
import { deaths } from '../analyze/deaths';
import type { Hero } from '../../types';
import { BUILDINGS, LAYOUT_SINCE_PATCH, MINIMAPS, buildingsFor, minimapFor } from './layout';
import { ATTACK_REACH, MAP_LAYERS, MAP_UNITS, RECENT, TRAIL_GAP, TRAIL_RECENT, WARD_CAST, heroTrack, laningHeat, trailAt, involves, fightAreas, mapData, visionShare, wardRadius, type MapData, type MapWard, mapView, momentOf, nextStop, prevStop, stops, timelineMarks, type MapLayer } from '.';

const heroes = heroesRaw as unknown as Hero[];
const byId = new Map(heroes.map((h) => [h.id, h]));
const norm = (raw: RawMatch) => normalizeMatch(raw, (id) => byId.get(id)?.key);

/** The fixture with death positions in its first fight (the anonymised fixture has none): OpenDota's cells. */
function withPositions(): RawMatch {
  const raw = structuredClone(parsedRaw) as unknown as RawMatch;
  const f = raw.teamfights![0];
  // slots 2, 3 and 9 died in it once each
  f.players![2].deaths_pos = { 100: { 120: 1 } };
  f.players![3].deaths_pos = { 104: { 116: 1 } };
  f.players![9].deaths_pos = { 108: { 124: 1 } };
  return raw;
}
const all = new Set<MapLayer>(MAP_LAYERS);

describe('match map data', () => {
  const m = norm(withPositions());
  const d = mapData(m);

  it('reads death positions and building names from OpenDota', () => {
    expect(m.teamfights[0].deathsAt).toEqual([
      { slot: 2, x: (100 - 64) / 128, y: (120 - 64) / 128 },
      { slot: 3, x: (104 - 64) / 128, y: (116 - 64) / 128 },
      { slot: 9, x: (108 - 64) / 128, y: (124 - 64) / 128 },
    ]);
    expect(m.teamfights[1].deathsAt).toEqual([]);
    const names = m.objectives.filter((o) => o.building).map((o) => o.building);
    expect(names).toContain('tower1_bot');
    expect(names).toContain('melee_rax_mid');
    expect(names).toContain('fort');
    expect(names.every((n) => !n!.includes('guys'))).toBe(true);
  });

  it('places a death only where the replay says, at the time of the death log', () => {
    const placed = d.kills.filter((k) => k.at);
    expect(placed.map((k) => k.slot).sort()).toEqual([2, 3, 9]);
    const k2 = placed.find((k) => k.slot === 2)!;
    expect(k2.at).toEqual({ x: (100 - 64) / 128, y: (120 - 64) / 128 });
    expect(m.players[2].deathTimes).toContain(k2.time);
    expect(k2.time).toBeGreaterThanOrEqual(590 - 3);
    expect(k2.time).toBeLessThanOrEqual(634 + 3);
    expect(k2.fight).toBe(0);
    // deaths outside fights: on the timeline, never guessed onto the map
    expect(d.kills.filter((k) => k.fight == null).every((k) => k.at == null)).toBe(true);
  });

  it('counts each logged death once', () => {
    expect(new Set(d.kills.map((k) => k.id)).size).toBe(d.kills.length);
    for (const p of m.players) {
      const times = d.kills.filter((k) => k.slot === p.slot).map((k) => k.time);
      for (const t of p.deathTimes ?? []) expect(times).toContain(t);
    }
  });

  it('draws a fight around its deaths, and leaves a fight without positions off the map', () => {
    const f = d.fights[0];
    expect(f.at!.x).toBeCloseTo((36 + 40 + 44) / 3 / 128, 6);
    expect(f.r).toBeGreaterThan(0);
    expect(d.fights[1].at).toBeNull();
    expect(f.id).toBe(`fight-${m.teamfights[0].start}`);
  });

  it('a fight in two lanes at once: a circle for each place, not one over the whole map', () => {
    // two deaths top-left, two bottom-right
    const areas = fightAreas([{ x: 0.12, y: 0.8 }, { x: 0.15, y: 0.83 }, { x: 0.85, y: 0.15 }, { x: 0.82, y: 0.12 }, { x: 0.86, y: 0.17 }]);
    expect(areas).toHaveLength(2);
    expect(areas.map((a) => a.deaths)).toEqual([3, 2]);
    expect(areas.every((a) => a.r < 0.15)).toBe(true);
    expect(areas[0].at.x).toBeGreaterThan(0.8);
    // close deaths: one place; a chain of near deaths stays one place too
    expect(fightAreas([{ x: 0.5, y: 0.5 }, { x: 0.55, y: 0.5 }])).toHaveLength(1);
    expect(fightAreas([{ x: 0.3, y: 0.5 }, { x: 0.45, y: 0.5 }, { x: 0.6, y: 0.5 }])).toHaveLength(1);
    expect(fightAreas([])).toEqual([]);
    // the fixture's first fight: its deaths are close, one circle
    expect(d.fights[0].areas).toHaveLength(1);
    expect(d.fights[0].at).toEqual(d.fights[0].areas[0].at);
  });

  it('has every building, the fallen ones with their time', () => {
    expect(d.buildings).toHaveLength(BUILDINGS.length);
    expect(BUILDINGS).toHaveLength(36);
    const fallen = d.buildings.filter((b) => b.time != null);
    expect(fallen).toHaveLength(m.objectives.filter((o) => o.building).length);
    // the two tier-4 towers share a name: both fall, in two places
    const t4 = fallen.filter((b) => b.name === 'tower4' && b.radiant);
    expect(t4).toHaveLength(2);
    expect(t4[0].at).not.toEqual(t4[1].at);
    // the owner is the other side from who destroyed it
    const o = m.objectives.find((x) => x.building === 'tower1_bot')!;
    expect(fallen.find((b) => b.name === 'tower1_bot' && b.radiant === !o.radiant)?.time).toBe(o.time);
  });

  it('no building places on a map older than 7.33', () => {
    const old = mapData({ ...m, patchId: LAYOUT_SINCE_PATCH - 1 });
    expect(old.buildings.every((b) => b.at == null)).toBe(true);
    expect(mapView(old, 2000, 'history', all, 'both').buildings).toEqual([]);
  });

  it('by time: wards standing, recent deaths, buildings as they stand', () => {
    const t = 900;
    const v = mapView(d, t, 'time', all, 'both');
    expect(v.wards.every((w) => w.time <= t && w.end > t)).toBe(true);
    expect(v.wards.length).toBe(d.wards.filter((w) => w.time <= t && w.end > t).length);
    expect(v.kills.every((k) => k.time <= t && k.time > t - RECENT)).toBe(true);
    const fallenLater = d.buildings.find((b) => b.time != null && b.time > t)!;
    expect(v.buildings.find((b) => b.id === fallenLater.id)?.time).toBeNull();
    const fight = d.fights[0];
    expect(mapView(d, fight.time + 5, 'time', all, 'both').fights.map((f) => f.id)).toContain(fight.id);
    expect(mapView(d, fight.end + RECENT + 1, 'time', all, 'both').fights.map((f) => f.id)).not.toContain(fight.id);
  });

  it('whole match: everything at once; layers and sides filter', () => {
    const h = mapView(d, 0, 'history', all, 'both');
    expect(h.wards).toHaveLength(d.wards.length);
    expect(h.kills).toHaveLength(3);
    expect(mapView(d, 0, 'history', new Set<MapLayer>(['sen']), 'both').wards.every((w) => w.kind === 'sen')).toBe(true);
    expect(mapView(d, 0, 'history', new Set<MapLayer>(['obs']), 'both').kills).toEqual([]);
    const rad = mapView(d, 0, 'history', all, 'radiant');
    expect(rad.wards.every((w) => w.radiant)).toBe(true);
    expect(rad.buildings.every((b) => b.radiant)).toBe(true);
  });

  it('timeline: stops at fights, buildings, Roshan and deaths outside fights; prev / next', () => {
    const marks = timelineMarks(d, all, 'both');
    expect(marks.some((x) => x.kind === 'roshan')).toBe(d.roshans.length > 0);
    expect(marks.every((x, i) => i === 0 || (x.time ?? 0) >= (marks[i - 1].time ?? 0))).toBe(true);
    const list = stops(marks);
    // a fight stops at its last death, so all of its deaths are on the map
    const f = d.fights[0];
    expect(list).toContain(f.peak);
    expect(f.peak).toBe(Math.max(...d.kills.filter((k) => k.fight === 0).map((k) => k.time)));
    expect(mapView(d, f.peak, 'time', all, 'both').kills.map((k) => k.slot).sort()).toEqual([2, 3, 9]);
    expect(nextStop(list, f.peak)).toBe(list[list.indexOf(f.peak) + 1] ?? null);
    expect(prevStop(list, f.peak)).toBe(list[list.indexOf(f.peak) - 1] ?? null);
    expect(nextStop(list, d.to)).toBeNull();
    expect(timelineMarks(d, new Set<MapLayer>(['roshan']), 'both').every((x) => x.kind === 'roshan')).toBe(true);
  });

  it('links map events to the key moments the feed has', () => {
    const moments = getMatchEvents({ m, verdict: verdict(m), swings: swings(m), fights: fights(m), laning: laning(m), deaths: deaths(m), pos: positions(m).bySlot });
    const fightMoment = moments.find((k) => k.kind === 'fight')!;
    const f = d.fights.find((x) => x.time === fightMoment.time)!;
    expect(momentOf(f, moments, d)?.id).toBe(fightMoment.id);
    const rosh = moments.find((k) => k.kind === 'roshan');
    if (rosh) expect(momentOf(d.roshans.find((r) => r.time === rosh.time)!, moments, d)?.id).toBe(rosh.id);
    expect(momentOf(d.wards[0], moments, d)).toBeNull();
  });

  it('a death outside fights names its killer only when one enemy logged a kill that second', () => {
    for (const k of d.kills.filter((x) => x.fight == null)) {
      const by = m.players.filter((q) => q.radiant !== k.radiant && q.killTimes?.includes(k.time)).map((q) => q.slot);
      expect(k.killers).toEqual(by.length === 1 ? by : []);
    }
    expect(d.kills.some((k) => k.fight == null && k.killers.length === 1)).toBe(true);
  });

  it('a player: only their events, on the map and the timeline', () => {
    const slot = 2;
    const h = mapView(d, 0, 'history', all, 'both', slot);
    expect(h.kills.every((k) => k.slot === slot || k.killers.includes(slot))).toBe(true);
    expect(h.kills.map((k) => k.slot)).toContain(slot);
    expect(h.wards.every((w) => w.slot === slot || w.killedBy === slot)).toBe(true);
    expect(h.fights.every((f) => f.involved.includes(slot))).toBe(true);
    // buildings are the map's state: all of them stay
    expect(h.buildings).toHaveLength(mapView(d, 0, 'history', all, 'both').buildings.length);
    const marks = timelineMarks(d, all, 'both', slot);
    expect(marks.length).toBeGreaterThan(0);
    expect(marks.every((e) => involves(e, slot))).toBe(true);
    expect(marks.filter((e) => e.kind === 'kill' && e.slot === slot)).toHaveLength(d.kills.filter((k) => k.slot === slot).length);
    // who was in a fight: died, killed, dealt damage or bought back
    const f = m.teamfights[0];
    expect(d.fights[0].involved).toEqual(f.players.flatMap((x, i) => (x.deaths || x.kills || x.damage || x.buyback ? [i] : [])));
  });

  it('ward ranges: observer sight 1600, sentry true sight 1050 game units', () => {
    expect(MAP_UNITS).toBe(16384);
    expect(wardRadius('obs')).toBeCloseTo(1600 / 16384, 9);
    expect(wardRadius('sen')).toBeCloseTo(1050 / 16384, 9);
  });

  it('vision share: the map under a side\'s standing observers, overlaps counted once', () => {
    const ward = (x: number, y: number, time = 0, end = 360, kind: 'obs' | 'sen' = 'obs', radiant = true): MapWard =>
      ({ kind, id: `${x}-${y}-${time}-${kind}`, time, end, slot: 0, radiant, killedBy: null, at: { x, y } });
    const data = (wards: MapWard[]): MapData => ({ ...d, wards });
    const circle = Math.PI * wardRadius('obs') ** 2;
    expect(visionShare(data([]), 100, true)).toBe(0);
    expect(visionShare(data([ward(0.5, 0.5)]), 100, true, 200)).toBeCloseTo(circle, 2);
    // the same spot twice: still one circle
    expect(visionShare(data([ward(0.5, 0.5), ward(0.5, 0.5)]), 100, true, 200)).toBeCloseTo(circle, 2);
    // gone, not yet placed, a sentry, the other side: nothing
    expect(visionShare(data([ward(0.5, 0.5)]), 400, true)).toBe(0);
    expect(visionShare(data([ward(0.5, 0.5, 200)]), 100, true)).toBe(0);
    expect(visionShare(data([ward(0.5, 0.5, 0, 360, 'sen')]), 100, true)).toBe(0);
    expect(visionShare(data([ward(0.5, 0.5)]), 100, false)).toBe(0);
    // the real fixture: some vision at 10:00, never more than the whole map
    const v = visionShare(d, 600, true);
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThanOrEqual(1);
  });

  it('reads the laning positions (lane_pos) as map cells with seconds', () => {
    const raw = withPositions();
    raw.players![0].lane_pos = { 80: { 90: 30, 91: 10 }, 100: { 70: 5 } };
    const p = norm(raw).players.find((x) => x.slot === 0)!;
    expect(p.lanePos).toEqual([
      { x: 16 / 128, y: 26 / 128, n: 30 }, { x: 16 / 128, y: 27 / 128, n: 10 }, { x: 36 / 128, y: 6 / 128, n: 5 },
    ]);
    expect(laningHeat(p.lanePos).map((c) => c.w)).toEqual([1, 10 / 30, 5 / 30]);
    expect(laningHeat(null)).toEqual([]);
    expect(norm(unparsedRaw as unknown as RawMatch).players.every((x) => x.lanePos == null)).toBe(true);
  });

  it('a hero\'s trail: only the moments that pin them down, each with how near', () => {
    for (const slot of [2, 3, 9]) {
      const tr = heroTrack(d, slot);
      expect(tr.every((p, i) => i === 0 || p.time >= tr[i - 1].time)).toBe(true);
      // their death in the first fight: exact
      const death = tr.find((p) => p.kind === 'death')!;
      expect(death.near).toBe(0);
      expect(death.at).toEqual(d.kills.find((k) => k.slot === slot && k.at)!.at);
    }
    const all = m.players.flatMap((p) => heroTrack(d, p.slot));
    // every ward placed is on its owner's trail, within the cast range
    expect(all.filter((p) => p.kind === 'ward')).toHaveLength(d.wards.length);
    expect(all.filter((p) => p.kind === 'ward').every((p) => p.near === WARD_CAST / MAP_UNITS)).toBe(true);
    expect(all.filter((p) => p.kind === 'deward')).toHaveLength(d.wards.filter((w) => w.killedBy != null).length);
    expect(all.filter((p) => p.kind === 'building')).toHaveLength(d.buildings.filter((b) => b.by != null).length);
    expect(all.filter((p) => p.kind !== 'death').every((p) => p.near > 0 && p.near <= ATTACK_REACH / MAP_UNITS)).toBe(true);
    // deaths outside fights have no place: not on any trail
    expect(all.filter((p) => p.kind === 'death')).toHaveLength(d.kills.filter((k) => k.at).length);
  });

  it('the trail by time: points so far and the last one; the whole match: all, no "last"', () => {
    const slot = m.players.map((p) => p.slot).sort((a, b) => heroTrack(d, b).length - heroTrack(d, a).length)[0];
    const tr = heroTrack(d, slot);
    expect(tr.length).toBeGreaterThan(2);
    const t = tr[2].time;
    const x = trailAt(tr, t, 'time');
    expect(x.points.every((p) => p.time <= t && (p.time > t - TRAIL_RECENT || p === x.last))).toBe(true);
    expect(x.last).toBe(tr.filter((p) => p.time <= t).pop());
    expect(x.lines).toBe(true);
    // long after the last point: only that point is left, still the last known place
    const late = trailAt(tr, tr[tr.length - 1].time + TRAIL_RECENT + 60, 'time');
    expect(late.points).toEqual([tr[tr.length - 1]]);
    expect(late.last).toBe(tr[tr.length - 1]);
    expect(trailAt(tr, tr[0].time - 1, 'time')).toEqual({ points: [], last: null, lines: true });
    expect(trailAt(tr, 0, 'history')).toEqual({ points: tr, last: null, lines: false });
    expect(TRAIL_GAP).toBe(120);
  });

  it('buildings stand where the replay of their patch put them', () => {
    // 7.42 moved the mid tier-1 and tier-2 towers away from the Radiant base; 7.41's layout before it
    const at = (patch: number, name: string, radiant: boolean) => buildingsFor(patch).find((b) => b.name === name && b.radiant === radiant)!;
    expect(at(61, 'tower1_mid', true)).toMatchObject({ x: (118 - 64) / 128, y: (118 - 64) / 128 });
    expect(at(60, 'tower1_mid', true)).toMatchObject({ x: (114 - 64) / 128, y: (116 - 64) / 128 });
    expect(at(52, 'tower1_mid', true)).toEqual(at(60, 'tower1_mid', true));
    expect(at(61, 'tower1_top', true)).toEqual(at(60, 'tower1_top', true));
    for (const p of [52, 61]) {
      const list = buildingsFor(p);
      expect(list).toHaveLength(36);
      expect(list.filter((b) => b.radiant)).toHaveLength(18);
      // each Ancient sits inside its own base corner
      const fort = (r: boolean) => list.find((b) => b.name === 'fort' && b.radiant === r)!;
      expect(fort(true).x + fort(true).y).toBeLessThan(0.4);
      expect(fort(false).x + fort(false).y).toBeGreaterThan(1.6);
    }
    expect(buildingsFor(51)).toEqual([]);
    expect(BUILDINGS).toEqual(buildingsFor(61));
  });

  it('the game minimap of the match\'s patch, the schematic before 7.33', async () => {
    expect(minimapFor(61)).toBe('minimap-742.webp');
    expect(minimapFor(60)).toBe('minimap-741.webp');
    expect(minimapFor(59)).toBe('minimap-741.webp');
    expect(minimapFor(58)).toBe('minimap-738.webp');
    expect(minimapFor(57)).toBe('minimap-738.webp');
    expect(minimapFor(56)).toBe('minimap-733.webp');
    expect(minimapFor(52)).toBe('minimap-733.webp');
    expect(minimapFor(51)).toBeNull();
    expect(minimapFor(null)).toBe('minimap-742.webp');
    // each one is in public/maps (scripts/fetch-minimaps.mjs)
    const fs = (await import('node:fs' as string)) as { existsSync: (p: string) => boolean };
    for (const x of MINIMAPS) expect(fs.existsSync(`public/maps/${x.file}`)).toBe(true);
  });

  it('an unparsed match puts nothing on the map', () => {
    const u = mapData(norm(unparsedRaw as unknown as RawMatch));
    expect(u.placed).toBe(false);
    expect(u.wards).toEqual([]);
    expect(u.kills.every((k) => k.at == null)).toBe(true);
  });
});
