import { loadPreview, readQuery, withMomentHead } from './_lib/moment.js';
import { wrappedPage } from './_lib/wrappedPage.js';
import { tierPage } from './_lib/tierlist.js';
import { logError } from './_lib/log.js';

/**
 * A shared moment link opened by a link-preview bot (Discord, Telegram, X,
 * WhatsApp, …; vercel.json routes them here by User-Agent): the app's page
 * with this moment's title, description and card image in the head.
 * Anything missing or failing: the plain page, as people get it.
 *
 * No `Vary: User-Agent` needed: Vercel's edge caches by the rewrite's
 * destination, so this response and the static page people get never share
 * a cache entry (checked live, both orders, Dec 2026).
 */
export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  // a shared Wrapped (same function: the Hobby plan allows 12)
  if (url.searchParams.get('kind') === 'wrapped') return wrappedPage(req);
  // a shared tier list of the meta page (/heroes?tl=…)
  if (url.searchParams.get('kind') === 'tierlist') return tierPage(req);
  const q = readQuery(url);
  // the page and the moment at the same time: the slower of the two, not their sum
  let page: string, r: Awaited<ReturnType<typeof loadPreview>> | null;
  try {
    [page, r] = await Promise.all([
      fetch(`${url.origin}/${q?.lang === 'ru' || url.searchParams.get('lang') === 'ru' ? 'ru' : 'en'}.html`, { signal: AbortSignal.timeout(4000) }).then((p) => p.text()),
      q ? loadPreview(q, url.origin).catch(async (e) => { await logError('moment preview', e, req); return null; }) : null,
    ]);
  } catch (e) {
    // not even the app's own page: the bot tries again later
    await logError('moment page', e, req);
    return new Response('', { status: 503, headers: { 'Retry-After': '60', 'Cache-Control': 'no-store' } });
  }
  let html = page;
  let cache = 'public, max-age=0, s-maxage=300';
  if (q && r?.preview) {
    try {
      html = withMomentHead(html, r.preview, q);
      // a parsed match does not change: keep it a day at the edge
      if (r.parsed) cache = 'public, max-age=0, s-maxage=86400, stale-while-revalidate=604800';
    } catch (e) { await logError('moment head', e, req); /* the plain page */ }
  }
  return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': cache } });
}
