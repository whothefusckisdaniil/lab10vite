import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain .mjs module served as is
import { layoutTierList, metaTiers, sameTiers, TIERS } from '../public/pages/tierlist.mjs';
// @ts-expect-error a plain .mjs script
import { loadHeroData, renderHeroesIndex } from './seo/heroes.mjs';

describe('the tier list picture', () => {
  it('takes the meta tiers in the table order', () => {
    const t = metaTiers([{ id: 5, tier: 'S' }, { id: 2, tier: 'A' }, { id: 9, tier: 'S' }, { id: 1, tier: 'D' }]);
    expect(t).toEqual({ S: [5, 9], A: [2], B: [], C: [], D: [1] });
    expect(sameTiers(t, { S: [5, 9], A: [2], B: [], C: [], D: [1] })).toBe(true);
    expect(sameTiers(t, { S: [9, 5], A: [2], B: [], C: [], D: [1] })).toBe(false);
  });

  it('big icons for a role, smaller for every hero; rows grow by lines and stay inside the picture', () => {
    const few = layoutTierList({ S: [1, 2], A: [3], B: [], C: [], D: [] });
    expect(few.scale).toBe(3);
    const ids = Array.from({ length: 126 }, (_, i) => i + 1);
    const many = layoutTierList({ S: ids.slice(0, 13), A: ids.slice(13, 38), B: ids.slice(38, 82), C: ids.slice(82, 107), D: ids.slice(107) });
    expect(many.scale).toBe(2);
    expect(many.rows.map((r: { tier: string }) => r.tier)).toEqual(TIERS);
    for (const row of many.rows) {
      const last = many.at(row, row.ids.length - 1);
      expect(last.x + many.cell).toBeLessThanOrEqual(many.width - many.pad);
      expect(last.y + many.cell).toBeLessThanOrEqual(row.y + row.h);
    }
    // B: 44 heroes → 4 lines of 11
    expect(many.per).toBe(11);
    expect(many.rows[2].h).toBe(4 * 64 + 3 * 10 + 20);
    expect(many.height).toBeGreaterThan(many.rows[4].y + many.rows[4].h);
  });

  it('the meta page has the button and loads the editor on demand', () => {
    const page = renderHeroesIndex(loadHeroData(process.cwd()), 'ru');
    expect(page).toContain('class="btn tl-open"');
    expect(page).toContain('Поделиться тир-листом');
    expect(page).toMatch(/import\("\/pages\/tierlist\.mjs\?v=[0-9a-f]{10}"\)/);
  });
});

describe('a tier list in a link', () => {
  const known = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [i + 1, 1]));
  it('round-trips, short enough for a link', async () => {
    // @ts-expect-error a plain .mjs module served as is
    const { encodeTiers, decodeTiers } = await import('../public/pages/tierlist.mjs');
    const ids = Array.from({ length: 128 }, (_, i) => i + 28);
    const tiers = { S: ids.slice(0, 13), A: ids.slice(13, 38), B: ids.slice(38, 82), C: ids.slice(82, 107), D: ids.slice(107) };
    const s = encodeTiers(tiers);
    expect(s).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(s.length).toBeLessThan(240);
    expect(decodeTiers(s, known)).toEqual(tiers);
    // a future hero over 127 takes two bytes and still comes back
    expect(decodeTiers(encodeTiers({ S: [300, 1], A: [], B: [], C: [], D: [155] }), null)).toEqual({ S: [300, 1], A: [], B: [], C: [], D: [155] });
  });

  it('drops unknown heroes and repeats; refuses garbage', async () => {
    // @ts-expect-error a plain .mjs module served as is
    const { encodeTiers, decodeTiers } = await import('../public/pages/tierlist.mjs');
    expect(decodeTiers(encodeTiers({ S: [1, 999, 1], A: [1, 2], B: [], C: [], D: [] }), known)).toEqual({ S: [1], A: [2], B: [], C: [], D: [] });
    for (const bad of ['', 'x', '!!!!', 'AAAA', encodeTiers({ S: [1], A: [], B: [], C: [], D: [] }) + 'AA', null]) expect(decodeTiers(bad, known)).toBeNull();
  });

  it('links the list with tl, the meta marked as untouched', async () => {
    // @ts-expect-error a plain .mjs module served as is
    const { tierLink, encodeTiers, decodeTiers } = await import('../public/pages/tierlist.mjs');
    const meta = { S: [1], A: [2], B: [], C: [], D: [] };
    expect(tierLink('https://lastpick.pro/ru/heroes?rank=legend', meta, meta)).toBe('https://lastpick.pro/ru/heroes?rank=legend&tl=' + encodeTiers(meta, true));
    expect(encodeTiers(meta, true)).not.toBe(encodeTiers(meta));
    expect(decodeTiers(encodeTiers(meta, true), null)).toEqual(meta);
    expect(tierLink('https://lastpick.pro/ru/heroes', { S: [2], A: [1], B: [], C: [], D: [] }, meta)).toMatch(/^https:\/\/lastpick\.pro\/ru\/heroes\?tl=[A-Za-z0-9_-]+$/);
  });
});
