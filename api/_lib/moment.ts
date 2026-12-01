import { momentPreview, type MomentPreview } from '../_gen/moment-preview.js';
import { env } from './env.js';

/**
 * Shared moment links for link previews. Only preview bots are routed here
 * (vercel.json, by User-Agent): people always get the static app, so this
 * can never break a link for a person. Everything here falls back to the
 * plain page / the site's image.
 */
export type Lang = 'en' | 'ru';
export interface MomentQuery { match: number; event: string; lang: Lang }

const EVENT = /^(fight|roshan|push|swing)-(-?\d{1,5})$|^death-(-?\d{1,5})-(\d)$/;

export function readQuery(url: URL): MomentQuery | null {
  const match = url.searchParams.get('match') ?? '';
  const event = url.searchParams.get('event') ?? '';
  if (!/^\d{6,12}$/.test(match) || !EVENT.test(event)) return null;
  return { match: Number(match), event, lang: url.searchParams.get('lang') === 'ru' ? 'ru' : 'en' };
}

/** The address people share and open: the app on Moments with this moment. */
export const momentUrl = (q: MomentQuery) =>
  `${env.siteUrl()}${q.lang === 'ru' ? '/ru/' : '/'}?${new URLSearchParams({ match: String(q.match), view: 'moments', event: q.event })}`;

export const imageUrl = (q: MomentQuery) =>
  `${env.siteUrl()}/api/moment-image?${new URLSearchParams({ match: String(q.match), event: q.event, lang: q.lang })}`;

let heroes: Promise<unknown[]> | null = null;

/** The match from OpenDota, the moment from the app's own engine; null when the match or the moment is not there. */
export async function loadPreview(q: MomentQuery, origin: string): Promise<{ preview: MomentPreview | null; parsed: boolean } | null> {
  heroes ??= fetch(`${origin}/data/heroes.json`, { signal: AbortSignal.timeout(4000) }).then((r) => (r.ok ? r.json() : Promise.reject(new Error('heroes'))));
  heroes.catch(() => { heroes = null; });
  const [list, raw] = await Promise.all([
    heroes,
    fetch(`https://api.opendota.com/api/matches/${q.match}`, { signal: AbortSignal.timeout(6000) }).then((r) => (r.ok ? r.json() : null)),
  ]);
  if (!raw || !Array.isArray(raw.players) || !raw.players.length) return null;
  const parsed = typeof raw.version === 'number' && raw.version > 0;
  return { preview: momentPreview(raw, list as never, q.event, q.lang), parsed };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The app's page with this moment's title, description, link and image in the head. */
export function withMomentHead(html: string, p: MomentPreview, q: MomentQuery): string {
  const title = esc(p.pageTitle);
  const desc = esc(p.description);
  const set = (re: RegExp, value: string) => { html = html.replace(re, (tag) => tag.replace(/content="[^"]*"/, `content="${value}"`)); };
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`);
  set(/<meta name="description"[^>]*>/, desc);
  set(/<meta property="og:title"[^>]*>/, title);
  set(/<meta property="og:description"[^>]*>/, desc);
  set(/<meta property="og:url"[^>]*>/, esc(momentUrl(q)));
  set(/<meta property="og:image"[^>]*>/, esc(imageUrl(q)));
  set(/<meta property="og:image:alt"[^>]*>/, title);
  set(/<meta name="twitter:title"[^>]*>/, title);
  set(/<meta name="twitter:description"[^>]*>/, desc);
  set(/<meta name="twitter:image"[^>]*>/, esc(imageUrl(q)));
  // a moment is not a page of its own for search engines
  return html.replace('</head>', '    <meta name="robots" content="noindex" />\n  </head>');
}
