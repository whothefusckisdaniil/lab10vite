/**
 * Where the buildings stand (map 0..1, x east, y up — the same space as the
 * replay's coordinates in MatchModel). A building never moves, so its name in
 * the match log is enough to place it.
 *
 * Positions for the map since patch 7.33 (April 2023), taken from OpenDota's
 * building map (github.com/odota/web, src/components/Match/BuildingMap/
 * buildingData733.ts, MIT licence), converted from the icons' top-left corner
 * to their centre. Accurate to about 1–2 % of the map — enough to tell which
 * tower, not a measurement.
 */
type P = readonly [number, number];
type Layout = Record<string, readonly P[]>;

const RADIANT: Layout = {
  tower1_top: [[0.122, 0.613]], tower2_top: [[0.117, 0.443]], tower3_top: [[0.107, 0.293]],
  tower1_mid: [[0.407, 0.433]], tower2_mid: [[0.302, 0.343]], tower3_mid: [[0.212, 0.258]],
  tower1_bot: [[0.777, 0.153]], tower2_bot: [[0.487, 0.123]], tower3_bot: [[0.257, 0.138]],
  tower4: [[0.107, 0.183], [0.147, 0.153]],
  melee_rax_top: [[0.125, 0.275]], range_rax_top: [[0.085, 0.275]],
  melee_rax_mid: [[0.2, 0.235]], range_rax_mid: [[0.17, 0.26]],
  melee_rax_bot: [[0.22, 0.135]], range_rax_bot: [[0.22, 0.175]],
  fort: [[0.092, 0.128]],
};

const DIRE: Layout = {
  tower1_top: [[0.207, 0.853]], tower2_top: [[0.517, 0.863]], tower3_top: [[0.727, 0.848]],
  tower1_mid: [[0.537, 0.538]], tower2_mid: [[0.667, 0.643]], tower3_mid: [[0.757, 0.733]],
  tower1_bot: [[0.867, 0.373]], tower2_bot: [[0.877, 0.523]], tower3_bot: [[0.882, 0.693]],
  tower4: [[0.837, 0.843], [0.867, 0.813]],
  melee_rax_top: [[0.76, 0.84]], range_rax_top: [[0.76, 0.88]],
  melee_rax_mid: [[0.795, 0.76]], range_rax_mid: [[0.765, 0.785]],
  melee_rax_bot: [[0.9, 0.74]], range_rax_bot: [[0.86, 0.74]],
  fort: [[0.882, 0.868]],
};

/** OpenDota's patch id of 7.33, the first patch of this map. */
export const LAYOUT_SINCE_PATCH = 52;

export type BuildingType = 'tower' | 'barracks' | 'ancient';
export interface BuildingSpot { name: string; radiant: boolean; type: BuildingType; x: number; y: number }

export const buildingType = (name: string): BuildingType => (name.startsWith('tower') ? 'tower' : name.includes('rax') ? 'barracks' : 'ancient');

/** Every building of both sides, in a fixed order (Radiant first). */
export const BUILDINGS: BuildingSpot[] = ([[true, RADIANT], [false, DIRE]] as const).flatMap(([radiant, l]) =>
  Object.entries(l).flatMap(([name, ps]) => ps.map(([x, y]) => ({ name, radiant, type: buildingType(name), x, y }))));

/** The map's layout applies to this match: patch 7.33 or later (unknown patch: assume the current map). */
export const hasLayout = (patchId: number | null) => patchId == null || patchId >= LAYOUT_SINCE_PATCH;

/**
 * The game's minimap for a match (public/maps/minimap-<patch>.webp, from
 * scripts/fetch-minimaps.mjs): the latest layout at or before its patch
 * (OpenDota patch ids: 52 = 7.33, 57 = 7.38, 59 = 7.40). Before 7.33: none —
 * the schematic. An unknown patch: the current map.
 */
export const MINIMAPS: { since: number; file: string }[] = [
  { since: 59, file: 'minimap-740.webp' },
  { since: 57, file: 'minimap-738.webp' },
  { since: 52, file: 'minimap-733.webp' },
];
export const minimapFor = (patchId: number | null): string | null =>
  patchId == null ? MINIMAPS[0].file : MINIMAPS.find((x) => patchId >= x.since)?.file ?? null;

/**
 * Where the minimap image sits in map units (0..1, y down on screen): OpenDota
 * draws it over cells 64..191 (127 a side, y flipped at 191), our 0..1 spans
 * cells 64..192 — so it is 127/128 of the map wide, 1/128 down from the top.
 */
export const MINIMAP_BOX = { x: 0, y: 1 / 128, size: 127 / 128 } as const;
