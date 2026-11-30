import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain .mjs script
import { pageFor, SEO, URLS } from './seo-pages.mjs';
// @ts-expect-error a plain .mjs script
import { absUrl, pageUrl, renderPage, sitemap } from './seo/render.mjs';
// @ts-expect-error a plain .mjs script
import { PAGES, SLUGS } from './seo/content.mjs';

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
    const app = vercel.rewrites.slice(-2);
    const [ru, rest] = app;
    expect(ru).toMatchObject({ has: [{ type: 'query', key: 'lang', value: 'ru' }], destination: '/ru.html' });
    expect(rest.destination).toBe('/en.html');
    expect(JSON.stringify(vercel.rewrites)).not.toContain('index.html');
    for (const r of app) expect(r.source).toContain('(?!api/)');
  });
  it('robots.txt allows the site, hides the API and names the sitemap; the sitemap lists both versions', () => {
    const robots = readFileSync('public/robots.txt', 'utf8');
    expect(robots).toMatch(/Allow: \//);
    expect(robots).toMatch(/Disallow: \/api\//);
    expect(robots).toContain('Sitemap: https://lastpick.pro/sitemap.xml');
    const map = sitemap();
    expect(map).toContain(`<loc>${URLS.en}</loc>`);
    expect(map).toContain(`<loc>${URLS.ru.replace('?', '?')}</loc>`);
    for (const slug of SLUGS) for (const lang of ['en', 'ru']) expect(map).toContain(`<loc>${absUrl(slug, lang)}</loc>`);
    expect(map.match(/<loc>/g)).toHaveLength(2 + SLUGS.length * 2);
  });
});

describe('public pages about each tool', () => {
  const pages = (SLUGS as string[]).flatMap((slug) => (['en', 'ru'] as const).map((lang) => ({ slug, lang, html: renderPage(slug, lang, 'public/shots') as string })));
  const get = (html: string, re: RegExp) => re.exec(html)?.[1];

  it('every page: its own title, description and one H1 — unique across the site', () => {
    const titles = new Set<string>(), descs = new Set<string>(), h1s = new Set<string>();
    for (const { slug, lang, html } of pages) {
      const p = PAGES[slug][lang];
      expect(html.match(/<h1>/g), `${slug} ${lang}`).toHaveLength(1);
      expect(p.title.length, `${slug} ${lang} title`).toBeLessThanOrEqual(75);
      expect(p.description.length, `${slug} ${lang} description`).toBeLessThanOrEqual(165);
      titles.add(p.title); descs.add(p.description); h1s.add(p.h1);
      expect(get(html, /<html lang="([a-z]+)">/)).toBe(lang);
      expect(get(html, /<link rel="canonical" href="([^"]+)"/)).toBe(absUrl(slug, lang));
      expect(get(html, /hreflang="ru" href="([^"]+)"/)).toBe(absUrl(slug, 'ru'));
      expect(html).not.toMatch(/undefined|\[object Object\]/);
    }
    for (const lang of ['en', 'ru']) expect(SEO[lang].title).not.toBe(''); // the home page keeps its own
    expect(titles.size).toBe(pages.length);
    expect(descs.size).toBe(pages.length);
    expect(h1s.size).toBe(pages.length);
  });

  it('every page links to the other pages and to the app; links keep the language', () => {
    for (const { slug, lang, html } of pages) {
      for (const other of SLUGS as string[]) if (other !== slug) expect(html, `${slug} ${lang} → ${other}`).toContain(`href="${pageUrl(other, lang)}"`);
      expect(html).toMatch(/class="btn" href="[^"]+"/);
      // every internal link of a Russian page stays Russian — except the switch to English
      if (lang === 'ru') for (const m of html.matchAll(/<a [^>]*>/g)) {
        const href = /href="(\/[^"]*)"/.exec(m[0])?.[1];
        if (href && !m[0].includes('hreflang="en"')) expect(href, `${slug}: ${href}`).toMatch(/lang=ru/);
      }
    }
  });

  it('real screenshots, with size and a description', () => {
    for (const { html } of pages) {
      const imgs = [...html.matchAll(/<img src="\/shots\/[^"]+" width="(\d+)" height="(\d+)" alt="([^"]+)"/g)];
      expect(imgs.length).toBeGreaterThan(0);
      for (const [, w, h, alt] of imgs) { expect(Number(w)).toBeGreaterThan(300); expect(Number(h)).toBeGreaterThan(200); expect(alt.length).toBeGreaterThan(10); }
    }
  });

  it('Russian pages are in Russian', () => {
    for (const { slug, lang } of pages) if (lang === 'ru') {
      const p = PAGES[slug].ru;
      for (const t of [p.title, p.description, p.h1, p.lead]) expect(t).toMatch(/[а-я]/i);
    }
  });

  it('the rewrites serve every page, Russian first', () => {
    const v = JSON.parse(readFileSync('vercel.json', 'utf8'));
    const [ru, en] = v.rewrites;
    for (const slug of SLUGS as string[]) { expect(ru.source).toContain(slug); expect(en.source).toContain(slug); }
    expect(ru).toMatchObject({ has: [{ type: 'query', key: 'lang', value: 'ru' }], destination: '/pages/ru/$1.html' });
    expect(en.destination).toBe('/pages/en/$1.html');
  });
});
