import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeTiers, fitIcons, readTierQuery, tierTexts, withTierHead, TIERS } from '../api/_lib/tierlist.js';
// @ts-expect-error a plain .mjs module served as is
import { encodeTiers } from '../public/pages/tierlist.mjs';
// @ts-expect-error plain .mjs build scripts
import { loadHeroData, renderHeroesIndex } from './seo/heroes.mjs';

const list = { S: [8, 1, 145], A: [14], B: [], C: [155, 74], D: [2] };

describe('a shared tier list for link-preview bots', () => {
  it('reads what the page writes', () => {
    expect(decodeTiers(encodeTiers(list))).toEqual(list);
    expect(decodeTiers('garbage!')).toBeNull();
    expect(decodeTiers(null)).toBeNull();
  });

  it('takes the view from the address; an empty or broken list is no preview', () => {
    const q = readTierQuery(new URL(`https://lastpick.pro/api/moment?lang=ru&kind=tierlist&rank=legend&pos=1&tl=${encodeTiers(list)}`))!;
    expect(q).toMatchObject({ rank: 'legend', pos: 1, lang: 'ru', tiers: list });
    expect(readTierQuery(new URL('https://x/?tl=%%%'))).toBeNull();
    expect(readTierQuery(new URL(`https://x/?tl=${encodeTiers({ S: [], A: [], B: [], C: [], D: [] })}`))).toBeNull();
    expect(readTierQuery(new URL(`https://x/?rank=nope&pos=9&tl=${encodeTiers(list)}`))).toMatchObject({ rank: 'all', pos: 'all', lang: 'en' });
  });

  it('puts the list into the meta page head', () => {
    // the meta page as the build writes it (rendered here: the dataset refresh tests before it builds, so there is no dist/ yet)
    const page = renderHeroesIndex(loadHeroData(process.cwd()), 'ru');
    const q = readTierQuery(new URL(`https://x/?lang=ru&rank=legend&pos=1&tl=${encodeTiers(list)}`))!;
    const names: Record<number, string> = { 8: 'Juggernaut', 1: 'Anti-Mage', 145: 'Kez' };
    const html = withTierHead(page, q, (id) => names[id]);
    expect(html).toContain('<title>Мой тир-лист Dota 2 · Легенда–Властелин · Керри</title>');
    expect(html).toContain('В S-тире: Juggernaut, Anti-Mage, Kez.');
    expect(html).toMatch(/<meta property="og:image" content="https:\/\/lastpick\.pro\/api\/moment-image\?kind=tierlist&amp;lang=ru&amp;rank=legend&amp;pos=1&amp;tl=[A-Za-z0-9_-]+"/);
    expect(html).toContain('<meta property="og:url" content="https://lastpick.pro/ru/heroes?rank=legend&amp;pos=1&amp;tl=');
    expect(html).toContain('<meta property="og:image:width" content="1200" />');
    const metaQ = readTierQuery(new URL(`https://x/?lang=ru&rank=legend&pos=1&tl=${encodeTiers(list, true)}`))!;
    expect(q.mine).toBe(true);
    expect(metaQ).toMatchObject({ mine: false, tiers: list });
    expect(withTierHead(page, metaQ, (id) => names[id])).toContain('<title>Тир-лист Dota 2 · Легенда–Властелин · Керри</title>');
    expect(tierTexts({ ...readTierQuery(new URL(`https://x/?tl=${encodeTiers(list, true)}`))! }, () => 'X').title).toBe('Dota 2 tier list · All ranks · All roles');
    expect(tierTexts({ ...q, tiers: { ...list, S: [1, 2, 3, 4, 5, 6] } }, (id) => `H${id}`).description).toContain('H1, H2, H3, H4 и ещё 2');
  });

  it('fits every hero of the game under the title', () => {
    expect(fitIcons([5, 9, 15, 9, 6]).size).toBe(48);
    expect(fitIcons([13, 25, 44, 25, 21]).size).toBe(32);
    expect(fitIcons([1, 0, 0, 0, 0]).size).toBe(48);
    expect(TIERS).toHaveLength(5);
  });

  it('vercel.json: bots with a tl go to the preview before the static page', () => {
    const v = JSON.parse(readFileSync('vercel.json', 'utf8'));
    const rw = v.rewrites as { source: string; destination: string; has?: { key: string }[] }[];
    for (const [src, lang] of [['/ru/heroes', 'ru'], ['/heroes', 'en']]) {
      const bot = rw.findIndex((r) => r.source === src && r.destination === `/api/moment?lang=${lang}&kind=tierlist`);
      const plain = rw.findIndex((r) => r.source === src && !r.has);
      expect(bot).toBeGreaterThanOrEqual(0);
      expect(bot).toBeLessThan(plain);
      expect(rw[bot].has!.map((x) => x.key)).toEqual(['tl', 'user-agent']);
    }
    expect(v.functions['api/moment-image.ts'].includeFiles).toContain('public/heroes/icons/**');
  });
});
