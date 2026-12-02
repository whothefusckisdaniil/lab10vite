import buildingsJson from './buildings.json';

/**
 * Where the buildings stand (map 0..1, x east, y up — the same space as the
 * replay's coordinates in MatchModel). A building never moves within a patch,
 * so its name in the match log is enough to place it.
 *
 * The positions are the buildings' own, read from a parsed replay of that map
 * (STRATZ playback data, scripts/fetch-buildings.mjs → buildings.json, in map
 * cells; exact to a cell, 1/128 of the map): 7.42 from a 7.42 match; 7.33–7.41
 * from a 7.41 match (STRATZ keeps playback data for recent matches only; the
 * towers moved by a cell or two between those patches at most).
 */
type Cells = Record<string, [number, number][]>;
const LAYOUTS = buildingsJson as unknown as Record<string, { match: number; cells: { radiant: Cells; dire: Cells } }>;

/** OpenDota's patch id of 7.33, the first patch of this map. */
export const LAYOUT_SINCE_PATCH = 52;

/** The layout for a patch: the latest one recorded at or before it (unknown patch: the latest). */
function layoutFor(patchId: number | null) {
  const ids = Object.keys(LAYOUTS).map(Number).sort((a, b) => b - a);
  const id = patchId == null ? ids[0] : ids.find((x) => patchId >= x);
  return id == null ? null : LAYOUTS[String(id)];
}

export type BuildingType = 'tower' | 'barracks' | 'ancient';
export interface BuildingSpot { name: string; radiant: boolean; type: BuildingType; x: number; y: number }

export const buildingType = (name: string): BuildingType => (name.startsWith('tower') ? 'tower' : name.includes('rax') ? 'barracks' : 'ancient');

const cell = (c: number) => (c - 64) / 128;

/** Every building of both sides for a patch, in a fixed order (Radiant first); empty before 7.33. */
export function buildingsFor(patchId: number | null): BuildingSpot[] {
  const l = layoutFor(patchId);
  if (!l) return [];
  return ([[true, l.cells.radiant], [false, l.cells.dire]] as const).flatMap(([radiant, side]) =>
    Object.keys(side).sort().flatMap((name) => side[name].map(([x, y]) => ({ name, radiant, type: buildingType(name), x: cell(x), y: cell(y) }))));
}

/** The current map's buildings. */
export const BUILDINGS: BuildingSpot[] = buildingsFor(null);

/** The map's layout applies to this match: patch 7.33 or later (unknown patch: assume the current map). */
export const hasLayout = (patchId: number | null) => patchId == null || patchId >= LAYOUT_SINCE_PATCH;

/**
 * The game's minimap for a match (public/maps/minimap-<patch>.webp, from
 * scripts/fetch-minimaps.mjs, each cut to exactly the 0..1 square of the
 * replay's positions): the latest map at or before its patch (OpenDota patch
 * ids: 52 = 7.33, 57 = 7.38, 59 = 7.40, 61 = 7.42). Before 7.33: none — the
 * schematic. An unknown patch: the current map.
 */
export const MINIMAPS: { since: number; file: string }[] = [
  { since: 61, file: 'minimap-742.webp' },
  { since: 59, file: 'minimap-741.webp' },
  { since: 57, file: 'minimap-738.webp' },
  { since: 52, file: 'minimap-733.webp' },
];
export const minimapFor = (patchId: number | null): string | null =>
  patchId == null ? MINIMAPS[0].file : MINIMAPS.find((x) => patchId >= x.since)?.file ?? null;
