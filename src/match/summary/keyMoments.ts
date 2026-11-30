import { getMatchEvents } from './events';
import type { KeyMoment, SummaryInput } from './types';

/**
 * The summary's key moments: the three strongest of the Match Events Engine's
 * events (impact ≥ 4), none within 90 s of a stronger one (a fight and the
 * Roshan right after it are one moment there), shown in game order. The same
 * objects as in the Key Moments feed.
 */
export const MOMENTS = { max: 3, minImpact: 4, apart: 90 } as const;

export function topMoments(events: KeyMoment[]): KeyMoment[] {
  const order = { fight: 0, roshan: 1, push: 2, death: 3, swing: 4 } as const;
  const picked: KeyMoment[] = [];
  for (const c of [...events].sort((a, b) => b.impact - a.impact || a.time - b.time || order[a.kind] - order[b.kind])) {
    if (picked.length >= MOMENTS.max || c.impact < MOMENTS.minImpact) break;
    if (picked.some((p) => Math.abs(p.time - c.time) <= MOMENTS.apart)) continue;
    picked.push(c);
  }
  return picked.sort((a, b) => a.time - b.time);
}

export function getMatchKeyMoments(x: SummaryInput): KeyMoment[] {
  return topMoments(getMatchEvents(x));
}
