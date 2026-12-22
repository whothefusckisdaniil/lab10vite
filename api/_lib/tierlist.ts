import { logError } from './log.js';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-wasm';
import { env } from './env.js';
import { portraits, setup } from './momentCard.js';
import { loadHeroes } from './wrappedPage.js';

/**
 * A shared tier list (/heroes?tl=…, made by public/pages/tierlist.mjs) opened
 * by a link-preview bot: vercel.json sends only bots with a `tl` to
 * api/moment?kind=tierlist (the page) and api/moment-image?kind=tierlist (the
 * picture) — the same two functions as moments and Wrapped (the Hobby plan
 * allows 12). People always get the static page. A broken `tl`: the plain page.
 */

export const TIERS = ['S', 'A', 'B', 'C', 'D'] as const;
export type Tiers = Record<(typeof TIERS)[number], number[]>;
type Lang = 'en' | 'ru';

/** The link's list (the same format as encodeTiers in public/pages/tierlist.mjs), or null. */
export function decodeTiers(s: string | null): Tiers | null {
  return decodeLink(s)?.tiers ?? null;
}

/** The list and whether someone made it (version 1) or it is the meta untouched (version 2). */
export function decodeLink(s: string | null): { tiers: Tiers; mine: boolean } | null {
  try {
    if (typeof s !== 'string' || !/^[A-Za-z0-9_-]{2,1200}$/.test(s)) return null;
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
    let i = 0;
    const get = () => {
      let n = 0, k = 0, b: number;
      do { if (i >= bin.length || k > 21) throw new Error('short'); b = bin.charCodeAt(i++); n |= (b & 127) << k; k += 7; } while (b & 128);
      return n;
    };
    const v = get();
    if (v !== 1 && v !== 2) return null;
    const seen = new Set<number>();
    const out = {} as Tiers;
    for (const t of TIERS) {
      const n = get();
      if (n > 400) return null;
      out[t] = [];
      for (let j = 0; j < n; j++) { const id = get(); if (!seen.has(id)) { seen.add(id); out[t].push(id); } }
    }
    return i === bin.length ? { tiers: out, mine: v === 1 } : null;
  } catch {
    return null;
  }
}

const RANK = {
  en: { all: 'All ranks', herald: 'Herald–Guardian', crusader: 'Crusader–Archon', legend: 'Legend–Ancient', divine: 'Divine–Immortal' },
  ru: { all: 'Все ранги', herald: 'Рекрут–Страж', crusader: 'Рыцарь–Герой', legend: 'Легенда–Властелин', divine: 'Божество–Титан' },
} as const;
const POS = {
  en: { all: 'All roles', 1: 'Carry', 2: 'Mid', 3: 'Offlane', 4: 'Soft support', 5: 'Hard support' },
  ru: { all: 'Все роли', 1: 'Керри', 2: 'Мид', 3: 'Оффлейн', 4: 'Поз. 4', 5: 'Поз. 5' },
} as const;

export interface TierQuery { tl: string; tiers: Tiers; mine: boolean; rank: keyof typeof RANK.en; pos: keyof typeof POS.en; lang: Lang }

export function readTierQuery(url: URL): TierQuery | null {
  const tl = url.searchParams.get('tl') ?? '';
  const link = decodeLink(tl);
  if (!link || TIERS.every((t) => !link.tiers[t].length)) return null;
  const { tiers, mine } = link;
  const r = url.searchParams.get('rank') ?? 'all';
  const p = url.searchParams.get('pos') ?? 'all';
  return {
    tl,
    tiers,
    mine,
    rank: (r in RANK.en ? r : 'all') as TierQuery['rank'],
    pos: (/^[1-5]$/.test(p) ? Number(p) : 'all') as TierQuery['pos'],
    lang: url.searchParams.get('lang') === 'ru' ? 'ru' : 'en',
  };
}

const params = (q: TierQuery, extra: Record<string, string> = {}) => {
  const p = new URLSearchParams(extra);
  if (q.rank !== 'all') p.set('rank', q.rank);
  if (q.pos !== 'all') p.set('pos', String(q.pos));
  p.set('tl', q.tl);
  return p;
};
export const tierUrl = (q: TierQuery) => `${env.siteUrl()}${q.lang === 'ru' ? '/ru/heroes' : '/heroes'}?${params(q)}`;
export const tierImageUrl = (q: TierQuery) => `${env.siteUrl()}/api/moment-image?${params(q, { kind: 'tierlist', lang: q.lang })}`;
/** "My tier list" for a list someone made, "Tier list" for the meta shared as it is. */
export const headText = (q: TierQuery) =>
  q.lang === 'ru' ? (q.mine ? 'Мой тир-лист Dota 2' : 'Тир-лист Dota 2') : q.mine ? 'My Dota 2 tier list' : 'Dota 2 tier list';
export const viewText = (q: TierQuery) => `${RANK[q.lang][q.rank]} · ${POS[q.lang][q.pos]}`;

/** The preview's words: S's heroes by name. */
export function tierTexts(q: TierQuery, nameOf: (id: number) => string | undefined) {
  const ru = q.lang === 'ru';
  const top = q.tiers.S.map(nameOf).filter((x): x is string => !!x);
  const shown = top.slice(0, 4).join(', ');
  const more = top.length > 4 ? (ru ? ` и ещё ${top.length - 4}` : ` +${top.length - 4} more`) : '';
  const title = `${headText(q)} · ${viewText(q)}`;
  const description = top.length
    ? ru ? `В S-тире: ${shown}${more}. Посмотри весь тир-лист и собери свой на LastPick.` : `S tier: ${shown}${more}. See the whole tier list and make yours on LastPick.`
    : ru ? 'Посмотри тир-лист и собери свой на LastPick.' : 'See the tier list and make yours on LastPick.';
  return { title, description };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function withTierHead(html: string, q: TierQuery, nameOf: (id: number) => string | undefined): string {
  const t = tierTexts(q, nameOf);
  const title = esc(t.title), desc = esc(t.description), image = esc(tierImageUrl(q));
  const set = (re: RegExp, value: string) => { html = html.replace(re, (tag) => tag.replace(/content="[^"]*"/, `content="${value}"`)); };
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`);
  set(/<meta name="description"[^>]*>/, desc);
  set(/<meta property="og:title"[^>]*>/, title);
  set(/<meta property="og:description"[^>]*>/, desc);
  set(/<meta property="og:url"[^>]*>/, esc(tierUrl(q)));
  set(/<meta property="og:image"[^>]*>/, image);
  set(/<meta property="og:image:alt"[^>]*>/, title);
  set(/<meta name="twitter:title"[^>]*>/, title);
  set(/<meta name="twitter:description"[^>]*>/, desc);
  set(/<meta name="twitter:image"[^>]*>/, image);
  html = html.replace(/<meta property="og:image:(width|height)"[^>]*>\s*/g, '');
  return html.replace('</head>', '<meta property="og:image:width" content="1200" />\n<meta property="og:image:height" content="630" />\n</head>');
}

/** api/moment?kind=tierlist — the meta page with this list's title, description and picture in the head. */
export async function tierPage(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const q = readTierQuery(url);
  const lang = q?.lang ?? (url.searchParams.get('lang') === 'ru' ? 'ru' : 'en');
  const [page, list] = await Promise.all([
    fetch(`${url.origin}/pages/${lang}/heroes.html`, { signal: AbortSignal.timeout(4000) }).then((p) => p.text()),
    q ? loadHeroes(url.origin).catch(async (e) => { await logError('tierlist heroes', e, req); return null; }) : null,
  ]);
  let html = page;
  if (q && list) {
    const names = new Map(list.map((h) => [h.id, h.name]));
    try { html = withTierHead(html, q, (id) => names.get(id)); } catch (e) { await logError('tierlist head', e, req); /* the plain page */ }
  }
  // the list is in the address: the same address is always the same page
  return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=86400' } });
}

/* ------------------------------------------------------------------ */
/* The picture                                                         */
/* ------------------------------------------------------------------ */

type Node = { type: string; props: Record<string, unknown> };
const h = (type: string, style: Record<string, unknown>, ...children: unknown[]): Node =>
  ({ type, props: { style: { display: 'flex', ...style }, children: children.length === 1 ? children[0] : children } });
const COLORS: Record<string, string> = { S: '#FFB43A', A: '#3DDC97', B: '#6FB7FF', C: '#8A94A6', D: '#FF7A7A' };
const W = 1200, H = 630, PAD = 48, HEAD = 150, LABEL = 64, GAP = 4, ROW_GAP = 8, ROW_PAD = 6;

/**
 * The icon size: the largest whole multiple of the 32-px pixel icon (or 24)
 * at which every row fits under the title. Returns the size and icons per line.
 */
export function fitIcons(counts: number[]): { size: number; per: number } {
  for (const size of [64, 48, 40, 32, 24]) {
    const per = Math.max(1, Math.floor((W - PAD * 2 - LABEL - ROW_PAD * 2 + GAP) / (size + GAP)));
    const rows = counts.map((n) => { const lines = Math.max(1, Math.ceil(n / per)); return lines * size + (lines - 1) * GAP + ROW_PAD * 2; });
    const total = rows.reduce((a, x) => a + x, 0) + ROW_GAP * (counts.length - 1);
    if (total <= H - PAD * 2 - HEAD) return { size, per };
  }
  return { size: 24, per: Math.floor((W - PAD * 2 - LABEL - ROW_PAD * 2 + GAP) / (24 + GAP)) };
}

/** The pixel icons (public/heroes/icons, bundled with the function; the site as a fallback) as data URLs. */
async function icons(keys: string[], origin: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const fs = (await import('node:fs/promises' as string)) as { readFile: (u: URL) => Promise<Uint8Array> };
  const missing: string[] = [];
  await Promise.all(keys.map(async (k) => {
    for (const u of [new URL(`../../public/heroes/icons/${k}.png`, import.meta.url), new URL(`file:///var/task/public/heroes/icons/${k}.png`)]) {
      try {
        const b = await fs.readFile(u);
        let s = '';
        for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
        out.set(k, `data:image/png;base64,${btoa(s)}`);
        return;
      } catch { /* the next place */ }
    }
    missing.push(k);
  }));
  if (missing.length) {
    const got = await portraits(missing.map((k) => `${origin}/heroes/icons/${k}.png`));
    for (const k of missing) { const d = got.get(`${origin}/heroes/icons/${k}.png`); if (d) out.set(k, d); }
  }
  return out;
}

/** api/moment-image?kind=tierlist — the list as a 1200×630 PNG; the site's own image when it cannot be drawn. */
export async function tierImage(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const q = readTierQuery(url);
  const fallback = () => Response.redirect(`${env.siteUrl()}/og-image.png?v=3`, 302);
  if (!q) return fallback();
  try {
    const [list, meta] = await Promise.all([
      loadHeroes(url.origin),
      fetch(`${url.origin}/data/meta.json`, { signal: AbortSignal.timeout(3000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null) as Promise<{ latestPatch?: string } | null>,
    ]);
    const keyOf = new Map(list.map((x) => [x.id, x.key.replace('npc_dota_hero_', '')]));
    const tiers = Object.fromEntries(TIERS.map((t) => [t, q.tiers[t].filter((id) => keyOf.has(id))])) as Tiers;
    const pics = await icons(TIERS.flatMap((t) => tiers[t].map((id) => keyOf.get(id)!)), url.origin);
    const png = await renderTierPng(q, tiers, (id) => pics.get(keyOf.get(id)!), meta?.latestPatch ?? null);
    return new Response(png as unknown as BodyInit, {
      status: 200,
      headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400, s-maxage=604800, immutable' },
    });
  } catch (e) {
    await logError('tierlist image', e, req);
    return fallback();
  }
}

/** A pixel icon (data URL) enlarged to `size` by whole squares: resvg draws it with image-rendering optimizeSpeed (nearest neighbour). */
function pixelUp(src: string, size: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${size}" height="${size}"><image width="${size}" height="${size}" image-rendering="optimizeSpeed" xlink:href="${src}"/></svg>`;
  const png = new Resvg(svg).render().asPng();
  let s = '';
  for (let i = 0; i < png.length; i += 0x8000) s += String.fromCharCode(...png.subarray(i, i + 0x8000));
  return `data:image/png;base64,${btoa(s)}`;
}

export async function renderTierPng(q: TierQuery, tiers: Tiers, pic: (id: number) => string | undefined, patch: string | null): Promise<Uint8Array> {
  const fonts = await setup();
  const ru = q.lang === 'ru';
  const { size } = fitIcons(TIERS.map((t) => tiers[t].length));
  // each icon pixel a square: scaled up first without smoothing, then placed at its own size
  const big = new Map<number, string>();
  for (const t of TIERS) for (const id of tiers[t]) { const src = pic(id); if (src) big.set(id, pixelUp(src, size)); }
  const icon = (id: number, c: string): Node => {
    const src = big.get(id);
    return h('div', { width: size, height: size, borderRadius: 6, background: '#0A0B10', border: `1px solid ${c}55`, overflow: 'hidden' },
      src ? { type: 'img', props: { src, width: size, height: size, style: { width: size, height: size } } } : h('div', {}));
  };
  const row = (t: string) => {
    const c = COLORS[t];
    const ids = tiers[t as keyof Tiers];
    return h('div', { alignItems: 'stretch', borderRadius: 12, background: '#11151C', border: `1px solid ${c}44` },
      h('div', { width: LABEL, flexShrink: 0, alignItems: 'center', justifyContent: 'center', borderRadius: '11px 0 0 11px', background: c, color: '#0B0E12', fontFamily: 'Unbounded', fontSize: 32, fontWeight: 700 }, t),
      h('div', { flexWrap: 'wrap', gap: GAP, padding: ROW_PAD, width: W - PAD * 2 - LABEL - 2, minHeight: size + ROW_PAD * 2, alignContent: 'center' },
        ...(ids.length ? ids.map((id) => icon(id, c)) : [h('div', { color: '#4A5468', fontSize: 22, fontWeight: 700, paddingLeft: 8 }, '—')])));
  };
  const tree = h('div', {
    position: 'relative', width: W, height: H, background: '#090B0F', color: '#E8ECF2', fontFamily: 'Inter',
    backgroundImage: 'radial-gradient(circle at 12% 0%, rgba(255,180,58,0.18), rgba(255,180,58,0) 55%)',
  },
  h('div', { position: 'absolute', left: PAD, top: PAD, width: W - PAD * 2, height: H - PAD * 2, flexDirection: 'column' },
  h('div', { height: HEAD, flexDirection: 'column', justifyContent: 'flex-start' },
    h('div', { alignItems: 'center', gap: 12 },
      h('div', { width: 22, height: 22, background: '#FFB43A', borderRadius: 5, transform: 'rotate(45deg)' }),
      h('div', { fontFamily: 'Unbounded', fontSize: 24, fontWeight: 700 }, h('span', { color: '#F2F5FA' }, 'LAST'), h('span', { color: '#FFB43A' }, 'PICK')),
      h('div', { marginLeft: 'auto', fontSize: 20, fontWeight: 700, color: '#FFB43A' }, ru ? 'Собери свой → lastpick.pro' : 'Make yours → lastpick.pro')),
    h('div', { marginTop: 22, fontFamily: 'Unbounded', fontSize: 40, fontWeight: 700 }, headText(q)),
    h('div', { marginTop: 8, fontSize: 22, fontWeight: 500, color: '#8A94A6' }, `${viewText(q)}${patch ? ` · ${patch}` : ''}`)),
  h('div', { flexDirection: 'column', gap: ROW_GAP }, ...TIERS.map(row))),
  );
  const svg = await satori(tree as never, { width: W, height: H, fonts });
  return new Resvg(svg, { fitTo: { mode: 'width', value: W } }).render().asPng();
}
