/**
 * A hero's 3D render (Valve's 1440×1440 PNG) served from our own origin: the
 * Steam CDN allows only dota2.com to read it, and the Wrapped poster draws it
 * on a canvas. Hero names only (the render path is fixed), cached at the edge.
 */
const RENDERS = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/videos/dota_react/heroes/renders/';
export const RENDER_NAME = /^[a-z0-9_]{2,40}$/;

export async function heroRender(req: Request, fetcher: typeof fetch = fetch): Promise<Response> {
  const name = new URL(req.url).searchParams.get('hero') ?? '';
  if (!RENDER_NAME.test(name)) return new Response('bad hero', { status: 400 });
  try {
    const r = await fetcher(`${RENDERS}${name}.png`);
    const type = r.headers.get('content-type') ?? '';
    if (!r.ok || !type.startsWith('image/png')) return new Response('not found', { status: 404, headers: { 'Cache-Control': 'public, max-age=300' } });
    return new Response(await r.arrayBuffer(), {
      status: 200,
      headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=604800, s-maxage=2592000, immutable' },
    });
  } catch {
    return new Response('upstream failed', { status: 502 });
  }
}
