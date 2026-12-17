import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain .mjs script
import { pageFor, SEO, URLS } from './seo-pages.mjs';
// @ts-expect-error a plain .mjs script
import { absUrl, notFoundPage, pageUrl, renderLegal, renderPage, sitemap } from './seo/render.mjs';
// @ts-expect-error a plain .mjs script
import { CONTACT, LEGAL, LEGAL_SLUGS } from './seo/legal.mjs';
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
    it(`${lang}: favicon and a 1200 × 630 preview`, () => {
      expect(page).toContain('href="/favicon.ico"');
      expect(page).toContain('og-image.png');
    });
    it(`${lang}: hreflang to both versions and x-default; valid JSON-LD`, () => {
      expect(tag(page, /hreflang="en" href="([^"]+)"/)).toBe(URLS.en);
      expect(tag(page, /hreflang="ru" href="([^"]+)"/)).toBe(URLS.ru);
      expect(tag(page, /hreflang="x-default" href="([^"]+)"/)).toBe(URLS.en);
      const lds = [...page.matchAll(/<script type="application\/ld\+json">([^<]+)<\/script>/g)].map((m) => JSON.parse(m[1]));
      expect(lds.map((x) => x['@type'])).toEqual(['Organization', 'WebSite', 'WebApplication']);
      expect(lds[0]).toMatchObject({ '@id': 'https://lastpick.pro/#org', logo: 'https://lastpick.pro/icons/apple-touch-icon.png' });
      expect(lds[1].publisher).toEqual({ '@id': 'https://lastpick.pro/#org' });
      expect(lds[2]).toMatchObject({ name: 'LastPick', url: URLS[lang], inLanguage: lang, offers: { price: '0' } });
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
  it('each language has its own address: /ru/ gets the Russian page, / the English one; nothing serves index.html', () => {
    const [ru, rest] = vercel.rewrites.slice(-2);
    expect(ru).toEqual({ source: '/ru/', destination: '/ru.html' });
    expect(rest).toEqual({ source: '/', destination: '/en.html' });
    expect(JSON.stringify(vercel.rewrites)).not.toContain('index.html');
    // the language is the path, never a parameter that decides what is served
    const pages = vercel.rewrites.filter((r: { destination: string }) => !r.destination.startsWith('/api/moment'));
    expect(JSON.stringify(pages)).not.toContain('"query"');
  });
  it('shared moment links: only link-preview bots get the server page, the language still from the path', () => {
    const bots = vercel.rewrites.filter((r: { destination: string }) => r.destination.startsWith('/api/moment') && !r.destination.includes('kind=wrapped') && !r.destination.includes('kind=tierlist'));
    expect(bots.map((r: { source: string; destination: string }) => [r.source, r.destination])).toEqual([['/ru/', '/api/moment?lang=ru'], ['/', '/api/moment?lang=en']]);
    for (const r of bots) {
      const ua = r.has.find((x: { key: string }) => x.key === 'user-agent');
      for (const bot of ['Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)', 'TelegramBot (like TwitterBot)', 'WhatsApp/2.23.20.0', 'facebookexternalhit/1.1', 'Twitterbot/1.0']) expect(new RegExp(`^${ua.value}$`).test(bot)).toBe(true);
      // people never: a normal browser gets the static app
      expect(new RegExp(`^${ua.value}$`).test('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36')).toBe(false);
      expect(new RegExp(`^${ua.value}$`).test('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')).toBe(false);
      expect(r.has.filter((x: { type: string }) => x.type === 'query').map((x: { key: string }) => x.key)).toEqual(['match', 'event']);
    }
    // before the app's own rewrites, or they would never be reached
    expect(vercel.rewrites.findIndex((r: { destination: string }) => r.destination === '/en.html')).toBeGreaterThan(1);
  });
  it('shared Wrapped links: only link-preview bots with the numbers code get the server page, before the app', () => {
    const bots = vercel.rewrites.filter((r: { destination: string }) => r.destination.includes('kind=wrapped'));
    expect(bots.map((r: { source: string; destination: string }) => [r.source, r.destination])).toEqual([['/ru/wrapped', '/api/moment?lang=ru&kind=wrapped'], ['/wrapped', '/api/moment?lang=en&kind=wrapped']]);
    for (const r of bots) {
      const ua = r.has.find((x: { key: string }) => x.key === 'user-agent');
      for (const bot of ['TelegramBot (like TwitterBot)', 'vkShare; +http://vk.com/dev/Share', 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)']) expect(new RegExp(`^${ua.value}$`).test(bot)).toBe(true);
      expect(new RegExp(`^${ua.value}$`).test('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')).toBe(false);
      expect(r.has.filter((x: { type: string }) => x.type === 'query').map((x: { key: string }) => x.key)).toEqual(['player', 'c']);
    }
    const at = (dest: string, src: string) => vercel.rewrites.findIndex((r: { source: string; destination: string }) => r.source === src && r.destination === dest);
    expect(at('/api/moment?lang=ru&kind=wrapped', '/ru/wrapped')).toBeLessThan(at('/ru.html', '/ru/wrapped'));
    expect(at('/api/moment?lang=en&kind=wrapped', '/wrapped')).toBeLessThan(at('/en.html', '/wrapped'));
  });
  it('old ?lang=ru links and /en/ go to the right address (301)', () => {
    const r = vercel.redirects as { source: string; has?: { key: string; value: string }[]; destination: string; statusCode: number }[];
    const find = (source: string, lang?: boolean) => r.find((x) => x.source === source && !!x.has?.some((h) => h.key === 'lang') === !!lang);
    expect(find('/', true)).toMatchObject({ destination: '/ru/', statusCode: 301 });
    expect(find('/(features|counter-picks|match-analysis|player-comparison|player-stats|privacy|terms|contact|methodology)', true)).toMatchObject({ destination: '/ru/$1', statusCode: 301 });
    expect(find('/ru')).toMatchObject({ destination: '/ru/', statusCode: 301 });
    expect(find('/en/')).toMatchObject({ destination: '/', statusCode: 301 });
    expect(find('/en/(features|counter-picks|match-analysis|player-comparison|player-stats|privacy|terms|contact|methodology)')).toMatchObject({ destination: '/$1', statusCode: 301 });
  });
  it('no more than 12 functions (Vercel Hobby): every .ts in api/ outside _folders counts, tests too', () => {
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.name.startsWith('_') || e.name.startsWith('.') ? [] : e.isDirectory() ? walk(`${dir}/${e.name}`) : /\.(ts|js|mjs)$/.test(e.name) ? [`${dir}/${e.name}`] : []));
    const fns = walk('api');
    expect(fns.filter((f) => f.includes('.test.')), 'tests belong in api/_tests').toEqual([]);
    expect(fns.length).toBeLessThanOrEqual(12);
    for (const f of Object.keys(vercel.functions ?? {})) expect(fns, `vercel.json functions: ${f}`).toContain(f);
  });
  it('robots.txt allows the site, hides the API and names the sitemap; the sitemap lists both versions', () => {
    const robots = readFileSync('public/robots.txt', 'utf8');
    expect(robots).toMatch(/Allow: \//);
    expect(robots).toMatch(/Disallow: \/api\//);
    expect(robots).toContain('Sitemap: https://lastpick.pro/sitemap.xml');
    const map = sitemap();
    expect(map).toContain(`<loc>${URLS.en}</loc>`);
    expect(map).toContain(`<loc>${URLS.ru}</loc>`);
    expect(URLS.ru).toBe('https://lastpick.pro/ru/');
    expect(map).not.toContain('?lang=');
    for (const slug of SLUGS) for (const lang of ['en', 'ru']) expect(map).toContain(`<loc>${absUrl(slug, lang)}</loc>`);
    expect(map.match(/<loc>/g)).toHaveLength(2 + (SLUGS.length + LEGAL_SLUGS.length) * 2);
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
        if (href && !m[0].includes('hreflang="en"')) expect(href, `${slug}: ${href}`).toMatch(/^\/ru\//);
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
    const [ru, en] = v.rewrites.filter((r: { destination: string }) => r.destination.startsWith('/pages/') && r.destination.endsWith('$1.html'));
    for (const slug of SLUGS as string[]) { expect(ru.source).toContain(slug); expect(en.source).toContain(slug); }
    expect(ru).toMatchObject({ source: expect.stringMatching(/^\/ru\//), destination: '/pages/ru/$1.html' });
    expect(en.destination).toBe('/pages/en/$1.html');
  });
});

describe('previews, icons, 404', () => {
  const pngSize = (file: string) => { const b = readFileSync(file); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; };
  it('every page has its own 1200 × 630 Open Graph card, in its language', () => {
    for (const slug of SLUGS as string[]) for (const lang of ['en', 'ru']) {
      const html = renderPage(slug, lang, 'public/shots') as string;
      expect(html).toContain(`content="https://lastpick.pro/og/${lang}/${slug}.png"`);
      expect(pngSize(`public/og/${lang}/${slug}.png`)).toEqual({ w: 1200, h: 630 });
    }
    expect(pngSize('public/og-image.png')).toEqual({ w: 1200, h: 630 });
  });
  it('favicon.ico is a real icon file (not the app page)', () => {
    const b = readFileSync('public/favicon.ico');
    expect([b.readUInt16LE(0), b.readUInt16LE(2), b.readUInt16LE(4)]).toEqual([0, 1, 3]);
  });
  it('the 404 page is not indexed and leads back', () => {
    const html = notFoundPage() as string;
    expect(html).toContain('<meta name="robots" content="noindex" />');
    for (const slug of SLUGS as string[]) expect(html).toContain(`href="/${slug}"`);
  });
  it('a trailing slash redirects to the page', () => {
    const v = JSON.parse(readFileSync('vercel.json', 'utf8'));
    expect(v.redirects).toContainEqual({ source: '/(features|counter-picks|match-analysis|player-comparison|player-stats|privacy|terms|contact|methodology)/', destination: '/$1', statusCode: 301 });
  });
});

describe('privacy policy, terms, contact', () => {
  const pages = (LEGAL_SLUGS as string[]).flatMap((slug) => (['en', 'ru'] as const).map((lang) => ({ slug, lang, html: renderLegal(slug, lang) as string })));
  it('each: its own title, description and one H1, canonical and hreflang, linked from every page', () => {
    const titles = new Set<string>();
    for (const { slug, lang, html } of pages) {
      expect(html.match(/<h1>/g), `${slug} ${lang}`).toHaveLength(1);
      expect(html).toContain(`<link rel="canonical" href="${absUrl(slug, lang)}" />`);
      expect(html).toContain(`hreflang="ru" href="${absUrl(slug, 'ru')}"`);
      titles.add(LEGAL[slug][lang].title);
      // reachable from the tool pages' footer
      expect(renderPage('features', lang, 'public/shots')).toContain(`href="${pageUrl(slug, lang)}"`);
    }
    expect(titles.size).toBe(pages.length);
  });
  it('the policy says what the code does: the one cookie, browser storage, no analytics storage, deletion and the contact', () => {
    for (const lang of ['en', 'ru'] as const) {
      const html = renderLegal('privacy', lang) as string;
      expect(html).toContain('lp_session');
      expect(html).toContain('180');
      expect(html).toContain(`mailto:${CONTACT}`);
      expect(html).toContain(lang === 'ru' ? 'href="/ru/?privacy"' : 'href="/?privacy"');
      expect(html).toMatch(lang === 'ru' ? /не связан с Valve/ : /not affiliated with or endorsed by Valve/);
      for (const who of ['Vercel', 'Upstash', 'PostHog', 'OpenDota', 'Valve']) expect(html).toContain(who);
    }
  });
  it('terms and contact: independence from Valve, the contact address', () => {
    for (const lang of ['en', 'ru'] as const) {
      expect(renderLegal('terms', lang)).toMatch(/Valve Corporation/);
      expect(renderLegal('contact', lang)).toContain(`mailto:${CONTACT}`);
    }
  });
  it('Russian legal pages are in Russian', () => {
    for (const slug of LEGAL_SLUGS as string[]) for (const k of ['title', 'h1', 'lead'] as const) expect(LEGAL[slug].ru[k]).toMatch(/[а-я]/i);
  });
});

describe('the meta link names the patch', () => {
  it('home crawler links: "Мета 7.42" / "Meta 7.42"', async () => {
    // @ts-expect-error a plain .mjs script
    const { bodyFor } = await import('./seo-pages.mjs');
    expect(bodyFor('ru', '7.42')).toContain('>Мета 7.42</a>');
    expect(bodyFor('en', '7.42')).toContain('>Meta 7.42</a>');
    expect(bodyFor('en')).toContain('>Meta heroes</a>');
  });
  it('the home page links every hero page and the Midway of Madness guide', async () => {
    // @ts-expect-error a plain .mjs script
    const { bodyFor } = await import('./seo-pages.mjs');
    const heroes = [{ name: 'Anti-Mage', slug: 'anti-mage' }, { name: 'Pudge', slug: 'pudge' }];
    expect(bodyFor('ru', '7.42', heroes)).toContain('<a href="/ru/heroes/anti-mage">Anti-Mage</a>');
    expect(bodyFor('en', '7.42', heroes)).toContain('<a href="/heroes/pudge">Pudge</a>');
    expect(bodyFor('ru')).toContain('href="/ru/balagan"');
    expect(bodyFor('en')).toContain('href="/balagan"');
    expect(bodyFor('en')).not.toContain('<h2>');
  });
});
