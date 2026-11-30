import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain .mjs script
import { pageFor, SEO, URLS } from './seo-pages.mjs';

const html = readFileSync('index.html', 'utf8');
const tag = (page: string, re: RegExp) => re.exec(page)?.[1];

describe('per-language entry pages', () => {
  for (const lang of ['en', 'ru'] as const) {
    const page = pageFor(html, lang);
    it(`${lang}: its own lang, title, description, canonical and crawlable text`, () => {
      expect(tag(page, /<html lang="([^"]+)">/)).toBe(lang);
      expect(tag(page, /<title>([^<]+)<\/title>/)).toBe(SEO[lang].title.replace(/&/g, '&amp;'));
      expect(tag(page, /<meta name="description" content="([^"]+)"/)).toBe(SEO[lang].description);
      expect(tag(page, /<link rel="canonical" href="([^"]+)"/)).toBe(URLS[lang]);
      expect(tag(page, /<meta property="og:url" content="([^"]+)"/)).toBe(URLS[lang]);
      expect(tag(page, /<h1[^>]*>([^<]+)<\/h1>/)).toBe(SEO[lang].h1);
      // exactly one title, one description, one canonical
      for (const re of [/<title>/g, /<meta name="description"/g, /<link rel="canonical"/g]) expect(page.match(re)).toHaveLength(1);
    });
    it(`${lang}: hreflang to both versions and x-default; valid JSON-LD`, () => {
      expect(tag(page, /hreflang="en" href="([^"]+)"/)).toBe(URLS.en);
      expect(tag(page, /hreflang="ru" href="([^"]+)"/)).toBe(URLS.ru);
      expect(tag(page, /hreflang="x-default" href="([^"]+)"/)).toBe(URLS.en);
      const ld = JSON.parse(tag(page, /<script type="application\/ld\+json">([^<]+)<\/script>/)!);
      expect(ld).toMatchObject({ '@type': 'WebApplication', name: 'LastPick', url: URLS[lang], inLanguage: lang });
    });
  }
  it('the Russian page is in Russian, the English one in English', () => {
    expect(SEO.ru.title).toMatch(/[а-я]/i);
    expect(SEO.en.title + SEO.en.description + SEO.en.h1).not.toMatch(/[а-я]/i);
  });
  it('descriptions fit a search snippet', () => {
    for (const lang of ['en', 'ru'] as const) {
      expect(SEO[lang].title.length).toBeLessThanOrEqual(65);
      expect(SEO[lang].description.length).toBeGreaterThan(70);
      expect(SEO[lang].description.length).toBeLessThanOrEqual(160);
    }
  });
});

describe('serving and crawling', () => {
  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'));
  it('?lang=ru gets the Russian page before the catch-all; nothing serves index.html', () => {
    const [ru, rest] = vercel.rewrites;
    expect(ru).toMatchObject({ has: [{ type: 'query', key: 'lang', value: 'ru' }], destination: '/ru.html' });
    expect(rest.destination).toBe('/en.html');
    expect(JSON.stringify(vercel.rewrites)).not.toContain('index.html');
    for (const r of vercel.rewrites) expect(r.source).toContain('(?!api/)');
  });
  it('robots.txt allows the site, hides the API and names the sitemap; the sitemap lists both versions', () => {
    const robots = readFileSync('public/robots.txt', 'utf8');
    expect(robots).toMatch(/Allow: \//);
    expect(robots).toMatch(/Disallow: \/api\//);
    expect(robots).toContain('Sitemap: https://lastpick.pro/sitemap.xml');
    const map = readFileSync('public/sitemap.xml', 'utf8');
    expect(map).toContain(`<loc>${URLS.en}</loc>`);
    expect(map).toContain(`<loc>${URLS.ru}</loc>`);
  });
});
