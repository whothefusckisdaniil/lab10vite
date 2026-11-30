import type { PersonalReview } from '../review';
import type { KeyMoment } from './types';

/**
 * The personal part of the summary, from the match review's own numbers
 * (no second scoring): a one-word verdict and the key moments that back the
 * strength / the problem. Not win or loss — a lost game can be played well.
 */
export type PerformanceVerdict = 'strong' | 'average' | 'below' | 'mixed';

export const PERFORMANCE = { good: 0.75, bad: 0.25, strongAvg: 0.65, belowAvg: 0.35 } as const;

export function performanceVerdict(r: PersonalReview): PerformanceVerdict {
  const goods = r.readings.filter((x) => x.beats >= PERFORMANCE.good).length;
  const bads = r.readings.filter((x) => x.beats <= PERFORMANCE.bad).length;
  const avg = r.readings.length ? r.readings.reduce((s, x) => s + x.beats, 0) / r.readings.length : 0.5;
  if (goods >= 1 && bads >= 1) return 'mixed';
  if (bads === 0 && (goods >= 2 || avg >= PERFORMANCE.strongAvg)) return 'strong';
  if (goods === 0 && (bads >= 2 || avg <= PERFORMANCE.belowAvg)) return 'below';
  return 'average';
}

export type EvidenceKind = 'diedIn' | 'absentFrom' | 'killedIn';
export interface Evidence { kind: EvidenceKind; momentIds: string[] }

/**
 * Key moments that show a metric in this very match: deaths → the fights the
 * player died in; kills + assists / hero damage → the fights the player had
 * kills in (strength) or no part in at all (problem). Nothing when no moment
 * shows it — then nothing is claimed.
 */
export function evidenceFor(r: PersonalReview, slot: number, moments: KeyMoment[]): { good: Evidence | null; improve: Evidence | null } {
  const fights = moments.filter((m) => m.kind === 'fight');
  const died = fights.filter((m) => m.dead.includes(slot)).map((m) => m.id);
  const killed = fights.filter((m) => m.killers.includes(slot)).map((m) => m.id);
  const absent = fights.filter((m) => !m.dead.includes(slot) && !m.killers.includes(slot)).map((m) => m.id);
  const pick = (id: string | undefined, side: 'good' | 'improve'): Evidence | null => {
    if (id === 'deaths') return side === 'improve' && died.length ? { kind: 'diedIn', momentIds: died } : null;
    if (id === 'ka' || id === 'damage') {
      if (side === 'good' && killed.length) return { kind: 'killedIn', momentIds: killed };
      if (side === 'improve' && absent.length) return { kind: 'absentFrom', momentIds: absent };
    }
    return null;
  };
  return { good: pick(r.good?.id, 'good'), improve: pick(r.improve?.id, 'improve') };
}
