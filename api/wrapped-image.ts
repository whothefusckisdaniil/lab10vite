import { env } from './_lib/env.js';
import { renderWrappedPng } from './_lib/wrappedCard.js';
import { decodeShare, shareTexts } from './_lib/wrappedShare.js';
import { loadHeroes } from './wrapped.js';

const RENDERS = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/videos/dota_react/heroes/renders/';

/** The preview image of a shared Wrapped (1200×630 PNG) from the link's numbers; the site's own image when it cannot be drawn. */
export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const summary = decodeShare(url.searchParams.get('c'));
  const lang = url.searchParams.get('lang') === 'ru' ? 'ru' : 'en';
  const fallback = () => Response.redirect(`${env.siteUrl()}/og-image.png?v=3`, 302);
  if (!summary) return fallback();
  try {
    const hero = (await loadHeroes(url.origin)).find((x) => x.id === summary.heroId);
    if (!hero) return fallback();
    const png = await renderWrappedPng({
      heroName: hero.name,
      render: `${RENDERS}${hero.key.replace('npc_dota_hero_', '')}.png`,
      portrait: hero.img,
      card: shareTexts(summary, hero.name, lang).card,
    });
    return new Response(png as unknown as BodyInit, {
      status: 200,
      headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400, s-maxage=604800, immutable' },
    });
  } catch {
    return fallback();
  }
}
