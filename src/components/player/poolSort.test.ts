import { describe, expect, it } from 'vitest';
import { sortPool } from './PoolResults';
import type { PoolCandidate } from '../../scoring/poolScoring';

const cand = (name: string, counter: number, comfort: number): PoolCandidate => ({
  c: { hero: { name, id: name.length }, finalScore: counter } as never,
  stat: {} as never, comfort: comfort / 0.2, comfortPoints: comfort, score: counter + comfort,
});

describe('My pool order', () => {
  const list = [cand('Chaos Knight', 0.81, 2.11), cand('Faceless Void', 2.66, 0.02), cand('Morphling', 1.37, 0.74), cand('Drow Ranger', 0.51, 1.44)];
  it('total (default), counter or comfort, each highest first', () => {
    expect(sortPool(list, 'total').map((x) => x.c.hero.name)).toEqual(['Chaos Knight', 'Faceless Void', 'Morphling', 'Drow Ranger']);
    expect(sortPool(list, 'counter').map((x) => x.c.hero.name)).toEqual(['Faceless Void', 'Morphling', 'Chaos Knight', 'Drow Ranger']);
    expect(sortPool(list, 'comfort').map((x) => x.c.hero.name)).toEqual(['Chaos Knight', 'Drow Ranger', 'Morphling', 'Faceless Void']);
  });
  it('does not change the original list', () => {
    const before = list.map((x) => x.c.hero.name);
    sortPool(list, 'comfort');
    expect(list.map((x) => x.c.hero.name)).toEqual(before);
  });
});
