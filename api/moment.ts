import { loadPreview, readQuery, withMomentHead } from './_lib/moment.js';

/**
 * A shared moment link opened by a link-preview bot (Discord, Telegram, X,
 * WhatsApp, …; vercel.json routes them here by User-Agent): the app's page
 * with this moment's title, description and card image in the head.
 * Anything missing or failing: the plain page, as people get it.
 */
export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const q = readQuery(url);
  const page = await fetch(`${url.origin}/${q?.lang === 'ru' || url.searchParams.get('lang') === 'ru' ? 'ru' : 'en'}.html`, { signal: AbortSignal.timeout(4000) });
  let html = await page.text();
  let cache = 'public, max-age=0, s-maxage=300';
  if (q) {
    try {
      const r = await loadPreview(q, url.origin);
      if (r?.preview) {
        html = withMomentHead(html, r.preview, q);
        // a parsed match does not change: keep it a day at the edge
        if (r.parsed) cache = 'public, max-age=0, s-maxage=86400, stale-while-revalidate=604800';
      }
    } catch { /* the plain page */ }
  }
  return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': cache } });
}
