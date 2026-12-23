import { describe, expect, it } from 'vitest';
import { EMPTY_GOALS, type ImprovementGoal } from './model';
import { MAX_PAST, mergeGoals, sameGoals } from './merge';

const goal = (id: string, createdAt: number, extra: Partial<ImprovementGoal> = {}): ImprovementGoal => ({
  id, accountId: 7, heroId: 1, gameMode: 22, metric: 'gpm', lowerIsBetter: false,
  baseline: { value: 500, sample: 10 }, sourceMatchId: 1, createdAt, status: 'active', ...extra,
});

describe('goals of two devices as one', () => {
  it('a goal started on a device before signing in is kept with the account\'s', () => {
    const phone = { active: goal('a', 100), past: [] };
    const pc = { active: null, past: [goal('old', 10, { status: 'completed', endedAt: 50, outcome: { kind: 'unknown' } })] };
    const m = mergeGoals(phone, pc);
    expect(m.active?.id).toBe('a');
    expect(m.past.map((g) => g.id)).toEqual(['old']);
  });

  it('completed on one device: completed everywhere', () => {
    const done = goal('a', 100, { status: 'completed', endedAt: 200, outcome: { kind: 'measured', value: 520, count: 6, trend: 'better' } });
    const m = mergeGoals({ active: goal('a', 100), past: [] }, { active: null, past: [done] });
    expect(m.active).toBeNull();
    expect(m.past[0]).toEqual(done);
  });

  it('two goals started on two devices: the newer one is active, the other replaced by it', () => {
    const m = mergeGoals({ active: goal('a', 100), past: [] }, { active: goal('b', 300), past: [] });
    expect(m.active?.id).toBe('b');
    expect(m.past[0]).toMatchObject({ id: 'a', status: 'replaced', endedAt: 300, outcome: { kind: 'unknown' } });
  });

  it('merging again changes nothing; at most MAX_PAST finished goals', () => {
    const many = { active: null, past: Array.from({ length: 40 }, (_, i) => goal(`p${i}`, i, { status: 'completed', endedAt: 1000 - i, outcome: { kind: 'unknown' } })) };
    const m = mergeGoals(many, EMPTY_GOALS);
    expect(m.past).toHaveLength(MAX_PAST);
    expect(sameGoals(mergeGoals(m, m), m)).toBe(true);
  });
});
