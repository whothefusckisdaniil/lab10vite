import { wardRadius, type MapData } from '.';

/**
 * Map control: which side had eyes where. The only positions the data has for
 * the whole match are wards, so control is *vision*: for each cell of a
 * CONTROL_GRID × CONTROL_GRID net, the seconds each side's observers saw it
 * in a time window. Sentries see nothing (true sight only). Heroes' own sight
 * and their presence are not in the data past the laning stage.
 */
export const CONTROL_GRID = 48;
/** By time, control over the last 5 minutes. */
export const CONTROL_WINDOW = 300;

export interface ControlGrid {
  /** Seconds of Radiant / Dire observer vision per cell, row-major, row 0 at the top (y = 1). */
  radiant: Float32Array;
  dire: Float32Array;
  from: number;
  to: number;
}

/** Cells whose centre is inside each observer's sight, once per match. */
export function observerCells(d: MapData, grid = CONTROL_GRID): Map<string, number[]> {
  const r = wardRadius('obs');
  const out = new Map<string, number[]>();
  for (const w of d.wards) {
    if (w.kind !== 'obs') continue;
    const cells: number[] = [];
    const i0 = Math.max(0, Math.floor((w.at.x - r) * grid)), i1 = Math.min(grid - 1, Math.floor((w.at.x + r) * grid));
    const j0 = Math.max(0, Math.floor((1 - w.at.y - r) * grid)), j1 = Math.min(grid - 1, Math.floor((1 - w.at.y + r) * grid));
    for (let j = j0; j <= j1; j++) {
      const y = 1 - (j + 0.5) / grid;
      for (let i = i0; i <= i1; i++) {
        const x = (i + 0.5) / grid;
        if ((x - w.at.x) ** 2 + (y - w.at.y) ** 2 <= r * r) cells.push(j * grid + i);
      }
    }
    out.set(w.id, cells);
  }
  return out;
}

/** Vision seconds per cell for each side in [from, to]. */
export function controlGrid(d: MapData, from: number, to: number, cells = observerCells(d), grid = CONTROL_GRID): ControlGrid {
  const radiant = new Float32Array(grid * grid), dire = new Float32Array(grid * grid);
  for (const w of d.wards) {
    if (w.kind !== 'obs') continue;
    const s = Math.min(w.end, to) - Math.max(w.time, from);
    if (s <= 0) continue;
    const a = w.radiant ? radiant : dire;
    for (const c of cells.get(w.id) ?? []) a[c] += s;
  }
  return { radiant, dire, from, to };
}

/** Radiant's half of the map: below the diagonal from the top-left to the bottom-right corner (the map is symmetric about it). */
export const radiantHalf = (x: number, y: number) => x + y < 1;

export interface HalfShare { own: number; enemy: number }

/**
 * Share of each half's cells where a side saw more than the other (and saw it
 * at all): its own half and the enemy's.
 */
export function controlShare(g: ControlGrid, grid = CONTROL_GRID): { radiant: HalfShare; dire: HalfShare } {
  let rOwn = 0, rEnemy = 0, dOwn = 0, dEnemy = 0, radHalf = 0, direHalf = 0;
  for (let j = 0; j < grid; j++) {
    const y = 1 - (j + 0.5) / grid;
    for (let i = 0; i < grid; i++) {
      const x = (i + 0.5) / grid;
      const c = j * grid + i;
      const inRad = radiantHalf(x, y);
      if (inRad) radHalf++; else direHalf++;
      const r = g.radiant[c], dd = g.dire[c];
      if (r > dd) { if (inRad) rOwn++; else rEnemy++; }
      else if (dd > r) { if (inRad) dEnemy++; else dOwn++; }
    }
  }
  return {
    radiant: { own: rOwn / radHalf, enemy: rEnemy / direHalf },
    dire: { own: dOwn / direHalf, enemy: dEnemy / radHalf },
  };
}

/**
 * The heat to draw: per cell, which side leads and how strongly (0..1). A cell
 * both sides watched is faint by how even it was; `scale` is the seconds that
 * make a lead full strength.
 */
export function controlHeat(g: ControlGrid, scale: number): { side: 'radiant' | 'dire' | null; w: number }[] {
  const out: { side: 'radiant' | 'dire' | null; w: number }[] = [];
  for (let c = 0; c < g.radiant.length; c++) {
    const r = g.radiant[c], dd = g.dire[c];
    if (r === dd) { out.push({ side: null, w: 0 }); continue; }
    const lead = Math.abs(r - dd);
    const even = lead / (r + dd);
    out.push({ side: r > dd ? 'radiant' : 'dire', w: Math.min(1, lead / Math.max(1, scale)) * even });
  }
  return out;
}
