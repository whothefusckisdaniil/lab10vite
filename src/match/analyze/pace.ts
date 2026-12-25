import type { MatchModel, MatchPlayer } from '../model';
import { normAt, type NormField, type NormFile } from '../norms';

/**
 * Pace by minute: what each player got in every five minutes against the
 * norm for their hero and position (STRATZ) over the same minutes — where
 * someone fell behind or took off, not just where they ended.
 */
export type PaceMetric = 'gold' | 'cs' | 'xp';
export const PACE_METRICS: PaceMetric[] = ['gold', 'cs', 'xp'];

export const PACE = {
  step: 5,
  /** A last stretch shorter than this joins the one before it. */
  minTail: 3,
  /** Within ±10% of the norm is "usual". */
  even: 0.1,
  /** Fewer usual last hits in a stretch than this: no comparison (a support's 2 vs 4 is not −50%). */
  minCs: 5,
} as const;

export interface PaceCell {
  from: number;
  to: number;
  /** Got in these minutes (the first stretch counts from zero, as the norms do). */
  value: number;
  norm: number | null;
  /** value / norm − 1; null without a norm. */
  diff: number | null;
}

export interface PaceRow { slot: number; cells: PaceCell[] }

const SERIES: Record<PaceMetric, (p: MatchPlayer) => number[] | null> = { gold: (p) => p.goldT, cs: (p) => p.lhT, xp: (p) => p.xpT };
const FIELD: Record<PaceMetric, NormField> = { gold: 'nw', cs: 'cs', xp: 'xp' };

/** Five-minute stretches over `minutes` whole minutes: [0,5], [5,10], …; a short tail joins the last one. */
export function paceWindows(minutes: number): [number, number][] {
  const out: [number, number][] = [];
  for (let a = 0; a < minutes; a += PACE.step) out.push([a, Math.min(minutes, a + PACE.step)]);
  const last = out[out.length - 1];
  if (out.length > 1 && last[1] - last[0] < PACE.minTail) { out.pop(); out[out.length - 1][1] = minutes; }
  return out;
}

/** The whole minutes every player has a timeline for (0 without timelines). */
export function paceMinutes(m: MatchModel, metric: PaceMetric): number {
  const lens = m.players.map((p) => SERIES[metric](p)?.length ?? 0);
  return Math.max(0, Math.min(...lens) - 1);
}

/** `normOf(p)`: the player's norm file and position, null when there is none. */
export function pace(m: MatchModel, metric: PaceMetric, normOf: (p: MatchPlayer) => { file: NormFile; pos: number } | null): PaceRow[] {
  const minutes = paceMinutes(m, metric);
  if (minutes < PACE.step) return [];
  const windows = paceWindows(minutes);
  return m.players.map((p) => {
    const s = SERIES[metric](p)!;
    const n = normOf(p);
    const nAt = (t: number) => (n ? normAt(n.file, p.heroId, n.pos, FIELD[metric], t) : null);
    const cells = windows.map(([from, to]): PaceCell => {
      const value = s[to] - (from === 0 ? 0 : s[from]);
      const n1 = nAt(to);
      const n0 = from === 0 ? 0 : nAt(from);
      const norm = n1 != null && n0 != null ? n1 - n0 : null;
      const ok = norm != null && norm > 0 && (metric !== 'cs' || norm >= PACE.minCs);
      return { from, to, value, norm: ok ? norm : null, diff: ok ? value / norm! - 1 : null };
    });
    return { slot: p.slot, cells };
  });
}

/** The best and the worst stretch among `rows` (null when no cell has a norm). */
export function paceExtremes(rows: PaceRow[]): { best: { slot: number; cell: PaceCell } | null; worst: { slot: number; cell: PaceCell } | null } {
  let best: { slot: number; cell: PaceCell } | null = null;
  let worst: { slot: number; cell: PaceCell } | null = null;
  for (const r of rows) for (const cell of r.cells) {
    if (cell.diff == null) continue;
    if (!best || cell.diff > best.cell.diff!) best = { slot: r.slot, cell };
    if (!worst || cell.diff < worst.cell.diff!) worst = { slot: r.slot, cell };
  }
  return { best, worst };
}
