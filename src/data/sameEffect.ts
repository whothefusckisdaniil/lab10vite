import type { HeroBuilds } from './dataset';

/**
 * Items whose main effect is the same (attack lifesteal): a build suggests one
 * of each group — the one most bought — never two. Item ids are Valve's and
 * stable. scripts/seo/heroes.mjs keeps a copy of this rule for the static pages.
 */
export const SAME_EFFECT: number[][] = [[81, 156, 172]]; // Vladmir's Offering, Satanic, Mask of Madness

/** Drop all but the most-taken item of each group (`share` picks the field to compare). */
export function oneOfEach<T extends [number, number, ...unknown[]]>(items: T[]): T[] {
  const keep = new Set<T>();
  for (const g of SAME_EFFECT) {
    const best = items.filter((x) => g.includes(x[0])).sort((a, b) => b[1] - a[1])[0];
    if (best) keep.add(best);
  }
  return items.filter((x) => !SAME_EFFECT.some((g) => g.includes(x[0])) || keep.has(x));
}

export function dropSameEffect(b: HeroBuilds | null): HeroBuilds | null {
  if (!b) return b;
  const positions = Object.fromEntries(Object.entries(b.positions).map(([p, byRank]) => [p, Object.fromEntries(Object.entries(byRank).map(([r, x]) => [r, { ...x, items: oneOfEach(x.items) }]))]));
  const final = b.final && Object.fromEntries(Object.entries(b.final).map(([p, f]) => [p, { ...f, items: oneOfEach(f.items) }]));
  return { ...b, positions, ...(final ? { final } : {}) };
}
