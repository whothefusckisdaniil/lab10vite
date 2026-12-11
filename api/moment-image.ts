import { loadPreview, readQuery } from './_lib/moment.js';
import { renderMomentPng } from './_lib/momentCard.js';
import { env } from './_lib/env.js';
import { wrappedImage } from './_lib/wrappedImage.js';
import { heroRender } from './_lib/heroRender.js';

/** The card image of a shared moment (1200×630 PNG); the site's own image when the moment cannot be drawn. */
export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  // a shared Wrapped's card (same function: the Hobby plan allows 12)
  if (url.searchParams.get('kind') === 'wrapped') return wrappedImage(req);
  // a hero's 3D render from our origin, for the Wrapped poster's canvas
  if (url.searchParams.get('kind') === 'render') return heroRender(req);
  const q = readQuery(url);
  const fallback = () => Response.redirect(`${env.siteUrl()}/og-image.png?v=3`, 302);
  if (!q) return fallback();
  try {
    const r = await loadPreview(q, url.origin);
    if (!r?.preview) return fallback();
    const png = await renderMomentPng(r.preview);
    return new Response(png as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': r.parsed ? 'public, max-age=86400, s-maxage=604800, immutable' : 'public, max-age=300, s-maxage=600',
      },
    });
  } catch {
    return fallback();
  }
}
