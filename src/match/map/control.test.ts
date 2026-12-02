import { describe, expect, it } from 'vitest';
import type { MapData, MapWard } from '.';
import { wardRadius } from '.';
import { CONTROL_GRID, controlGrid, controlHeat, controlShare, observerCells, radiantHalf } from './control';

const ward = (x: number, y: number, radiant: boolean, time = 0, end = 360, kind: 'obs' | 'sen' = 'obs'): MapWard =>
  ({ kind, id: `${kind}-${x}-${y}-${time}-${radiant}`, time, end, slot: radiant ? 0 : 5, radiant, killedBy: null, at: { x, y } });
const data = (wards: MapWard[]): MapData => ({ from: 0, to: 2000, kills: [], fights: [], wards, buildings: [], roshans: [], placed: true });
const cell = (x: number, y: number) => Math.floor((1 - y) * CONTROL_GRID) * CONTROL_GRID + Math.floor(x * CONTROL_GRID);

describe('map control', () => {
  it('an observer covers the cells inside its sight, about the area of its circle', () => {
    const cells = observerCells(data([ward(0.5, 0.5, true)]));
    const list = [...cells.values()][0];
    const area = Math.PI * wardRadius('obs') ** 2 * CONTROL_GRID ** 2;
    expect(list.length).toBeGreaterThan(area * 0.8);
    expect(list.length).toBeLessThan(area * 1.2);
    expect(list).toContain(cell(0.5, 0.5));
    expect(list).not.toContain(cell(0.9, 0.9));
    // sentries do not count
    expect(observerCells(data([ward(0.5, 0.5, true, 0, 420, 'sen')])).size).toBe(0);
  });

  it('counts the seconds of vision inside the window only', () => {
    const d = data([ward(0.3, 0.3, true, 100, 460)]);
    const c = cell(0.3, 0.3);
    expect(controlGrid(d, 0, 2000).radiant[c]).toBe(360);
    expect(controlGrid(d, 200, 300).radiant[c]).toBe(100);
    expect(controlGrid(d, 400, 700).radiant[c]).toBe(60);
    expect(controlGrid(d, 500, 800).radiant[c]).toBe(0);
    expect(controlGrid(d, 0, 2000).dire[c]).toBe(0);
  });

  it('the side that watched a cell longer leads it; an even cell is nobody\'s', () => {
    const d = data([ward(0.5, 0.5, true, 0, 300), ward(0.5, 0.5, false, 0, 100)]);
    const g = controlGrid(d, 0, 1000);
    const h = controlHeat(g, 100)[cell(0.5, 0.5)];
    expect(h.side).toBe('radiant');
    // a 200 s lead out of 400 s watched: half as strong as an uncontested one
    expect(h.w).toBeCloseTo(0.5, 5);
    const even = controlHeat(controlGrid(data([ward(0.5, 0.5, true), ward(0.5, 0.5, false)]), 0, 1000), 100)[cell(0.5, 0.5)];
    expect(even).toEqual({ side: null, w: 0 });
  });

  it('halves: along the diagonal; a side\'s share of its own and of the enemy\'s half', () => {
    expect(radiantHalf(0.2, 0.2)).toBe(true);
    expect(radiantHalf(0.8, 0.8)).toBe(false);
    const none = controlShare(controlGrid(data([]), 0, 1000));
    expect(none).toEqual({ radiant: { own: 0, enemy: 0 }, dire: { own: 0, enemy: 0 } });
    // Radiant watches its own jungle, Dire watches deep in Radiant's half
    const s = controlShare(controlGrid(data([ward(0.25, 0.25, true), ward(0.3, 0.6, false)]), 0, 1000));
    expect(s.radiant.own).toBeGreaterThan(0);
    expect(s.radiant.enemy).toBe(0);
    expect(s.dire.enemy).toBeGreaterThan(0);
    expect(s.dire.own).toBeGreaterThanOrEqual(0);
    for (const v of [s.radiant.own, s.radiant.enemy, s.dire.own, s.dire.enemy]) expect(v).toBeLessThanOrEqual(1);
  });
});
