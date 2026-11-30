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

/** At most this many timecodes per note; a missed fight counts only if it mattered (impact ≥ 4). */
export const EVIDENCE = { max: 4, absentImpact: 4 } as const;

/**
 * Events of the whole match (getMatchEvents) that show a metric in this very
 * game: deaths → the fights and costly deaths the player died in; kills +
 * assists / hero damage → the fights the player had kills in (strength) or
 * the significant fights with no confirmed part at all — no
 * kill, death, damage or buyback (problem). The strongest few, in game
 * order. Nothing when no event shows it — then nothing is claimed.
 */
export function evidenceFor(r: PersonalReview, slot: number, events: KeyMoment[]): { good: Evidence | null; improve: Evidence | null } {
  const ids = (list: KeyMoment[]) => [...list].sort((a, b) => b.impact - a.impact || a.time - b.time).slice(0, EVIDENCE.max).sort((a, b) => a.time - b.time).map((m) => m.id);
  const fights = events.filter((m) => m.kind === 'fight');
  const died = ids(events.filter((m) => (m.kind === 'fight' || m.kind === 'death') && m.dead.includes(slot)));
  const killed = ids(fights.filter((m) => m.killers.includes(slot)));
  const absent = ids(fights.filter((m) => m.impact >= EVIDENCE.absentImpact && !m.involved.includes(slot)));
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
