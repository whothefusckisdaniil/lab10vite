import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain .mjs script
import { heroSlug, heroSlugs, loadHeroData, metaRows, pairPages, pairPath, pairSlugs, parseRuNames, positionPages, positionSlugs, renderHeroesIndex, renderHeroPage, renderPairPage, renderPositionPage } from './seo/heroes.mjs';
// @ts-expect-error a plain .mjs script
import { sitemap } from './seo/render.mjs';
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

  for (const lang of ['en', 'ru'] as const) {
    it(`${lang}: the meta page — head, table, a working script`, () => {
      const page = renderHeroesIndex(model, lang);
      const base = lang === 'ru' ? 'https://lastpick.pro/ru/heroes' : 'https://lastpick.pro/heroes';
      expect(tag(page, /<link rel="canonical" href="([^"]+)"/)).toBe(base);
      expect(page.match(/<title>/g)).toHaveLength(1);
      expect(page.match(/<h1>/g)).toHaveLength(1);
      expect(page.match(/<tbody>[\s\S]*?<\/tbody>/)![0].match(/<tr data-id=/g)).toHaveLength(model.heroes.length);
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
        // names in English on the page; the Russian name only in the title and the description
        const body = page.slice(page.indexOf('<body>'));
        if (h.ru !== h.name) expect(body).not.toContain(h.ru);
        if (lang === 'ru' && h.ru !== h.name) expect(tag(page, /<title>([^<]+)<\/title>/)! + tag(page, /<meta name="description" content="([^"]+)"/)).toContain(h.ru);
      }
    });
  }

  it('the sitemap lists the meta page and every hero in both languages', () => {
    const xml = sitemap(['heroes', ...heroSlugs(model)]);
    expect(xml).toContain('<loc>https://lastpick.pro/heroes</loc>');
    expect(xml).toContain('<loc>https://lastpick.pro/ru/heroes/pudge</loc>');
  });

  it('vercel.json serves the pages; asset caching does not catch them', () => {
    const v = JSON.parse(readFileSync('vercel.json', 'utf8'));
    const dest = (src: string) => v.rewrites.find((r: { source: string }) => r.source === src)?.destination;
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
    });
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
