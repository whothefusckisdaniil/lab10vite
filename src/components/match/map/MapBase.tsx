import { useState } from 'react';
import { minimapFor } from '../../../match/map/layout';

/**
 * The map under the data: the game's minimap of the match's patch, a little
 * darkened so the markers read; our schematic when there is no image for the
 * patch (before 7.33) or it fails to load.
 */
export function MapBackdrop({ patchId, size = 100 }: { patchId: number | null; size?: number }) {
  const file = minimapFor(patchId);
  const [failed, setFailed] = useState<string | null>(null);
  if (!file || failed === file) return <MapBase size={size} />;
  return (
    <g aria-hidden="true">
      <rect x="0" y="0" width={size} height={size} fill="#0B0E12" />
      {/* each image is cut to exactly the replay's square (scripts/fetch-minimaps.mjs) */}
      <image href={`${import.meta.env.BASE_URL}maps/${file}`} x="0" y="0" width={size} height={size}
        preserveAspectRatio="none" style={{ filter: 'saturate(0.85) brightness(0.8)' }} onError={() => setFailed(file)} />
      <rect x="0" y="0" width={size} height={size} fill="#05070A" fillOpacity="0.22" />
    </g>
  );
}

/**
 * Our own schematic of the Dota 2 map (no game art): the three lanes drawn
 * through the towers' real places (src/match/map/layout.ts), the river, both
 * bases. Coordinates: 0..size, y down on screen (the data's y is up).
 */
type Pt = readonly [number, number];

// lanes from the Radiant base to the Dire base, through each side's towers (map 0..1, y up)
const LANES: Pt[][] = [
  [[0.1, 0.2], [0.107, 0.293], [0.117, 0.443], [0.122, 0.613], [0.13, 0.85], [0.207, 0.853], [0.517, 0.863], [0.727, 0.848], [0.8, 0.87]],
  [[0.17, 0.2], [0.212, 0.258], [0.302, 0.343], [0.407, 0.433], [0.537, 0.538], [0.667, 0.643], [0.757, 0.733], [0.82, 0.8]],
  [[0.2, 0.12], [0.257, 0.138], [0.487, 0.123], [0.777, 0.153], [0.875, 0.16], [0.867, 0.373], [0.877, 0.523], [0.882, 0.693], [0.88, 0.8]],
];
/** The Radiant base (the Dire one is its mirror). */
const BASE: Pt[] = [[0, 0], [0, 0.34], [0.16, 0.33], [0.29, 0.29], [0.33, 0.16], [0.34, 0]];
const RIVER: Pt[] =[[0.02, 0.8], [0.18, 0.7], [0.33, 0.6], [0.47, 0.49], [0.6, 0.4], [0.75, 0.3], [0.98, 0.18]];

export function MapBase({ size = 100 }: { size?: number }) {
  const s = (v: number) => v * size;
  const P = (pts: readonly Pt[]) => pts.map(([x, y], k) => `${k ? 'L' : 'M'}${s(x).toFixed(2)},${s(1 - y).toFixed(2)}`).join('');
  return (
    <g aria-hidden="true">
      <rect x="0" y="0" width={size} height={size} rx={s(0.03)} fill="var(--color-bg-2)" />
      {/* bases */}
      <path d={`${P(BASE)}Z`} fill="var(--color-pos)" fillOpacity="0.07" />
      <path d={`${P(BASE.map(([x, y]) => [1 - x, 1 - y] as const))}Z`} fill="var(--color-neg)" fillOpacity="0.07" />
      <path d={P(RIVER)} stroke="var(--color-ally)" strokeOpacity="0.14" strokeWidth={s(0.06)} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <g stroke="var(--color-line-2)" strokeWidth={s(0.011)} fill="none" strokeLinecap="round" strokeLinejoin="round">
        {LANES.map((l, k) => <path key={k} d={P(l)} />)}
      </g>
    </g>
  );
}
