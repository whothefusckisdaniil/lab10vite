import type { GoalState, ImprovementGoal } from './model';

/** Finished goals kept (the server keeps as many). */
export const MAX_PAST = 30;

/**
 * Two devices' goals as one (sync through the account). Goals are never
 * deleted, only finished, so nothing is lost by taking both:
 *  - the same goal on both: the finished copy wins (it was completed or
 *    replaced on one of them), else the one that ended later;
 *  - the newest active goal stays active; any other still active (started
 *    on another device meanwhile) counts as replaced by it, its result unknown;
 *  - finished goals newest first, at most MAX_PAST.
 */
export function mergeGoals(a: GoalState, b: GoalState): GoalState {
  const byId = new Map<string, ImprovementGoal>();
  const better = (x: ImprovementGoal, y: ImprovementGoal) => {
    const fx = x.status !== 'active', fy = y.status !== 'active';
    if (fx !== fy) return fx ? x : y;
    return (y.endedAt ?? 0) > (x.endedAt ?? 0) ? y : x;
  };
  for (const g of [a.active, ...a.past, b.active, ...b.past]) {
    if (!g) continue;
    const had = byId.get(g.id);
    byId.set(g.id, had ? better(had, g) : g);
  }
  const all = [...byId.values()];
  const actives = all.filter((g) => g.status === 'active').sort((x, y) => y.createdAt - x.createdAt);
  const active = actives[0] ?? null;
  const replaced = actives.slice(1).map((g): ImprovementGoal => ({ ...g, status: 'replaced', endedAt: active!.createdAt, outcome: { kind: 'unknown' } }));
  const past = [...all.filter((g) => g.status !== 'active'), ...replaced]
    .sort((x, y) => (y.endedAt ?? y.createdAt) - (x.endedAt ?? x.createdAt))
    .slice(0, MAX_PAST);
  return { active, past };
}

/** Same goals, same states (order included): nothing to send or apply. */
export const sameGoals = (a: GoalState, b: GoalState) => JSON.stringify(a) === JSON.stringify(b);
