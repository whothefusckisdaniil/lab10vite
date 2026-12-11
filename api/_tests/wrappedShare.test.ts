import { afterEach, describe, expect, it, vi } from 'vitest';
import heroesRaw from '../../public/data/heroes.json';
import { decodeShare, encodeShare, readPlayer, shareTexts } from '../_lib/wrappedShare.js';
import { GET } from '../moment.js';

const PAGE = '<html><head><title>LastPick</title><meta name="description" content="x" /><meta property="og:title" content="LastPick" /><meta property="og:url" content="https://lastpick.pro/ru/" /><meta property="og:image" content="/og-image.png" /><meta property="og:image:width" content="1200" /></head><body></body></html>';
const sum = { year: 2026, heroId: 14, matches: 812, winrate: 52.3, hours: 410, badges: 18, gold: 3 };

afterEach(() => { vi.unstubAllGlobals(); });

describe('Wrapped share code', () => {
  it('round-trips the numbers, unknowns included', () => {
    expect(decodeShare(encodeShare(sum))).toEqual(sum);
    const bare = { ...sum, winrate: null, hours: null, badges: 0, gold: 0 };
    expect(decodeShare(encodeShare(bare))).toEqual(bare);
  });

  it('refuses anything that is not the code: text, wrong version, out of range', () => {
    expect(decodeShare(null)).toBeNull();
    expect(decodeShare('hello')).toBeNull();
    expect(decodeShare('<script>.1.1.1.1.1.1.1')).toBeNull();
    expect(decodeShare(encodeShare(sum).replace(/^1\./, '2.'))).toBeNull();
    expect(decodeShare(encodeShare({ ...sum, gold: 19 }))).toBeNull();
    expect(decodeShare(encodeShare({ ...sum, winrate: 120 }))).toBeNull();
    expect(readPlayer('177870624')).toBe(177870624);
    expect(readPlayer('-1')).toBeNull();
    expect(readPlayer('1e9')).toBeNull();
  });

  it('words the preview in both languages', () => {
    const ru = shareTexts(sum, 'Pudge', 'ru');
    expect(ru.title).toBe('Pudge, 812 матчей, 52,3% побед — мой 2026 в Dota 2');
    expect(ru.description).toContain('410 часов в матчах, 18 значков');
    expect(ru.card.badges).toBe('18 значков · 3 золотых');
    const en = shareTexts({ ...sum, matches: 1, winrate: 100 }, 'Pudge', 'en');
    expect(en.title).toBe('Pudge, 1 match, 100% wins — my 2026 in Dota 2');
  });
});

describe('shared Wrapped page for preview bots', () => {
  const stub = () => vi.stubGlobal('fetch', vi.fn((u: string) => {
    if (u.endsWith('.html')) return Promise.resolve(new Response(PAGE));
    if (u.endsWith('/data/heroes.json')) return Promise.resolve(Response.json(heroesRaw));
    return Promise.reject(new Error(u));
  }));

  it('puts the year, the hero and the card image in the head', async () => {
    stub();
    const res = await GET(new Request(`https://lastpick.pro/api/moment?lang=ru&kind=wrapped&player=177870624&c=${encodeShare(sum)}`));
    const html = await res.text();
    expect(html).toContain('<title>Pudge, 812 матчей, 52,3% побед — мой 2026 в Dota 2</title>');
    expect(html).toContain(`/api/moment-image?kind=wrapped&amp;c=${encodeURIComponent(encodeShare(sum))}&amp;lang=ru`);
    expect(html).toContain('/ru/wrapped?player=177870624');
    expect(html.match(/og:image:width/g)).toHaveLength(1);
  });

  it('a link without a valid code gets the plain page', async () => {
    stub();
    const res = await GET(new Request('https://lastpick.pro/api/moment?lang=ru&kind=wrapped&player=177870624&c=nope'));
    expect(await res.text()).toBe(PAGE);
  });
});
