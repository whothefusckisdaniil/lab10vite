import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain .mjs script
import { currentPairs, heroSlug, heroSlugs, loadHeroData, makeModel, metaRows, pairPages, pairPath, pairSlugs, parseRuNames, positionPages, positionSlugs, renderHeroesIndex, renderHeroPage, renderPairPage, renderPositionPage, rowHtml, myMeta, dayTrends, patchShift, daySpark } from './seo/heroes.mjs';
// @ts-expect-error a plain .mjs script
import { sitemap, sitemapFiles } from './seo/render.mjs';
import { heroPageUrl, heroSlug as appHeroSlug } from '../src/data/heroPage';
// @ts-expect-error a plain .mjs script
import { renderMethodology } from './seo/methodology.mjs';

const model = loadHeroData(process.cwd());
const tag = (page: string, re: RegExp) => re.exec(page)?.[1];
const lds = (page: string) => [...page.matchAll(/<script type="application\/ld\+json">([^<]+)<\/script>/g)].map((m) => JSON.parse(m[1]));

describe('hero pages', () => {
  it('every hero has a unique, URL-safe slug and a Russian name', () => {
    const slugs = model.heroes.map((h: { slug: string }) => h.slug);
    expect(model.heroes.length).toBeGreaterThan(120);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const s of slugs) expect(s).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(heroSlug("Nature's Prophet")).toBe('natures-prophet');
    expect(model.heroes.filter((h: { ru: string; name: string }) => h.ru === h.name).length).toBeLessThan(3);
    expect(parseRuNames("  x_y: { ru: 'Ки\\'на', aliases: ['кина', 'к'] },")).toEqual({ x_y: { ru: "Ки'на", aliases: ['кина', 'к'] } });
    const pudge = model.heroes.find((h: { slug: string }) => h.slug === 'pudge');
    expect(pudge.search).toEqual(expect.arrayContaining(['Пудж']));
    expect(model.heroes.find((h: { slug: string }) => h.slug === 'queen-of-pain').search).toContain('qop');
  });

  it('meta rows: every hero at all positions, a role lists only its players, tiers by share', () => {
    const all = metaRows(model.raw.roles, model.ids, 'ALL', 'all');
    expect(all).toHaveLength(model.heroes.length);
    const tiers = Object.fromEntries(['S', 'A', 'B', 'C', 'D'].map((t) => [t, all.filter((x: { tier: string }) => x.tier === t).length]));
    expect(tiers.S).toBeGreaterThan(5);
    expect(tiers.S).toBeLessThan(tiers.B);
    const mid = metaRows(model.raw.roles, model.ids, 'DIVINE_IMMORTAL', '2');
    expect(mid.length).toBeGreaterThan(15);
    expect(mid.length).toBeLessThan(model.heroes.length);
    for (const x of mid) expect(x.wr).toBeGreaterThan(0);
  });

  it('marks numbers resting on fewer than 2 000 matches', () => {
    const rows = model.view('ALL', 'all');
    const L = { loc: 'en-GB', chips: {}, col: { pick: 'Pick', games: 'Matches', curve: 'By rank', roles: 'Roles' }, ranks: ['H', 'C', 'L', 'D'], pp: 'pp', tierWord: 'Tier', few: 'few data', fewTip: 'tip', more: 'Details', spark: () => '' };
    const h = { id: 1, n: 'X', s: '/x', k: 'x', p: [] };
    expect(rowHtml({ ...rows[0], g: 1999 }, 0, h, L)).toContain('class="few"');
    expect(rowHtml({ ...rows[0], g: 2000 }, 0, h, L)).not.toContain('class="few"');
  });

  for (const lang of ['en', 'ru'] as const) {
    it(`${lang}: the meta page — head, table, a working script`, () => {
      const page = renderHeroesIndex(model, lang);
      const base = lang === 'ru' ? 'https://lastpick.pro/ru/heroes' : 'https://lastpick.pro/heroes';
      expect(tag(page, /<link rel="canonical" href="([^"]+)"/)).toBe(base);
      expect(page.match(/<title>/g)).toHaveLength(1);
      expect(page.match(/<h1>/g)).toHaveLength(1);
      const tbody = page.match(/<tbody>[\s\S]*?<\/tbody>/)![0];
      expect(tbody.match(/<tr class="row" data-id=/g)).toHaveLength(model.heroes.length);
      // each hero has a details row (opened by a tap on a phone), the tier is spoken, the rank change has its unit
      expect(tbody.match(/<tr class="more" data-for=/g)).toHaveLength(model.heroes.length);
      expect(tbody).toMatch(/class="tier t-[SABCD]" role="img" aria-label="(Tier|Тир) [SABCD]"/);
      expect(tbody).toContain(lang === 'ru' ? '\u00a0п.п.' : '\u00a0pp');
      expect(page).toContain(`methodology#tiers`);
      expect(lds(page).map((x) => x['@type'])).toEqual(['WebPage', 'BreadcrumbList', 'ItemList', 'FAQPage']);
      // the inline script parses, and its data is valid JSON
      const script = page.match(/<script>\n([\s\S]*?)<\/script>/)![1];
      expect(() => new Function(script)).not.toThrow();
      JSON.parse(page.match(/<script type="application\/json" id="meta-data">([\s\S]*?)<\/script>/)![1]);
    });

    it(`${lang}: every hero page renders with its own head, counters and FAQ`, () => {
      for (const h of model.heroes) {
        const page = renderHeroPage(model, h.id, lang);
        expect(tag(page, /<link rel="canonical" href="([^"]+)"/)).toBe(`https://lastpick.pro${lang === 'ru' ? '/ru' : ''}/heroes/${h.slug}`);
        expect(tag(page, /hreflang="en" href="([^"]+)"/)).toBe(`https://lastpick.pro/heroes/${h.slug}`);
        expect(page.match(/<h1>/g)).toHaveLength(1);
        expect(tag(page, /<title>([^<]+)<\/title>/)!.length).toBeLessThanOrEqual(75);
        expect(lds(page).map((x) => x['@type'])).toEqual(['WebPage', 'BreadcrumbList', 'FAQPage']);
        expect(page).toContain(`?enemy=${h.id}`);
        expect(page.match(/data-panel=/g)).toHaveLength(10);
        expect(page).not.toMatch(/NaN|undefined|Infinity/);
        // the section menu points at sections that exist; lists of 10 start folded
        for (const href of page.match(/<nav class="secnav"[\s\S]*?<\/nav>/)![0].match(/href="#([a-z]+)"/g)!) expect(page).toContain(`id="${href.slice(7, -1)}"`);
        if (/<ol class="pairs clip">(<li>[\s\S]*?<\/li>){6}/.test(page)) expect(page).toContain('class="showmore"');
        // names in English on the page; the Russian name only in the title and the description
        const body = page.slice(page.indexOf('<body>'));
        if (h.ru !== h.name) expect(body).not.toContain(h.ru);
        if (lang === 'ru' && h.ru !== h.name) expect(tag(page, /<title>([^<]+)<\/title>/)! + tag(page, /<meta name="description" content="([^"]+)"/)).toContain(h.ru);
      }
    });
  }

  it('the sitemap is an index of one sitemap per section; every page is in exactly one', () => {
    const extra = ['heroes', ...heroSlugs(model), ...positionSlugs(model), ...pairSlugs(model)];
    const files = sitemapFiles(extra, '2026-12-17', ['balagan', 'balagan/pudge']);
    expect(Object.keys(files).sort()).toEqual(['sitemap-balagan.xml', 'sitemap-heroes.xml', 'sitemap-matchups.xml', 'sitemap-pages.xml', 'sitemap.xml']);
    expect(files['sitemap.xml']).toContain('<sitemapindex');
    expect(files['sitemap.xml']).toContain('<loc>https://lastpick.pro/sitemap-matchups.xml</loc>');
    const locs = Object.entries(files).filter(([f]) => f !== 'sitemap.xml').flatMap(([, x]) => [...(x as string).matchAll(/<loc>([^<]+)/g)].map((m) => m[1]));
    expect(new Set(locs).size).toBe(locs.length);
    expect(locs.length).toBe((sitemap(extra, null, ['balagan', 'balagan/pudge']).match(/<loc>/g) ?? []).length);
    expect(files['sitemap-matchups.xml']).not.toContain('-pos-');
    expect(files['sitemap-heroes.xml']).toContain('<loc>https://lastpick.pro/ru/heroes/pudge-pos-1</loc>'.replace('pudge-pos-1', positionSlugs(model)[0].slice(7)));
    expect(files['sitemap-pages.xml']).toContain('<loc>https://lastpick.pro/heroes</loc>');
  });

  it("the app links the same hero page addresses as the generator", () => {
    for (const h of model.heroes) expect(appHeroSlug(h.name)).toBe(h.slug);
    expect(heroPageUrl({ name: "Nature's Prophet" }, 'ru')).toBe('/ru/heroes/natures-prophet');
    expect(heroPageUrl({ name: 'Anti-Mage' }, 'en')).toBe('/heroes/anti-mage');
  });

  it('the sitemap lists the meta page and every hero in both languages', () => {
    const xml = sitemap(['heroes', ...heroSlugs(model)]);
    expect(xml).toContain('<loc>https://lastpick.pro/heroes</loc>');
    expect(xml).toContain('<loc>https://lastpick.pro/ru/heroes/pudge</loc>');
  });

  it('vercel.json serves the pages; asset caching does not catch them', () => {
    const v = JSON.parse(readFileSync('vercel.json', 'utf8'));
    // the page people get (link-preview bots with a shared tier list have their own rule: scripts/tierlist-preview.test.ts)
    const dest = (src: string) => v.rewrites.find((r: { source: string; has?: unknown }) => r.source === src && !r.has)?.destination;
    expect(dest('/heroes')).toBe('/pages/en/heroes.html');
    expect(dest('/ru/heroes/:slug')).toBe('/pages/ru/heroes/:slug.html');
    const cache = v.headers.find((h: { source: string }) => h.source.startsWith('/(heroes|'));
    expect(new RegExp(`^${cache.source}$`).test('/heroes/pudge')).toBe(false);
    expect(new RegExp(`^${cache.source}$`).test('/heroes/pudge.webp')).toBe(true);
  });
});

describe('methodology page', () => {
  for (const lang of ['en', 'ru'] as const) {
    it(`${lang}: its own head, the live figures, every formula`, () => {
      const page = renderMethodology(lang, { matches: 3_424_820, patch: '7.42', generatedAt: '2026-12-06T04:00:00Z' });
      expect(tag(page, /<link rel="canonical" href="([^"]+)"/)).toBe(`https://lastpick.pro${lang === 'ru' ? '/ru' : ''}/methodology`);
      expect(page.match(/<h1>/g)).toHaveLength(1);
      expect(page).toContain(lang === 'ru' ? '3\u00a0424\u00a0820' : '3,424,820');
      expect(page).toContain('0' + (lang === 'ru' ? ',' : '.') + '0345');
      expect(page).not.toMatch(/г\.\./);
      expect(lds(page).map((x) => x['@type'])).toEqual(['TechArticle', 'BreadcrumbList']);
    });
  }
});

describe('matchup pages', () => {
  const keys = [...pairPages(model)] as string[];
  it('about 1 400 pairs, one address per pair whichever side, no clash with a hero page', () => {
    expect(keys.length).toBeGreaterThan(800);
    expect(new Set(pairSlugs(model)).size).toBe(keys.length);
    const [a, b] = keys[0].split('-').map(Number);
    expect(pairPath(model, a, b)).toBe(pairPath(model, b, a));
    const heroes = new Set(heroSlugs(model));
    for (const s of pairSlugs(model)) expect(heroes.has(s)).toBe(false);
  });
  it('a pair that had a page keeps it after leaving the top counters; today\'s pairs are all there', () => {
    const today = currentPairs(makeModel({ ...model.raw, seenPairs: [] }));
    for (const k of today) expect(keys).toContain(k);
    const a = model.heroes[0].id, b = model.heroes[1].id;
    const kept = makeModel({ ...model.raw, seenPairs: [`${Math.max(a, b)}-${Math.min(a, b)}`, '999998-999999'] });
    expect(pairPages(kept).has(`${Math.min(a, b)}-${Math.max(a, b)}`)).toBe(true);
    expect([...pairPages(kept)].some((k) => k.includes('999999'))).toBe(false); // a hero that is gone: no page
  });
  for (const lang of ['en', 'ru'] as const) {
    it(`${lang}: every matchup page renders with its head, verdict and rank table`, () => {
      for (const k of keys) {
        const page = renderPairPage(model, k, lang);
        const [a, b] = k.split('-').map(Number);
        expect(tag(page, /<link rel="canonical" href="([^"]+)"/)).toBe(`https://lastpick.pro${lang === 'ru' ? '/ru' : ''}/${pairPath(model, a, b)}`);
        expect(page.match(/<h1>/g)).toHaveLength(1);
        expect(tag(page, /<title>([^<]+)<\/title>/)!.length).toBeLessThanOrEqual(75);
        expect(page.match(/<tbody>[\s\S]*?<\/tbody>/)![0].match(/<tr>/g)).toHaveLength(5);
        expect(page).not.toMatch(/NaN|undefined|Infinity/);
      }
    }, 60_000); // every published page (~2 000 pairs, more over time: pairs are never dropped) — slow on CI
  }
  it('a hero page links its counters to their matchup pages', () => {
    const pudge = model.heroes.find((h: { slug: string }) => h.slug === 'pudge');
    expect(renderHeroPage(model, pudge.id, 'en')).toMatch(/href="\/heroes\/[a-z-]*pudge[a-z-]*-vs-|href="\/heroes\/[a-z-]+-vs-pudge"/);
  });
});

describe('position pages', () => {
  const pages = positionPages(model) as [number, string][];
  it("one page per hero's own position, no clash with other pages", () => {
    expect(pages.length).toBeGreaterThan(model.heroes.length);
    const all = [...heroSlugs(model), ...pairSlugs(model), ...positionSlugs(model)];
    expect(new Set(all).size).toBe(all.length);
  });
  for (const lang of ['en', 'ru'] as const) {
    it(`${lang}: every position page renders`, () => {
      for (const [id, p] of pages) {
        const page = renderPositionPage(model, id, p, lang);
        expect(page.match(/<h1>/g)).toHaveLength(1);
        expect(tag(page, /<title>([^<]+)<\/title>/)!.length).toBeLessThanOrEqual(75);
        expect(page).toContain(`?hero=${id}&amp;pos=${p}`);
        expect(page).not.toMatch(/NaN|undefined|Infinity|%[NP]%|%PATCH%/);
      }
    });
  }
});

describe('a new patch', () => {
  const rel = model.raw.meta.matchupWindow.patch.releasedUtc as string;
  const at = (days: number) => ({ ...model, generatedAt: new Date(Date.parse(rel) + days * 86400000 + 3600000).toISOString() });
  it('the first week: every data page says the patch is new; later: nothing', () => {
    const pudge = model.heroes.find((h: { slug: string }) => h.slug === 'pudge');
    const young = at(2);
    expect(renderHeroesIndex(young, 'ru')).toContain('Патч 7.42 вышел 2 дня назад');
    expect(renderHeroPage(young, pudge.id, 'en')).toContain('Patch 7.42 came out 2 days ago');
    expect(renderPositionPage(young, pudge.id, '4', 'ru')).toContain('class="notice"');
    expect(renderPairPage(young, [...pairPages(model)][0], 'en')).toContain('class="notice"');
    expect(renderHeroesIndex(at(0), 'ru')).toContain('вышел сегодня');
    expect(renderHeroesIndex(at(10), 'ru')).not.toContain('class="notice"');
  });
});

describe('the meta for you', () => {
  // ten heroes: tiers by order S A A B B B B C C D (as metaRows sorts them)
  const tiers = 'SAABBBBCCD';
  const rows = [...tiers].map((tier, i) => ({ id: i + 1, tier, wr: 55 - i }));
  const pos: Record<number, string[]> = { 1: ['1'], 2: ['2'], 3: ['5'], 4: ['1'], 5: ['3'], 6: ['4'], 7: ['1', '2'], 8: ['1'], 9: ['5'], 10: ['2'] };

  it('keeps the meta heroes the player wins on, the fallen ones and fresh picks on their roles', () => {
    const mine = [
      { id: 4, g: 20, w: 12 }, // B, 60% → good
      { id: 7, g: 6, w: 2 }, // B, 33% → neither
      { id: 8, g: 15, w: 9 }, // C → fallen
      { id: 10, g: 5, w: 1 }, // D → fallen
      { id: 2, g: 4, w: 4 }, // A but under 5 games: not good, not fresh either (3+)
      { id: 99, g: 30, w: 15 }, // not in the meta rows: ignored
    ];
    const r = myMeta(rows, mine, pos);
    expect(r.good.map((m: { id: number }) => m.id)).toEqual([4]);
    expect(r.fallen.map((m: { id: number }) => m.id)).toEqual([8, 10]);
    // roles: carry has 20+15+3 of 50 games, mid 3+4+5 → both over 20%
    expect(r.roles).toEqual(['1', '2']);
    // S/A, not played 3+ times, on carry or mid: 1 (carry); 2 is played; 3 is a support
    expect(r.fresh.map((x: { id: number }) => x.id)).toEqual([1]);
  });

  it('gives nothing for an empty pool', () => {
    expect(myMeta(rows, [], pos)).toEqual({ good: [], fallen: [], fresh: [], roles: [] });
  });

  it('the meta page carries the form and the script for it', () => {
    const ru = renderHeroesIndex(model, 'ru');
    expect(ru).toContain('id="mymeta"');
    expect(ru).toContain('Мета под тебя');
    expect(ru).toContain('Твои матчи в Dota скрыты');
    expect(ru).toContain('"/ru/?player="');
    expect(renderHeroesIndex(model, 'en')).toContain('The meta for you');
  });
});

describe('the public pages header', () => {
  it('is the app header (meta, profile, match, language) with every public page linked from the footer', () => {
    const ru = renderHeroesIndex(model, 'ru');
    const header = /<header class="top">([\s\S]*?)<\/header>/.exec(ru)![1];
    expect(header).toContain(`Мета ${model.patch}`);
    expect(header).toContain('href="/ru/?profile"');
    expect(header).toContain('href="/ru/?match"');
    expect(header).toContain('aria-current="page"');
    expect(header).not.toContain('/ru/counter-picks');
    const footer = /<footer>([\s\S]*?)<\/footer>/.exec(ru)![1];
    for (const s of ['heroes', 'features', 'counter-picks', 'match-analysis', 'player-comparison', 'player-stats', 'methodology']) expect(footer).toContain(`href="/ru/${s}"`);
  });

  it('every inline script of the meta page parses', () => {
    for (const lang of ['en', 'ru']) {
      const page = renderHeroesIndex(model, lang);
      const scripts = [...page.matchAll(/<script(?![^>]*(?:src=|application\/))[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
      expect(scripts.length).toBeGreaterThan(1);
      for (const s of scripts) expect(() => new Function(s)).not.toThrow();
    }
  });
});

describe('win rates by day', () => {
  const DAY = 86400, D0 = Date.parse('2026-11-01T00:00:00Z') / 1000;
  // one hero: 1 000 games a day at 50% for 14 days, then 55% for 7 days; a patch on day 7
  const wins = (i: number) => (i < 14 ? 500 : 550);
  const days = Array.from({ length: 21 }, (_, i) => D0 + i * DAY);
  const table = { 1: days.map((_, i) => [1000, wins(i)]) };
  const daily = {
    days,
    brackets: { HERALD_GUARDIAN: table, CRUSADER_ARCHON: table, LEGEND_ANCIENT: table, DIVINE_IMMORTAL: table },
    patch: { name: '7.99', releasedUtc: new Date((D0 + 6 * DAY + 3600) * 1000).toISOString(), preDays: [], pre: { HERALD_GUARDIAN: { 1: [5000, 2400] }, CRUSADER_ARCHON: { 1: [5000, 2400] }, LEGEND_ANCIENT: { 1: [5000, 2400] }, DIVINE_IMMORTAL: { 1: [5000, 2400] } } },
  };

  it('the week: the last 7 days against the 7 before, in points ×10; the line over 3 days', () => {
    const t = dayTrends(daily, 'ALL')[1];
    expect(t[0]).toBe(50);
    expect(t.slice(1, 3)).toEqual([null, null]);
    expect(t[3]).toBe(500);
    expect(t.at(-1)).toBe(550);
    expect(dayTrends(daily, 'LEGEND_ANCIENT')[1][0]).toBe(50);
  });

  it('starts the line after the patch day; under two weeks there is no week', () => {
    expect(dayTrends(daily, 'ALL', D0 + 6 * DAY + 3600)[1]).toHaveLength(1 + 14);
    const t = dayTrends(daily, 'ALL', D0 + 8 * DAY + 3600)[1];
    expect(t).toHaveLength(1 + 12);
    expect(t[0]).toBeNull();
  });

  it('the patch shift: the days after the release against the baseline', () => {
    const s = patchShift(daily, 'ALL');
    // after: days 7..20 = 7 days at 50% and 7 at 55% → 52.5%; before 48%
    expect(s[1].delta).toBeCloseTo(4.5, 5);
    expect(patchShift({ ...daily, patch: null })).toBeNull();
  });

  it('draws the line and a dash without enough days', () => {
    expect(daySpark([50, 51, 50.5, 52, 53], 1.2)).toContain('class="spark days up"');
    expect(daySpark([50, null], null)).toContain('—');
  });

  it('the meta page has the 30-day column, the week and the patch lists', () => {
    const ru = renderHeroesIndex(model, 'ru');
    expect(ru).toContain('data-sort="week"');
    if (model.raw.daily) {
      expect(ru).toContain('class="spark days');
      expect(ru).toContain('"days":{');
    }
  });
});
