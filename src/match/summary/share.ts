import type { KeyMoment, MomentKind } from './types';

/**
 * Shared moments: a link names one event of the match by its id
 * (`fight-1361`, `death-1832-7`, …). The ids come from the event's time, so
 * a later version of the analysis may move a moment by a few seconds — then
 * the closest moment of the same kind (and the same player, for a death)
 * stands in, and the page says so. Nothing is ever made up.
 */
export const SHARE_NEAR = 45;

const ID = /^(fight|roshan|push|swing)-(-?\d{1,5})$|^death-(-?\d{1,5})-(\d)$/;

export interface MomentRef { kind: MomentKind; time: number; slot: number | null }

/** The kind, time and (for a death) player an id names; null for anything else. */
export function parseMomentId(id: string | null | undefined): MomentRef | null {
  const m = id ? ID.exec(id) : null;
  if (!m) return null;
  return m[1] ? { kind: m[1] as MomentKind, time: Number(m[2]), slot: null } : { kind: 'death', time: Number(m[3]), slot: Number(m[4]) };
}

export type SharedLookup =
  | { status: 'exact' | 'nearest'; moment: KeyMoment }
  | { status: 'missing'; kind: MomentKind | null };

export function findSharedMoment(events: KeyMoment[], id: string): SharedLookup {
  const exact = events.find((e) => e.id === id);
  if (exact) return { status: 'exact', moment: exact };
  const ref = parseMomentId(id);
  if (!ref) return { status: 'missing', kind: null };
  let best: KeyMoment | null = null;
  for (const e of events) {
    if (e.kind !== ref.kind || (ref.slot != null && e.death?.slot !== ref.slot)) continue;
    const d = Math.abs(e.time - ref.time);
    if (d <= SHARE_NEAR && (!best || d < Math.abs(best.time - ref.time))) best = e;
  }
  return best ? { status: 'nearest', moment: best } : { status: 'missing', kind: ref.kind };
}
