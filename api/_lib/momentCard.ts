import satori from 'satori';
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import type { MomentPreview } from '../_gen/moment-preview.js';

/**
 * The shared moment's preview image (1200×630 PNG) for link previews:
 * satori lays it out (SVG), resvg draws it. The same look as the card the
 * page downloads — kicker, headline, the line under it, the fight score, both
 * teams (heroes who died in it faded, the ones in it outlined).
 *
 * Fonts (Inter, Unbounded — SIL OFL) and resvg's wasm are files next to the
 * function (vercel.json → functions.includeFiles).
 */
type Node = { type: string; props: Record<string, unknown> };
const h = (type: string, style: Record<string, unknown>, ...children: unknown[]): Node =>
  ({ type, props: { style: { display: 'flex', ...style }, children: children.length === 1 ? children[0] : children } });
const img = (src: string, style: Record<string, unknown>): Node => ({ type: 'img', props: { src, style } });

const C = { bg: '#090B0F', panel: '#11151C', line: '#232B38', ink: '#F2F4F8', muted: '#8A93A3', accent: '#FFB43A', pos: '#3DDC97', neg: '#FF6B6B' };

/** The first of these files that exists (next to this module, or next to the function if it got bundled into one file). */
const readFile = async (...urls: URL[]): Promise<Uint8Array> => {
  const fs = (await import('node:fs/promises' as string)) as { readFile: (u: URL) => Promise<Uint8Array> };
  let last: unknown;
  for (const u of urls) { try { return await fs.readFile(u); } catch (e) { last = e; } }
  throw last;
};
const here = (p: string) => [new URL(`../${p}`, import.meta.url), new URL(`./${p}`, import.meta.url)];

let ready: Promise<{ name: string; data: Uint8Array; weight: 500 | 700 }[]> | null = null;
export function setup() {
  ready ??= (async () => {
    const [wasm, inter5, inter7, unb7] = await Promise.all([
      readFile(...here('../node_modules/@resvg/resvg-wasm/index_bg.wasm'), new URL('file:///var/task/node_modules/@resvg/resvg-wasm/index_bg.wasm')),
      readFile(...here('_fonts/inter-500.ttf')),
      readFile(...here('_fonts/inter-700.ttf')),
      readFile(...here('_fonts/unbounded-700.ttf')),
    ]);
    await initWasm(wasm);
    return [
      { name: 'Inter', data: inter5, weight: 500 as const },
      { name: 'Inter', data: inter7, weight: 700 as const },
      { name: 'Unbounded', data: unb7, weight: 700 as const },
    ];
  })();
  ready.catch(() => { ready = null; });
  return ready;
}

/** Hero portraits as data URLs (a slow or missing one is left out, never blocks the card). */
export async function portraits(urls: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  await Promise.all([...new Set(urls)].map(async (u) => {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(3000) });
      if (!r.ok) return;
      const b = new Uint8Array(await r.arrayBuffer());
      let s = '';
      for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
      out.set(u, `data:image/png;base64,${btoa(s)}`);
    } catch { /* left out */ }
  }));
  return out;
}

const titleSize = (t: string) => (t.length <= 24 ? 50 : t.length <= 40 ? 42 : 34);

function team(p: MomentPreview, which: 'radiant' | 'dire', pics: Map<string, string>): Node {
  const list = p[which];
  const won = (which === 'radiant') === p.radiantWin;
  const color = which === 'radiant' ? C.pos : C.neg;
  return h('div', { flexDirection: 'column', gap: 10 },
    h('div', { fontSize: 18, fontWeight: 700, letterSpacing: 2, color: won ? color : C.muted }, `${p.labels[which].toUpperCase()}${won ? ' ✓' : ''}`),
    h('div', { gap: 10 }, ...list.map((x) => h('div', {
      width: 74, height: 42, borderRadius: 8, overflow: 'hidden', background: C.line,
      border: `2px solid ${x.dead ? C.neg : x.involved ? C.accent : 'transparent'}`, opacity: x.dead ? 0.45 : 1,
    }, pics.has(x.img) ? img(pics.get(x.img)!, { width: 70, height: 38, objectFit: 'cover' }) : h('div', { width: 70, height: 38 })))),
  );
}

export async function renderMomentPng(p: MomentPreview): Promise<Uint8Array> {
  const fonts = await setup();
  const pics = await portraits([...p.radiant, ...p.dire].map((x) => x.img));
  const score = p.score;
  const tree = h('div', {
    width: 1200, height: 630, background: C.bg, color: C.ink, fontFamily: 'Inter',
    backgroundImage: 'radial-gradient(circle at 92% 6%, rgba(255,180,58,0.20), rgba(255,180,58,0) 55%)',
  },
  h('div', { width: 1072, height: 518, marginTop: 56, marginLeft: 64, alignItems: 'center' },
  // left: what happened
  h('div', { flexDirection: 'column', justifyContent: 'space-between', width: 560, height: 518 },
    h('div', { flexDirection: 'column' },
    h('div', { alignItems: 'center', gap: 12 },
      h('div', { width: 26, height: 26, background: C.accent, borderRadius: 6, transform: 'rotate(45deg)' }),
      h('div', { fontFamily: 'Unbounded', fontSize: 30, fontWeight: 700 }, h('span', { color: C.ink }, 'LAST'), h('span', { color: C.accent }, 'PICK'))),
    h('div', { marginTop: 44, fontSize: 22, fontWeight: 700, letterSpacing: 2.5, color: C.accent }, p.kicker.toUpperCase()),
    h('div', { marginTop: 14, fontFamily: 'Unbounded', fontSize: titleSize(p.title), fontWeight: 700, lineHeight: 1.18 }, p.title),
    h('div', { marginTop: 16, fontSize: 24, fontWeight: 500, lineHeight: 1.4, color: C.muted, maxHeight: 102, overflow: 'hidden' }, p.text),
    score ? h('div', { marginTop: 22, alignItems: 'baseline', gap: 18, fontFamily: 'Unbounded', fontWeight: 700 },
      h('span', { fontSize: 64, color: score.winner === 'radiant' ? C.pos : C.muted }, String(score.radiant)),
      h('span', { fontSize: 22, fontFamily: 'Inter', color: C.muted }, p.labels.kills),
      h('span', { fontSize: 64, color: score.winner === 'dire' ? C.neg : C.muted }, String(score.dire))) : h('div', {})),
    h('div', { flexDirection: 'column', gap: 6 },
      h('div', { fontSize: 24, fontWeight: 700, color: C.accent }, p.labels.site),
      h('div', { fontSize: 16, fontWeight: 500, color: C.muted }, `${p.labels.tag} · ${p.labels.notAffiliated}`))),
  // right: who was in it
  h('div', { marginLeft: 'auto', flexDirection: 'column', gap: 30, padding: 26, borderRadius: 20, background: C.panel, border: `1px solid ${C.line}` },
    team(p, 'radiant', pics), team(p, 'dire', pics))),
  );
  const svg = await satori(tree as never, { width: 1200, height: 630, fonts });
  return new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } }).render().asPng();
}
