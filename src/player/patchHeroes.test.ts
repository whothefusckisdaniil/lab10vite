import { describe, expect, it } from 'vitest';
import daily from '../../public/data/daily.json';
import { patchHeroes, type DailyFile } from './patchHeroes';

const DAY = 86400;
const file = (pre: [number, number], post: [number, number]): DailyFile => ({
  days: [10, 11, 12, 13].map((d) => d * DAY),
  brackets: { LEGEND_ANCIENT: { '1': [[0, 0], post, post, post], '2': [[0, 0], [10, 5], [10, 5], [10, 5]] } },
  patch: { name: '7.99', releasedUtc: new Date(10 * DAY * 1000 + 3600_000).toISOString(), pre: { LEGEND_ANCIENT: { '1': pre, '2': [10, 5] } } },
});
const me = [{ heroId: 1, games: 40, win: 22, lastPlayed: 0 }, { heroId: 2, games: 12, win: 6, lastPlayed: 0 }];

describe('your heroes after the patch', () => {
  it('the days after the release against the days before, in points', () => {
    const r = patchHeroes(file([1000, 500], [1000, 530]), me, 'LEGEND_ANCIENT')!;
    expect(r.patch).toBe('7.99');
    expect(r.heroes[0].heroId).toBe(1);
    expect(r.heroes[0].delta).toBeCloseTo(3, 5);
    expect(r.heroes[0].winrate).toBeCloseTo(53, 5);
  });

  it('too few games: no shift, said so', () => {
    const r = patchHeroes(file([1000, 500], [1000, 530]), me, 'LEGEND_ANCIENT')!;
    expect(r.heroes[1].delta).toBeNull();
  });

  it('no baseline or too few days after: nothing', () => {
    expect(patchHeroes({ ...file([1000, 500], [1000, 530]), patch: null }, me, null)).toBeNull();
    const young = file([1000, 500], [1000, 530]);
    young.days = [10 * DAY, 11 * DAY];
    expect(patchHeroes(young, me, null)).toBeNull();
  });

  it('works on the real file for every rank', () => {
    const top = [{ heroId: 1, games: 5, win: 3, lastPlayed: 0 }];
    for (const b of ['HERALD_GUARDIAN', 'CRUSADER_ARCHON', 'LEGEND_ANCIENT', 'DIVINE_IMMORTAL', null]) {
      const r = patchHeroes(daily as unknown as DailyFile, top, b);
      if (r) expect(r.heroes).toHaveLength(1);
    }
  });
});
