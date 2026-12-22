import { logError } from './log.js';
import { env } from './env.js';
import { decodeShare, readPlayer, shareTexts, type Lang, type ShareSummary } from './wrappedShare.js';

/**
 * A shared Wrapped link opened by a link-preview bot (Telegram, VK, Discord…;
 * vercel.json routes only bots to api/moment?kind=wrapped, by User-Agent): the app's page with the
 * player's year in the title, description and card image. People always get
 * the static app. A link without a valid `c` code: the plain page.
 */

interface HeroLite { id: number; key: string; name: string; img: string }
let heroes: Promise<HeroLite[]> | null = null;

export function loadHeroes(origin: string): Promise<HeroLite[]> {
  heroes ??= fetch(`${origin}/data/heroes.json`, { signal: AbortSignal.timeout(4000) }).then((r) => (r.ok ? r.json() : Promise.reject(new Error('heroes'))));
  heroes.catch(() => { heroes = null; });
  return heroes;
}

export interface WrappedQuery { player: number; code: string; summary: ShareSummary; lang: Lang }

export function readWrappedQuery(url: URL): WrappedQuery | null {
  const player = readPlayer(url.searchParams.get('player'));
  const code = url.searchParams.get('c') ?? '';
  const summary = decodeShare(code);
  if (player == null || !summary) return null;
  return { player, code, summary, lang: url.searchParams.get('lang') === 'ru' ? 'ru' : 'en' };
}

const path = (lang: Lang) => (lang === 'ru' ? '/ru/wrapped' : '/wrapped');
export const wrappedUrl = (q: WrappedQuery) => `${env.siteUrl()}${path(q.lang)}?${new URLSearchParams({ player: String(q.player), c: q.code })}`;
export const wrappedImageUrl = (q: WrappedQuery) => `${env.siteUrl()}/api/moment-image?${new URLSearchParams({ kind: 'wrapped', c: q.code, lang: q.lang })}`;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function withWrappedHead(html: string, q: WrappedQuery, heroName: string): string {
  const t = shareTexts(q.summary, heroName, q.lang);
  const title = esc(t.title), desc = esc(t.description), image = esc(wrappedImageUrl(q));
  const set = (re: RegExp, value: string) => { html = html.replace(re, (tag) => tag.replace(/content="[^"]*"/, `content="${value}"`)); };
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`);
  set(/<meta name="description"[^>]*>/, desc);
  set(/<meta property="og:title"[^>]*>/, title);
  set(/<meta property="og:description"[^>]*>/, desc);
  set(/<meta property="og:url"[^>]*>/, esc(wrappedUrl(q)));
  set(/<meta property="og:image"[^>]*>/, image);
  set(/<meta property="og:image:alt"[^>]*>/, title);
  set(/<meta name="twitter:title"[^>]*>/, title);
  set(/<meta name="twitter:description"[^>]*>/, desc);
  set(/<meta name="twitter:image"[^>]*>/, image);
  // VK and Telegram read the size to lay out a big card
  html = html.replace(/<meta property="og:image:(width|height)"[^>]*>\s*/g, '');
  return html.replace('</head>', '    <meta property="og:image:width" content="1200" />\n    <meta property="og:image:height" content="630" />\n  </head>');
}

/** The page for a bot (api/moment.ts with ?kind=wrapped: one function serves both previews — the Hobby plan allows 12). */
export async function wrappedPage(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const q = readWrappedQuery(url);
  const lang = q?.lang ?? (url.searchParams.get('lang') === 'ru' ? 'ru' : 'en');
  const [page, list] = await Promise.all([
    fetch(`${url.origin}/${lang}.html`, { signal: AbortSignal.timeout(4000) }).then((p) => p.text()),
    q ? loadHeroes(url.origin).catch(async (e) => { await logError('wrapped heroes', e, req); return null; }) : null,
  ]);
  let html = page;
  const hero = q && list?.find((x) => x.id === q.summary.heroId);
  if (q && hero) {
    try { html = withWrappedHead(html, q, hero.name); } catch (e) { await logError('wrapped head', e, req); /* the plain page */ }
  }
  // the numbers are in the address: the same address is always the same page
  return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=86400' } });
}
