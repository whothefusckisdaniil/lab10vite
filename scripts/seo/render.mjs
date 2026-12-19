import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PAGES, SLUGS, UI } from './content.mjs';
import { LEGAL, LEGAL_SLUGS } from './legal.mjs';

/**
 * Static HTML for the public pages — no app code, nothing to run: crawlers
 * and people get the same text instantly. One file per page and language;
 * vercel.json serves /<slug> (English) and /ru/<slug> (Russian).
 */
export const SITE = 'https://lastpick.pro';
/**
 * The stylesheet's address carries a hash of its content: a new version is a
 * new address, so a browser never pairs fresh HTML with a cached old stylesheet.
 */
/**
 * The New Year look (as in the app, src/season): the lights under the header,
 * the `ny` class on <html> for a page's own winter touches, and light snow
 * (not when the visitor turned it off in the app, lp.snow, or asked for less
 * motion). 15 December – 15 January by the visitor's date, ?ny=1 to try any
 * day, ?ny=0 to hide. Adds nothing to the page the rest of the year.
 */
const NY_GARLAND = `<script>(function(){var q=new URLSearchParams(location.search).get('ny'),d=new Date(),m=d.getMonth()+1,a=d.getDate();
if(!(q==='1'||q==='fx'||(q!=='0'&&((m===12&&a>=15)||(m===1&&a<=15)))))return;
var t=document.querySelector('.top');if(!t)return;document.documentElement.classList.add('ny');
var n=24,c=['#FFB43A','#6FB7FF','#3DDC97','#FF6B6B'],p='M0,0',h,k;for(k=0;k<n;k++)p+=' Q'+(k+.5)+',12 '+(k+1)+',0';
h='<div class="ny-garland" aria-hidden="true"><svg viewBox="0 0 '+n+' 10" preserveAspectRatio="none"><path d="'+p+'"/></svg>';
for(k=0;k<n;k++)h+='<i style="left:'+((k+.5)/n*100).toFixed(2)+'%;--c:'+c[k%4]+';--d:'+(k%6)*.35+'s"></i>';
t.insertAdjacentHTML('beforeend',h+'</div>');
try{if(localStorage.getItem('lp.snow')==='off'||matchMedia('(prefers-reduced-motion: reduce)').matches)return;}catch(e){}
var cv=document.createElement('canvas'),x=cv.getContext('2d'),W,H,F=[],L=0;if(!x)return;cv.className='ny-snow';cv.setAttribute('aria-hidden','true');document.body.appendChild(cv);
function mk(top){return{x:Math.random()*W,y:top?-5:Math.random()*H,r:.8+Math.random()*1.9,v:18+Math.random()*34,a:.3+Math.random()*.5,p:Math.random()*6.3};}
function rs(){var r=Math.min(2,devicePixelRatio||1);W=innerWidth;H=innerHeight;cv.width=W*r;cv.height=H*r;x.setTransform(r,0,0,r,0,0);F=[];for(var i=Math.round(Math.min(60,Math.max(20,W/26)));i--;)F.push(mk(0));}
function fr(t){var dt=L?Math.min(.05,(t-L)/1e3):0;L=t;x.clearRect(0,0,W,H);x.fillStyle='#EAF4FF';F.forEach(function(f){f.y+=f.v*dt;f.p+=dt*.8;f.x+=Math.sin(f.p)*12*dt;if(f.y>H+5)Object.assign(f,mk(1));x.globalAlpha=f.a;x.beginPath();x.arc(f.x,f.y,f.r,0,6.283);x.fill();});if(!document.hidden)requestAnimationFrame(fr);else L=0;}
document.addEventListener('visibilitychange',function(){if(!document.hidden){L=0;requestAnimationFrame(fr);}});
rs();addEventListener('resize',rs);requestAnimationFrame(fr);})();</script>`;
const CSS_HREF = `/pages/pages.css?v=${createHash('sha256').update(readFileSync(fileURLToPath(new URL('../../public/pages/pages.css', import.meta.url)))).digest('hex').slice(0, 10)}`;
/** Each language has its own path: /ru/… for Russian, the root for English. */
export const pageUrl = (slug, lang) => `${lang === 'ru' ? '/ru' : ''}/${slug ?? ''}`;
export const absUrl = (slug, lang) => `${SITE}${pageUrl(slug, lang)}`;
/** A link into the app ("/", "/?match", "/?profile"), in the page's language: the app lives at /ru/ for Russian. */
export const appLink = (href, lang) => (lang === 'ru' ? `/ru${href}` : href);

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Width × height of a baseline or progressive JPEG (for <img width height>: no layout shift). */
export function jpegSize(file) {
  const b = readFileSync(file);
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const marker = b[i + 1];
    const len = b.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xc3) return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
    i += 2 + len;
  }
  throw new Error(`no JPEG size: ${file}`);
}

function figure(shot, lang, shotsDir, eager = false) {
  const src = `/shots/${lang}/${shot.file}.jpg`;
  const { width, height } = jpegSize(path.join(shotsDir, lang, `${shot.file}.jpg`));
  return `<figure><img src="${src}" width="${width}" height="${height}" alt="${esc(shot.alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async" /><figcaption>${esc(shot.alt)}</figcaption></figure>`;
}

export function renderPage(slug, lang, shotsDir) {
  const p = PAGES[slug][lang];
  const ui = UI[lang];
  const other = lang === 'en' ? 'ru' : 'en';
  const home = pageUrl(null, lang);

  const ld = [
    { '@context': 'https://schema.org', '@type': 'WebPage', name: p.title, description: p.description, url: absUrl(slug, lang), inLanguage: lang, isPartOf: { '@type': 'WebSite', name: 'LastPick', url: `${SITE}/` } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'LastPick', item: `${SITE}${home}` },
      { '@type': 'ListItem', position: 2, name: ui.nav[slug], item: absUrl(slug, lang) },
    ] },
    ...(p.faq?.length ? [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: p.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }] : []),
  ];

  const sections = p.sections.map((s) => [
    `<section>`,
    `<h2>${esc(s.h)}</h2>`,
    ...(s.p ?? []).map((t) => `<p>${esc(t)}</p>`),
    s.list ? `<ul>${s.list.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '',
    s.shot ? figure(s.shot, lang, shotsDir) : '',
    s.link ? `<p class="more"><a href="${pageUrl(s.link, lang)}">${esc(ui.nav[s.link])} →</a></p>` : '',
    `</section>`,
  ].filter(Boolean).join('\n'));
  const how = p.how ? `<section><h2>${esc(ui.how)}</h2>${p.how.map((t) => `<p>${esc(t)}</p>`).join('')}</section>` : '';
  const steps = p.steps ? `<section><h2>${esc(ui.steps)}</h2><ol>${p.steps.map((t) => `<li>${esc(t)}</li>`).join('')}</ol></section>` : '';
  const faq = p.faq?.length ? `<section><h2>${esc(ui.faq)}</h2><dl class="faq">${p.faq.map(([q, a]) => `<dt>${esc(q)}</dt><dd>${esc(a)}</dd>`).join('')}</dl></section>` : '';
  const related = (p.related ?? SLUGS.filter((s) => s !== slug && s !== 'features')).map((s) =>
    `<a href="${pageUrl(s, lang)}">${esc(PAGES[s][lang].h1)}<span>${esc(PAGES[s][lang].description)}</span></a>`).join('');
  const cta = `<a class="btn" href="${esc(appLink(p.cta.href, lang))}">${esc(p.cta.label)}</a>`;

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.description)}" />
<link rel="canonical" href="${absUrl(slug, lang)}" />
<link rel="alternate" hreflang="en" href="${absUrl(slug, 'en')}" />
<link rel="alternate" hreflang="ru" href="${absUrl(slug, 'ru')}" />
<link rel="alternate" hreflang="x-default" href="${absUrl(slug, 'en')}" />
<meta name="theme-color" content="#090B0F" />
<link rel="icon" href="/favicon.ico" sizes="48x48" />
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
${['inter-latin', 'unbounded-latin', ...(lang === 'ru' ? ['inter-cyrillic', 'unbounded-cyrillic'] : [])].map((f) => `<link rel="preload" href="/fonts/${f}.woff2" as="font" type="font/woff2" crossorigin />`).join('\n')}
<link rel="stylesheet" href="/fonts/fonts.css" />
<link rel="stylesheet" href="${CSS_HREF}" />
<meta property="og:site_name" content="LastPick" />
<meta property="og:type" content="website" />
<meta property="og:title" content="${esc(p.title)}" />
<meta property="og:description" content="${esc(p.description)}" />
<meta property="og:url" content="${absUrl(slug, lang)}" />
<meta property="og:locale" content="${lang === 'ru' ? 'ru_RU' : 'en_US'}" />
<meta property="og:image" content="${SITE}/og/${lang}/${slug}.png" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta property="og:image:alt" content="${esc(p.h1)}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(p.title)}" />
<meta name="twitter:description" content="${esc(p.description)}" />
<meta name="twitter:image" content="${SITE}/og/${lang}/${slug}.png" />
${ld.map((x) => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, '\\u003c')}</script>`).join('\n')}
<script defer src="/_vercel/insights/script.js"></script>
</head>
<body>
${siteHeader(lang, slug, null)}
${NY_GARLAND}
<main class="wrap">
<div class="hero">
<h1>${esc(p.h1)}</h1>
<p class="lead">${esc(p.lead)}</p>
${cta}
</div>
${figure(p.shot, lang, shotsDir, true)}
${sections.join('\n')}
${how}
${steps}
${faq}
<section><h2>${esc(ui.related)}</h2><div class="cards">${related}</div></section>
<div class="cta"><p>${esc(p.h1)}</p>${cta}</div>
</main>
<footer><div class="wrap">
${siteFooterNav(lang)}
<p>${esc(ui.footer)}</p>
</div></footer>
</body>
</html>
`;
}

/** The patch in the header's "Meta 7.42", as in the app's header. */
const PATCH = (() => { try { return JSON.parse(readFileSync(fileURLToPath(new URL('../../public/data/meta.json', import.meta.url)), 'utf8')).latestPatch || ''; } catch { return ''; } })();
const ICONS = {
  draft: '<polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5" /><line x1="13" x2="19" y1="19" y2="13" /><line x1="16" x2="20" y1="16" y2="20" /><line x1="19" x2="21" y1="21" y2="19" /><polyline points="14.5 6.5 18 3 21 3 21 6 17.5 9.5" /><line x1="5" x2="9" y1="14" y2="18" /><line x1="7" x2="4" y1="17" y2="20" /><line x1="3" x2="5" y1="19" y2="21" />',
  meta: '<path d="M4 20h16" /><path d="M6 16V9" /><path d="M12 16V4" /><path d="M18 16v-5" />',
  profile: '<circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" />',
  match: '<path d="M3 3v18h18" /><path d="M7 15l4-4 3 3 6-7" />',
  balagan: '<path d="M2 20 12 5l10 15Z" /><path d="M10 20l2-5 2 5" /><path d="M12 5V2l4 1.5L12 5" />',
};
const HEAD_TEXT = {
  en: { draft: 'Draft', meta: (p) => (p ? `Meta ${p}` : 'Heroes'), metaShort: 'Heroes', profile: 'My profile', match: 'Match analysis', balagan: 'Midway', balaganLong: 'Midway of Madness guide', language: 'Language' },
  ru: { draft: 'Драфт', meta: (p) => (p ? `Мета ${p}` : 'Герои'), metaShort: 'Герои', profile: 'Мой профиль', match: 'Анализ матча', balagan: 'Балаган', balaganLong: 'Балаган безумия — гайд', language: 'Язык' },
};
/**
 * The header of every public page: the app's own header (src/App.tsx) — the
 * logo, Draft, Meta, My profile, Match analysis, the Midway of Madness guide
 * (in the carnival's colours while the event is on), RU / EN — so moving between the app
 * and the meta does not change it. Profile and match open the app. The public
 * pages themselves are linked from the footer (siteFooterNav) and the text.
 * `section` 'heroes' marks Meta as the current page. The "this is me" player's
 * avatar (the app's profile cache) stands in for the profile icon, as in the app.
 */
export function siteHeader(lang, slug, section) {
  const h = HEAD_TEXT[lang], other = lang === 'en' ? 'ru' : 'en', home = pageUrl(null, lang);
  const icon = (k) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k]}</svg>`;
  const btn = (k, href, label, short, on, cls = '') => `<a class="hb${cls}${on ? ' on' : ''}" data-k="${k}" href="${esc(href)}" title="${esc(short)}"${on ? ' aria-current="page"' : ''}>${icon(k)}<span class="l">${esc(label)}</span><span class="sr s">${esc(short)}</span></a>`;
  const langHref = slug === undefined ? pageUrl(null, other) : pageUrl(slug, other);
  return `<header class="top"><div class="wrap">
<a class="logo" href="${home}" aria-label="LastPick"><img class="mark" src="/brand/lastpick-mark-small.svg" alt="" width="26" height="26" /><span class="wm" aria-hidden="true">LAST<b>PICK</b></span></a>
<div class="acts"><nav class="seg" aria-label="LastPick">${btn('draft', home, h.draft, h.draft, false)}${btn('meta', pageUrl('heroes', lang), h.meta(PATCH), h.metaShort, section === 'heroes')}${btn('profile', `${home}?profile`, h.profile, h.profile, false)}${btn('match', `${home}?match`, h.match, h.match, false)}${btn('balagan', pageUrl('balagan', lang), h.balagan, h.balaganLong, String(slug ?? '').startsWith('balagan'), ' carn')}</nav><a class="langsw" href="${langHref}" hreflang="${other}" lang="${other}" aria-label="${esc(h.language)}: ${other === 'ru' ? 'Русский' : 'English'}" title="${other === 'ru' ? 'Русский' : 'English'}"><span${lang === 'ru' ? ' class="cur"' : ''}>RU</span><i aria-hidden="true">/</i><span${lang === 'en' ? ' class="cur"' : ''}>EN</span></a></div>
</div></header>
<script>(function(){var n=document.querySelector('.top .seg');if(!n||!window.matchMedia)return;var calm=matchMedia('(prefers-reduced-motion: reduce)').matches,p=document.createElement('span'),k=0,was=null;p.className='pill';p.setAttribute('aria-hidden','true');n.insertBefore(p,n.firstChild);n.classList.add('has-pill');
function put(el,glide){if(!el){p.style.opacity='0';return;}var l=el.offsetLeft,r=n.clientWidth-el.offsetLeft-el.offsetWidth,d=was==null?0:l>was?1:l<was?-1:0;var a=d===1?420:260,b=d===-1?420:260;p.style.transition=glide&&!calm?'left '+a+'ms cubic-bezier(.34,1.3,.64,1),right '+b+'ms cubic-bezier(.34,1.3,.64,1)':'none';p.style.left=l+'px';p.style.right=r+'px';p.style.opacity='1';p.classList.toggle('carn',el.classList.contains('carn'));if(glide&&d&&!calm){k++;p.className=p.className.replace(/ ?land-\d/g,'')+' land-'+(k%2);}was=l;}
put(n.querySelector('.hb.on'),false);addEventListener('resize',function(){put(n.querySelector('.hb.is-target')||n.querySelector('.hb.on'),false);});if(document.fonts)document.fonts.ready.then(function(){put(n.querySelector('.hb.is-target')||n.querySelector('.hb.on'),false);});
[].forEach.call(n.querySelectorAll('.hb'),function(a){a.addEventListener('click',function(e){if(e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||calm||a.classList.contains('on'))return;e.preventDefault();[].forEach.call(n.querySelectorAll('.hb.is-target'),function(x){x.classList.remove('is-target');});a.classList.add('is-target');n.classList.add('moving');put(a,true);setTimeout(function(){location.href=a.href;},190);});});
addEventListener('pageshow',function(e){if(!e.persisted)return;[].forEach.call(n.querySelectorAll('.hb.is-target'),function(x){x.classList.remove('is-target');});n.classList.remove('moving');put(n.querySelector('.hb.on'),false);});})();</script>
<script>(function(){try{var id=localStorage.getItem('lp.playerId'),c=id&&JSON.parse(localStorage.getItem('lp.players')||'{}')[id],a=c&&c.profile&&c.profile.avatar;if(!a||a.indexOf('https://')!==0)return;var s=document.querySelector('.top .hb[data-k="profile"] svg'),i=document.createElement('img');i.src=a;i.alt='';i.width=20;i.height=20;i.className='ava';i.onerror=function(){i.replaceWith(s)};s.replaceWith(i);}catch(e){}})();</script>`;
}

/** The footer's links: what LastPick can do (every public page), then about and the policies. */
export function siteFooterNav(lang) {
  const t = lang === 'ru' ? { can: 'Что умеет LastPick', about: 'О проекте' } : { can: 'What LastPick can do', about: 'About' };
  return `<div class="fnav"><div><p class="fh">${esc(t.can)}</p><nav>${NAV.map((s) => `<a href="${pageUrl(s, lang)}">${esc(UI[lang].nav[s])}</a>`).join('')}</nav></div>
<div><p class="fh">${esc(t.about)}</p><nav><a href="${pageUrl(null, lang)}">${esc(UI[lang].nav.home)}</a><a href="${pageUrl('methodology', lang)}">${esc(UI[lang].nav.methodology)}</a>${legalLinks(lang)}</nav></div></div>`;
}

/** The header's and the footer's pages: the hero pages first, then the tools. */
export const NAV = ['heroes', 'balagan', ...SLUGS];
/** `current`: the page's own slug (marked), or its section ('heroes' on a hero's page). */
export const headerNav = (lang, current) => NAV.map((s) => `<a href="${pageUrl(s, lang)}"${s === current ? ' aria-current="page"' : ''}>${esc(UI[lang].short[s])}</a>`).join('');
export const footerNav = (lang) => `<a href="${pageUrl(null, lang)}">${esc(UI[lang].nav.home)}</a>${NAV.map((s) => `<a href="${pageUrl(s, lang)}">${esc(UI[lang].nav[s])}</a>`).join('')}<a href="${pageUrl('methodology', lang)}">${esc(UI[lang].nav.methodology)}</a>${legalLinks(lang)}`;

/** Footer links to the privacy policy, terms and contact page. */
export const legalLinks = (lang) => LEGAL_SLUGS.map((s) => `<a href="${pageUrl(s, lang)}">${esc(LEGAL[s][lang].h1)}</a>`).join('');

/** A legal page (privacy, terms, contact): the same frame as the tool pages, text only. */
export function renderLegal(slug, lang) {
  const p = LEGAL[slug][lang];
  const ui = UI[lang];
  const other = lang === 'en' ? 'ru' : 'en';
  const home = pageUrl(null, lang);
  // section texts may hold our own links (mailto, the data page): written by us, not user input
  const body = p.sections.map((s) => [
    `<section>`, `<h2>${esc(s.h)}</h2>`,
    ...(s.p ?? []).map((t) => `<p>${appLinks(t, lang)}</p>`),
    s.list ? `<ul>${s.list.map((t) => `<li>${appLinks(t, lang)}</li>`).join('')}</ul>` : '',
    `</section>`,
  ].filter(Boolean).join('\n')).join('\n');
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.description)}" />
<link rel="canonical" href="${absUrl(slug, lang)}" />
<link rel="alternate" hreflang="en" href="${absUrl(slug, 'en')}" />
<link rel="alternate" hreflang="ru" href="${absUrl(slug, 'ru')}" />
<link rel="alternate" hreflang="x-default" href="${absUrl(slug, 'en')}" />
<meta name="theme-color" content="#090B0F" />
<link rel="icon" href="/favicon.ico" sizes="48x48" />
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<link rel="stylesheet" href="/fonts/fonts.css" />
<link rel="stylesheet" href="${CSS_HREF}" />
<meta property="og:site_name" content="LastPick" />
<meta property="og:title" content="${esc(p.title)}" />
<meta property="og:description" content="${esc(p.description)}" />
<meta property="og:url" content="${absUrl(slug, lang)}" />
<meta property="og:image" content="${SITE}/og-image.png?v=3" />
<script defer src="/_vercel/insights/script.js"></script>
</head>
<body>
${siteHeader(lang, slug, null)}
${NY_GARLAND}
<main class="wrap legal">
<div class="hero">
<h1>${esc(p.h1)}</h1>
<p class="lead">${esc(p.lead)}</p>
</div>
${body}
</main>
<footer><div class="wrap">
${siteFooterNav(lang)}
<p>${esc(ui.footer)}</p>
</div></footer>
</body>
</html>
`;
}

/** Our own links inside legal texts keep the page's language (the data page is the app's ?privacy). */
const appLinks = (html, lang) => (lang === 'ru' ? html.replace('href="/?privacy"', 'href="/ru/?privacy"') : html);

/** sitemap.xml: the home page and every public page, each with its language versions; `extra`: the hero pages (rebuilt with every data refresh). */
/**
 * `lastmod` (the data's date, YYYY-MM-DD) goes on the pages rebuilt from the
 * daily data, so search engines know which of the thousands changed.
 */
export function sitemap(extra = [], lastmod = null, guides = [], only = null) {
  const daily = new Set(extra);
  const guide = new Set(guides);
  const entry = (slug) => ['en', 'ru'].map((lang) => `  <url>
    <loc>${esc(absUrl(slug, lang))}</loc>
    <xhtml:link rel="alternate" hreflang="en" href="${esc(absUrl(slug, 'en'))}" />
    <xhtml:link rel="alternate" hreflang="ru" href="${esc(absUrl(slug, 'ru'))}" />
    <xhtml:link rel="alternate" hreflang="x-default" href="${esc(absUrl(slug, 'en'))}" />
${lastmod && daily.has(slug) ? `    <lastmod>${lastmod}</lastmod>\n` : ''}    <changefreq>${!slug || daily.has(slug) ? 'daily' : LEGAL_SLUGS.includes(slug) ? 'monthly' : 'weekly'}</changefreq>
    <priority>${!slug ? '1.0' : slug === 'heroes' || slug === 'balagan' ? '0.9' : guide.has(slug) ? '0.7' : slug.includes('-vs-') ? '0.5' : daily.has(slug) ? '0.7' : LEGAL_SLUGS.includes(slug) ? '0.3' : '0.8'}</priority>
  </url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${(only ?? [null, ...SLUGS, ...extra, ...guides, ...LEGAL_SLUGS]).map(entry).join('\n')}
</urlset>
`;
}

/**
 * The sitemap split by section (sitemap.xml becomes their index): Search Console
 * and Yandex Webmaster then show how many pages of each kind are indexed.
 * Returns { 'sitemap.xml': index, 'sitemap-<part>.xml': urlset, ... }.
 */
export function sitemapFiles(extra = [], lastmod = null, guides = []) {
  const parts = {
    pages: [null, ...SLUGS, ...extra.filter((s) => !s.startsWith('heroes/')), ...LEGAL_SLUGS],
    heroes: extra.filter((s) => s.startsWith('heroes/') && !s.includes('-vs-')),
    matchups: extra.filter((s) => s.includes('-vs-')),
    balagan: guides,
  };
  const files = {};
  for (const [name, slugs] of Object.entries(parts)) if (slugs.length) files[`sitemap-${name}.xml`] = sitemap(extra, lastmod, guides, slugs);
  files['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${Object.keys(files).map((f) => `  <sitemap>
    <loc>${SITE}/${f}</loc>
${lastmod ? `    <lastmod>${lastmod}</lastmod>\n` : ''}  </sitemap>`).join('\n')}
</sitemapindex>
`;
  return files;
}

/** The page for an address that does not exist: a real 404 (not the app), with the way back. */
export function notFoundPage() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Page not found — LastPick</title>
<meta name="robots" content="noindex" />
<link rel="icon" href="/favicon.ico" sizes="48x48" />
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<link rel="stylesheet" href="/fonts/fonts.css" />
<link rel="stylesheet" href="${CSS_HREF}" />
</head>
<body>
<main class="wrap">
<div class="hero">
<p><a class="logo" href="/"><img src="/brand/lastpick-horizontal.svg" alt="LastPick" width="138" height="30" /></a></p>
<h1>Page not found</h1>
<p class="lead">This address does not exist on LastPick. <span lang="ru">Такой страницы нет.</span></p>
<p><a class="btn" href="/">Open LastPick</a></p>
<p>${NAV.map((s) => `<a href="${pageUrl(s, 'en')}">${esc(UI.en.nav[s])}</a>`).join(' · ')}</p>
<p lang="ru">${NAV.map((s) => `<a href="${pageUrl(s, 'ru')}">${esc(UI.ru.nav[s])}</a>`).join(' · ')}</p>
<p>${legalLinks('en')}</p>
</div>
</main>
</body>
</html>
`;
}

/**
 * The frame of a data page (the hero pages): the same head, header and footer
 * as the tool pages, around a body built elsewhere. `slug` is the page's path
 * without the language ('heroes', 'heroes/pudge'); `section` marks the header
 * link; `extraHead`: page-specific tags (preloads, styles).
 */
export function frame({ lang, slug, section, title, description, ld = [], body, image, imageAlt, extraHead = '', script = '' }) {
  const ui = UI[lang];
  const other = lang === 'en' ? 'ru' : 'en';
  const home = pageUrl(null, lang);
  const img = image ?? `${SITE}/og-image.png?v=3`;
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}" />
<link rel="canonical" href="${absUrl(slug, lang)}" />
<link rel="alternate" hreflang="en" href="${absUrl(slug, 'en')}" />
<link rel="alternate" hreflang="ru" href="${absUrl(slug, 'ru')}" />
<link rel="alternate" hreflang="x-default" href="${absUrl(slug, 'en')}" />
<meta name="theme-color" content="#090B0F" />
<link rel="icon" href="/favicon.ico" sizes="48x48" />
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
${['inter-latin', 'unbounded-latin', ...(lang === 'ru' ? ['inter-cyrillic', 'unbounded-cyrillic'] : [])].map((f) => `<link rel="preload" href="/fonts/${f}.woff2" as="font" type="font/woff2" crossorigin />`).join('\n')}
<link rel="stylesheet" href="/fonts/fonts.css" />
<link rel="stylesheet" href="${CSS_HREF}" />
${extraHead}
<meta property="og:site_name" content="LastPick" />
<meta property="og:type" content="website" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:url" content="${absUrl(slug, lang)}" />
<meta property="og:locale" content="${lang === 'ru' ? 'ru_RU' : 'en_US'}" />
<meta property="og:image" content="${esc(img)}" />
<meta property="og:image:alt" content="${esc(imageAlt ?? title)}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(title)}" />
<meta name="twitter:description" content="${esc(description)}" />
<meta name="twitter:image" content="${esc(img)}" />
${ld.map((x) => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, '\\u003c')}</script>`).join('\n')}
<script defer src="/_vercel/insights/script.js"></script>
</head>
<body>
${siteHeader(lang, slug, section)}
${NY_GARLAND}
${body}
<footer><div class="wrap">
${siteFooterNav(lang)}
<p>${esc(ui.footer)}</p>
</div></footer>
${script}
</body>
</html>
`;
}
