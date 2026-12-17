#!/usr/bin/env node
/**
 * Two static entry pages after `vite build`: dist/en.html and dist/ru.html.
 *
 * The site is one app, but search engines (Yandex especially) read the HTML
 * before any JavaScript: the Russian version needs its own <head> — title,
 * description, canonical, hreflang, Open Graph locale, JSON-LD — and its own
 * crawlable text (H1, a paragraph, links) inside #root, which React replaces
 * when it starts. The Russian page is `/ru/` (each language has its own
 * address); vercel.json serves ru.html there and en.html at the root.
 * dist/index.html is removed so the rewrite is never bypassed by the file.
 */
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { notFoundPage, renderLegal, renderPage, sitemapFiles } from './seo/render.mjs';
import { LEGAL_SLUGS } from './seo/legal.mjs';
import { SLUGS } from './seo/content.mjs';
import { heroSlugs, loadHeroData, pairPages, pairSlugs, positionPages, positionSlugs, renderHeroesIndex, renderHeroPage, renderPairPage, renderPositionPage } from './seo/heroes.mjs';
import { renderMethodology } from './seo/methodology.mjs';
import { balaganSlugs, loadBalagan, renderBalaganGuide, renderBalaganHero, renderBalaganHub, renderBalaganRelics, renderBalaganSouvenirs, renderBalaganUpgrades } from './seo/balagan.mjs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SITE = 'https://lastpick.pro';
export const URLS = { en: `${SITE}/`, ru: `${SITE}/ru/` };

export const SEO = {
  en: {
    locale: 'en_US',
    title: 'Dota 2 Counter Picker & Draft Assistant — LastPick',
    description: 'Dota 2 counter picks against the whole enemy team for your role and rank, the draft win chance, the patch meta and your match analysis. Free, no sign-up.',
    h1: 'Dota 2 counter picks against the whole enemy team',
    lead: 'Counterpicks for every role and rank, match analysis with key moments, player comparison and profiles — from fresh public matches.',
    links: [['Meta heroes', '/heroes'], ['Features', '/features'], ['Counter picks', '/counter-picks'], ['Match analysis', '/match-analysis'], ['Match player comparison', '/player-comparison'], ['Player stats', '/player-stats'], ['Midway of Madness guide', '/balagan'], ['Русская версия', '/ru/']],
    heroesTitle: 'Counters, builds and win rate of every hero',
  },
  ru: {
    locale: 'ru_RU',
    title: 'Контрпики Дота 2, мета и анализ матчей — LastPick',
    description: 'Контрпики в Dota 2 против всей вражеской команды, шанс на победу драфта, мета патча и разбор твоих матчей. Бесплатно и без регистрации.',
    h1: 'Контрпики Дота 2 против всей вражеской команды',
    lead: 'Контрпики против всей вражеской команды под твою роль и ранг, шанс на победу драфта, мета патча и разбор матчей — по свежим публичным матчам.',
    links: [['Мета-герои', '/ru/heroes'], ['Возможности', '/ru/features'], ['Контрпики', '/ru/counter-picks'], ['Анализ матча', '/ru/match-analysis'], ['Сравнение игроков матча', '/ru/player-comparison'], ['Статистика игрока', '/ru/player-stats'], ['Балаган безумия', '/ru/balagan'], ['English version', '/']],
    heroesTitle: 'Контрпики, сборки и винрейт каждого героя',
  },
};

const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The SEO part of <head> for one language. */
export function headFor(lang) {
  const s = SEO[lang];
  const other = lang === 'en' ? 'ru' : 'en';
  const ld = [
    { '@context': 'https://schema.org', '@type': 'Organization', '@id': `${SITE}/#org`, name: 'LastPick', url: `${SITE}/`, logo: `${SITE}/icons/apple-touch-icon.png` },
    { '@context': 'https://schema.org', '@type': 'WebSite', publisher: { '@id': `${SITE}/#org` }, name: 'LastPick', url: `${SITE}/`, inLanguage: ['en', 'ru'], description: s.description },
    {
      '@context': 'https://schema.org',
      // a SoftwareApplication that runs in the browser
      '@type': 'WebApplication',
      name: 'LastPick',
      url: URLS[lang],
      description: s.description,
      inLanguage: lang,
      applicationCategory: 'GameApplication',
      operatingSystem: 'Any',
      browserRequirements: 'Requires JavaScript',
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      image: `${SITE}/og-image.png?v=3`,
    },
  ];
  // the fonts of the first screen, fetched with the CSS: the text is painted in them at once, no reflow when they arrive
  const fonts = ['inter-latin', 'unbounded-latin', ...(lang === 'ru' ? ['inter-cyrillic', 'unbounded-cyrillic'] : [])];
  return [
    ...fonts.map((f) => `<link rel="preload" href="/fonts/${f}.woff2" as="font" type="font/woff2" crossorigin />`),
    `<title>${esc(s.title)}</title>`,
    `<meta name="description" content="${esc(s.description)}" />`,
    `<link rel="canonical" href="${URLS[lang]}" />`,
    `<link rel="alternate" hreflang="en" href="${URLS.en}" />`,
    `<link rel="alternate" hreflang="ru" href="${URLS.ru}" />`,
    `<link rel="alternate" hreflang="x-default" href="${URLS.en}" />`,
    `<meta property="og:site_name" content="LastPick" />`,
    `<meta property="og:title" content="${esc(s.title)}" />`,
    `<meta property="og:description" content="${esc(s.description)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:url" content="${URLS[lang]}" />`,
    `<meta property="og:locale" content="${s.locale}" />`,
    `<meta property="og:locale:alternate" content="${SEO[other].locale}" />`,
    `<meta property="og:image" content="${SITE}/og-image.png?v=3" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${esc(s.title)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(s.title)}" />`,
    `<meta name="twitter:description" content="${esc(s.description)}" />`,
    `<meta name="twitter:image" content="${SITE}/og-image.png?v=3" />`,
    ...ld.map((x) => `<script type="application/ld+json">${JSON.stringify(x)}</script>`),
  ].map((l) => `    ${l}`).join('\n');
}

/** What a crawler without JavaScript reads inside #root (the app replaces it). */
export function bodyFor(lang, patch = null, heroes = []) {
  const s = SEO[lang];
  // the meta page's link names the current patch: "Meta 7.42" is what people search for after a patch
  const links = s.links.map(([label, href]) => [href.endsWith('/heroes') && patch ? (lang === 'ru' ? `Мета ${patch}` : `Meta ${patch}`) : label, href]).map(([label, href]) => `<a href="${href}">${esc(label)}</a>`).join('');
  // the same heading as the app's main page (src/App.tsx, styles .seo-shell in src/index.css)
  return `<main class="seo-shell">
        <h1>${esc(s.h1)}</h1>
        <p>${esc(s.lead)}</p>
        <nav>${links}</nav>${heroes.length ? `
        <h2>${esc(s.heroesTitle)}</h2>
        <nav class="seo-heroes">${heroes.map((h) => `<a href="${lang === 'ru' ? '/ru' : ''}/heroes/${h.slug}">${esc(h.name)}</a>`).join('')}</nav>` : ''}
      </main>`;
}

const between = (html, tag, value) => {
  const re = new RegExp(`(<!-- seo:${tag} -->)[\\s\\S]*?(<!-- /seo:${tag} -->)`);
  if (!re.test(html)) throw new Error(`seo:${tag} markers missing in index.html`);
  return html.replace(re, `$1\n${value}\n    $2`);
};

export function pageFor(html, lang, patch = null, heroes = []) {
  let out = html.replace(/<html lang="[^"]*">/, `<html lang="${lang}">`);
  out = between(out, 'head', headFor(lang));
  out = between(out, 'body', `      ${bodyFor(lang, patch, heroes)}`);
  return out;
}

async function main() {
  const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
  const html = await readFile(path.join(dist, 'index.html'), 'utf8');
  const { latestPatch } = JSON.parse(await readFile(path.join(dist, 'data', 'meta.json'), 'utf8'));
  // the hero pages' model: the home page links every hero page (the app itself links none of them before it starts)
  const model = loadHeroData(path.resolve(dist, '..'));
  for (const lang of ['en', 'ru']) await writeFile(path.join(dist, `${lang}.html`), pageFor(html, lang, latestPatch, model.heroes));
  await unlink(path.join(dist, 'index.html'));
  // the public pages about each tool, and the sitemap of everything
  const shots = path.join(dist, 'shots');
  for (const lang of ['en', 'ru']) {
    await mkdir(path.join(dist, 'pages', lang), { recursive: true });
    for (const slug of SLUGS) await writeFile(path.join(dist, 'pages', lang, `${slug}.html`), renderPage(slug, lang, shots));
    for (const slug of LEGAL_SLUGS) await writeFile(path.join(dist, 'pages', lang, `${slug}.html`), renderLegal(slug, lang));
  }
  // the hero pages: the meta of the patch and one page per hero, from the dataset in public/
  for (const lang of ['en', 'ru']) {
    await mkdir(path.join(dist, 'pages', lang, 'heroes'), { recursive: true });
    await writeFile(path.join(dist, 'pages', lang, 'heroes.html'), renderHeroesIndex(model, lang));
    for (const h of model.heroes) await writeFile(path.join(dist, 'pages', lang, 'heroes', `${h.slug}.html`), renderHeroPage(model, h.id, lang));
    for (const k of pairPages(model)) { const [ia, ib] = k.split('-').map(Number); const [x, y] = [model.byId.get(ia), model.byId.get(ib)].sort((u, v) => u.slug.localeCompare(v.slug)); await writeFile(path.join(dist, 'pages', lang, 'heroes', `${x.slug}-vs-${y.slug}.html`), renderPairPage(model, k, lang)); }
    for (const [id, p] of positionPages(model)) await writeFile(path.join(dist, 'pages', lang, 'heroes', `${model.byId.get(id).slug}-pos-${p}.html`), renderPositionPage(model, id, p, lang));
    await writeFile(path.join(dist, 'pages', lang, 'methodology.html'), renderMethodology(lang, { matches: model.matches.ALL, patch: model.patch, generatedAt: model.generatedAt }));
  }
  // the Midway of Madness guide, from the game's files (scripts/balagan)
  const bz = loadBalagan(path.resolve(dist, '..'));
  for (const lang of ['en', 'ru']) {
    await mkdir(path.join(dist, 'pages', lang, 'balagan'), { recursive: true });
    await writeFile(path.join(dist, 'pages', lang, 'balagan.html'), renderBalaganHub(bz, lang));
    await writeFile(path.join(dist, 'pages', lang, 'balagan', 'upgrades.html'), renderBalaganUpgrades(bz, lang));
    await writeFile(path.join(dist, 'pages', lang, 'balagan', 'souvenirs.html'), renderBalaganSouvenirs(bz, lang));
    await writeFile(path.join(dist, 'pages', lang, 'balagan', 'relics.html'), renderBalaganRelics(bz, lang));
    await writeFile(path.join(dist, 'pages', lang, 'balagan', 'guide.html'), renderBalaganGuide(bz, lang));
    for (const h of bz.list) await writeFile(path.join(dist, 'pages', lang, 'balagan', `${h.slug}.html`), renderBalaganHero(bz, h.key, lang));
  }
  const maps = sitemapFiles(['heroes', 'methodology', ...heroSlugs(model), ...positionSlugs(model), ...pairSlugs(model)], String(model.generatedAt).slice(0, 10), balaganSlugs(bz));
  for (const [name, xml] of Object.entries(maps)) await writeFile(path.join(dist, name), xml);
  await writeFile(path.join(dist, '404.html'), notFoundPage());
  console.log(`seo pages: dist/en.html, dist/ru.html, ${(SLUGS.length + LEGAL_SLUGS.length) * 2} public pages, ${(model.heroes.length + 1) * 2} hero pages, ${positionPages(model).length * 2} position pages, ${pairPages(model).size * 2} matchup pages, ${balaganSlugs(bz).length * 2} Midway of Madness pages, sitemap.xml`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main().catch((e) => { console.error(e.message); process.exit(1); });
