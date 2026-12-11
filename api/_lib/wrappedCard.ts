import satori from 'satori';
import { Resvg } from '@resvg/resvg-wasm';
import { portraits, setup } from './momentCard.js';
import type { shareTexts } from './wrappedShare.js';

/**
 * The link preview of a shared Wrapped (1200×630 PNG): the hero of the year
 * standing on the right (Valve's transparent render; the landscape portrait
 * if the render does not come), the year's numbers on the left.
 */
type Node = { type: string; props: Record<string, unknown> };
const h = (type: string, style: Record<string, unknown>, ...children: unknown[]): Node =>
  ({ type, props: { style: { display: 'flex', ...style }, children: children.length === 1 ? children[0] : children } });
const img = (src: string, style: Record<string, unknown>): Node => ({ type: 'img', props: { src, style } });

const C = { bg: '#07080B', ink: '#F2F4F8', muted: '#8A93A3', gold: '#FFB43A', goldHi: '#FFE29A', line: 'rgba(255,180,58,0.35)' };

export interface WrappedCardInput {
  heroName: string;
  /** Valve's transparent full-body render (PNG). */
  render: string;
  /** The hero's landscape portrait (PNG), the fallback. */
  portrait: string;
  card: ReturnType<typeof shareTexts>['card'];
}

const nameSize = (t: string) => (t.length <= 10 ? 66 : t.length <= 16 ? 54 : 44);

export async function renderWrappedPng(p: WrappedCardInput): Promise<Uint8Array> {
  const fonts = await setup();
  const pics = await portraits([p.render, p.portrait]);
  const render = pics.get(p.render);
  const portrait = pics.get(p.portrait);
  const c = p.card;

  const hero = render
    ? img(render, { position: 'absolute', right: -70, top: -40, width: 700, height: 700 })
    : portrait
      ? h('div', { position: 'absolute', right: 70, top: 150, width: 420, height: 236, borderRadius: 24, overflow: 'hidden', border: `3px solid ${C.gold}`, boxShadow: '0 0 60px rgba(255,180,58,0.45)' },
        img(portrait, { width: 420, height: 236, objectFit: 'cover' }))
      : h('div', {});

  const tree = h('div', {
    position: 'relative', width: 1200, height: 630, background: C.bg, color: C.ink, fontFamily: 'Inter', overflow: 'hidden',
    backgroundImage: 'radial-gradient(circle at 78% 52%, rgba(255,180,58,0.30), rgba(255,180,58,0) 46%), radial-gradient(circle at 8% 0%, rgba(224,122,18,0.18), rgba(224,122,18,0) 45%)',
  },
  // a gold floor under the hero
  h('div', { position: 'absolute', right: 120, top: 548, width: 460, height: 60, borderRadius: 999, background: 'radial-gradient(closest-side, rgba(255,200,110,0.55), rgba(255,180,58,0))' }),
  hero,
  h('div', { position: 'absolute', left: 64, top: 52, width: 640, height: 526, flexDirection: 'column', justifyContent: 'space-between' },
    h('div', { flexDirection: 'column' },
      h('div', { alignItems: 'center', gap: 12 },
        h('div', { width: 24, height: 24, background: C.gold, borderRadius: 6, transform: 'rotate(45deg)' }),
        h('div', { fontFamily: 'Unbounded', fontSize: 28, fontWeight: 700 }, h('span', { color: C.ink }, 'LAST'), h('span', { color: C.gold }, 'PICK'))),
      h('div', { marginTop: 34, fontSize: 22, fontWeight: 700, letterSpacing: 3, color: C.gold }, c.kicker.toUpperCase()),
      h('div', { marginTop: 18, fontSize: 18, fontWeight: 700, letterSpacing: 2.5, color: C.muted }, c.heroLabel.toUpperCase()),
      h('div', { marginTop: 6, fontFamily: 'Unbounded', fontSize: nameSize(p.heroName), fontWeight: 700, lineHeight: 1.1 }, p.heroName),
      h('div', { marginTop: 30, gap: 40 }, ...c.stats.map((s) => h('div', { flexDirection: 'column' },
        h('div', { fontFamily: 'Unbounded', fontSize: 50, fontWeight: 700, color: C.goldHi, lineHeight: 1 }, s.value),
        h('div', { marginTop: 8, fontSize: 18, fontWeight: 700, letterSpacing: 2, color: C.muted }, s.label.toUpperCase())))),
      c.badges ? h('div', { marginTop: 26, alignItems: 'center', gap: 14, fontSize: 24, fontWeight: 700, color: C.gold },
        h('div', { width: 14, height: 14, background: C.gold, transform: 'rotate(45deg)' }), c.badges) : h('div', {})),
    h('div', { flexDirection: 'column', gap: 10 },
      h('div', { alignSelf: 'flex-start', alignItems: 'center', gap: 14, padding: '12px 22px', borderRadius: 999, background: C.gold, color: '#1A1206', fontSize: 22, fontWeight: 700 },
        `${c.cta} → ${c.site}`),
      h('div', { fontSize: 16, fontWeight: 500, color: C.muted }, c.foot))),
  );
  const svg = await satori(tree as never, { width: 1200, height: 630, fonts });
  return new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } }).render().asPng();
}
