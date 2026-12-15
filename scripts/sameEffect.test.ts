import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dropSameEffect, oneOfEach, SAME_EFFECT } from '../src/data/sameEffect';
import type { HeroBuilds } from '../src/data/dataset';
import { dropSameEffect as dropSeo } from './seo/heroes.mjs';

describe('items with the same effect', () => {
  it('keeps only the most-taken of Vladmir\'s Offering, Satanic and Mask of Madness', () => {
    const items: [number, number][] = [[81, 0.58], [1, 0.9], [156, 0.11], [172, 0.2]];
    expect(oneOfEach(items)).toEqual([[81, 0.58], [1, 0.9]]);
  });

  it('no hero build suggests two of them, in the app and on the static pages', () => {
    for (const f of readdirSync('public/builds').filter((x) => /^\d+\.json$/.test(x))) {
      const raw = JSON.parse(readFileSync(`public/builds/${f}`, 'utf8'));
      for (const b of [dropSameEffect(raw)!, dropSeo(raw)] as HeroBuilds[]) {
        for (const byRank of Object.values(b.positions)) for (const x of Object.values(byRank)) {
          for (const g of SAME_EFFECT) expect(x.items.filter((i) => g.includes(i[0])).length, f).toBeLessThanOrEqual(1);
        }
        for (const fin of Object.values(b.final ?? {})) for (const g of SAME_EFFECT) expect(fin.items.filter((i) => g.includes(i[0])).length, f).toBeLessThanOrEqual(1);
      }
    }
  });
});
