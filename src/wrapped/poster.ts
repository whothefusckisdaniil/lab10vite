import type { Hero } from '../types';
import { localPortraitUrl } from '../components/HeroPortrait';
import { C, DISPLAY, UI, fit, loadImage, logo, roundRect, type CardFormat } from '../share/shareCard';

/**
 * The Wrapped poster, drawn in the browser from the computed result only (no
 * match list needed): 1080×1920 (stories) and 1200×630 (posts). Only the
 * player's own name — never a teammate's name or avatar.
 */

export interface PosterData {
  year: number;
  /** The player's own nickname (may be null). */
  name: string | null;
  hero: Hero | null;
  heroLabel: string;
  stats: { label: string; value: string }[];
  archetype: string;
  archetypeWhy: string;
  wrappedLabel: string;
  foot: string;
  site: string;
}

const GOLD = ['#FFE29A', '#FFB43A', '#E07A12'];

export function goldFill(ctx: CanvasRenderingContext2D, y0: number, y1: number) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, GOLD[0]);
  g.addColorStop(0.55, GOLD[1]);
  g.addColorStop(1, GOLD[2]);
  return g;
}

/** Deterministic sparks so the same poster looks the same. */
function sparks(ctx: CanvasRenderingContext2D, w: number, h: number, n: number, seed: number) {
  let s = seed || 1;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    const x = rnd() * w, y = rnd() * h, r = 0.8 + rnd() * 2.4;
    ctx.globalAlpha = 0.15 + rnd() * 0.5;
    ctx.fillStyle = rnd() > 0.7 ? '#FFE29A' : '#FFB43A';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function backdrop(ctx: CanvasRenderingContext2D, w: number, h: number, img: HTMLImageElement | null, seed: number) {
  ctx.fillStyle = '#07080B';
  ctx.fillRect(0, 0, w, h);
  if (img) {
    // the hero, huge, blurred and dark: light, not a picture
    ctx.save();
    ctx.filter = `blur(${Math.round(Math.max(w, h) / 60)}px) saturate(1.2)`;
    ctx.globalAlpha = 0.38;
    const s = Math.max(w / img.naturalWidth, h / img.naturalHeight) * 1.1;
    ctx.drawImage(img, (w - img.naturalWidth * s) / 2, (h - img.naturalHeight * s) / 2 - h * 0.08, img.naturalWidth * s, img.naturalHeight * s);
    ctx.restore();
  }
  const glow = (x: number, y: number, r: number, color: string) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(7,8,11,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  };
  glow(w * 0.5, h * 0.3, Math.max(w, h) * 0.55, 'rgba(255,180,58,0.20)');
  glow(w * 0.85, h * 0.95, Math.max(w, h) * 0.45, 'rgba(224,122,18,0.16)');
  const v = ctx.createLinearGradient(0, 0, 0, h);
  v.addColorStop(0, 'rgba(7,8,11,0.35)');
  v.addColorStop(0.5, 'rgba(7,8,11,0.1)');
  v.addColorStop(1, 'rgba(7,8,11,0.85)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
  sparks(ctx, w, h, Math.round((w * h) / 26000), seed);
}

/** The hero portrait, cropped square, with a gold rim and glow. */
export function heroTile(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, x: number, y: number, size: number) {
  ctx.save();
  ctx.shadowColor = 'rgba(255,180,58,0.55)';
  ctx.shadowBlur = size * 0.18;
  roundRect(ctx, x, y, size, size, size * 0.12);
  ctx.fillStyle = C.s1;
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, x, y, size, size, size * 0.12);
  ctx.clip();
  if (img) {
    const s = Math.min(img.naturalWidth, img.naturalHeight);
    ctx.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, x, y, size, size);
  }
  const shade = ctx.createLinearGradient(0, y, 0, y + size);
  shade.addColorStop(0.6, 'rgba(7,8,11,0)');
  shade.addColorStop(1, 'rgba(7,8,11,0.55)');
  ctx.fillStyle = shade;
  ctx.fillRect(x, y, size, size);
  ctx.restore();
  ctx.save();
  roundRect(ctx, x, y, size, size, size * 0.12);
  ctx.lineWidth = Math.max(3, size * 0.012);
  ctx.strokeStyle = goldFill(ctx, y, y + size);
  ctx.stroke();
  ctx.restore();
}

export function caps(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left') {
  ctx.font = `600 ${size}px ${UI}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.letterSpacing = `${size * 0.14}px`;
  ctx.fillText(text.toUpperCase(), x, y);
  ctx.letterSpacing = '0px';
  ctx.textAlign = 'left';
}

/** The largest size ≤ `size` at which `text` fits in `max` (down to 60 %). */
export function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, family: string, max: number): string {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (s > size * 0.6 && ctx.measureText(text).width > max) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${family}`;
  }
  return ctx.font;
}

export function centred(ctx: CanvasRenderingContext2D, text: string, cx: number, y: number, font: string, fill: string | CanvasGradient, max: number) {
  const m = font.match(/^(\d+) (\d+)px (.+)$/);
  ctx.font = m ? fitFont(ctx, text, +m[1], +m[2], m[3], max) : font;
  ctx.fillStyle = fill;
  ctx.textAlign = 'center';
  ctx.fillText(fit(ctx, text, max), cx, y);
  ctx.textAlign = 'left';
}

const seedOf = (d: PosterData) => [...`${d.name ?? ''}${d.hero?.id ?? 0}${d.year}`].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 2147483647, 7);

export async function renderWrappedPoster(format: CardFormat, d: PosterData): Promise<Blob> {
  const story = format === 'story';
  const w = story ? 1080 : 1200, h = story ? 1920 : 630;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  const [img] = await Promise.all([
    d.hero ? loadImage(localPortraitUrl(d.hero)) : Promise.resolve(null),
    document.fonts?.load(`700 40px Unbounded`).catch(() => undefined),
    document.fonts?.load(`600 40px Inter`).catch(() => undefined),
  ]);
  backdrop(ctx, w, h, img, seedOf(d));
  ctx.textBaseline = 'alphabetic';

  if (story) {
    const cx = w / 2;
    logo(ctx, 80, 96, 40);
    centred(ctx, d.wrappedLabel, cx, 330, `700 112px ${DISPLAY}`, goldFill(ctx, 230, 340), w - 120);
    if (d.name) centred(ctx, d.name, cx, 420, `600 46px ${UI}`, C.ink, w - 160);
    if (d.hero) {
      const size = 440;
      heroTile(ctx, img, cx - size / 2, 500, size);
      caps(ctx, d.heroLabel, cx, 1040, 28, C.accent, 'center');
      centred(ctx, d.hero.name, cx, 1120, `700 68px ${DISPLAY}`, C.ink, w - 140);
    }
    // three numbers
    const top = d.hero ? 1250 : 700;
    const col = (w - 120) / d.stats.length;
    d.stats.forEach((s, i) => {
      const x = 60 + col * i + col / 2;
      centred(ctx, s.value, x, top + 90, `700 84px ${DISPLAY}`, C.ink, col - 20);
      caps(ctx, s.label, x, top + 140, 22, C.muted, 'center');
    });
    // archetype
    ctx.strokeStyle = 'rgba(255,180,58,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 160, top + 220);
    ctx.lineTo(cx + 160, top + 220);
    ctx.stroke();
    centred(ctx, d.archetype, cx, top + 320, `700 72px ${DISPLAY}`, goldFill(ctx, top + 260, top + 330), w - 120);
    centred(ctx, d.archetypeWhy, cx, top + 385, `500 34px ${UI}`, C.muted, w - 160);
    centred(ctx, d.site, cx, h - 110, `700 34px ${DISPLAY}`, C.ink, w - 160);
    centred(ctx, d.foot, cx, h - 62, `500 26px ${UI}`, C.muted, w - 160);
  } else {
    const size = 360, px = 70, py = (h - size) / 2;
    if (d.hero) heroTile(ctx, img, px, py, size);
    const x = d.hero ? px + size + 70 : 80, max = w - x - 60;
    logo(ctx, x, 70, 30);
    ctx.font = fitFont(ctx, d.wrappedLabel, 700, 64, DISPLAY, max);
    ctx.fillStyle = goldFill(ctx, 120, 190);
    ctx.fillText(fit(ctx, d.wrappedLabel, max), x, 190);
    let y = 240;
    if (d.name) {
      ctx.font = `600 32px ${UI}`;
      ctx.fillStyle = C.ink;
      ctx.fillText(fit(ctx, d.name, max), x, y);
      y += 52;
    }
    if (d.hero) {
      caps(ctx, d.heroLabel, x, y, 18, C.accent);
      ctx.font = `700 40px ${DISPLAY}`;
      ctx.fillStyle = C.ink;
      ctx.fillText(fit(ctx, d.hero.name, max), x, y + 48);
      y += 110;
    }
    const col = max / d.stats.length;
    d.stats.forEach((s, i) => {
      ctx.font = fitFont(ctx, s.value, 700, 44, DISPLAY, col - 16);
      ctx.fillStyle = C.ink;
      ctx.fillText(fit(ctx, s.value, col - 16), x + col * i, y + 20);
      caps(ctx, s.label, x + col * i, y + 52, 15, C.muted);
    });
    ctx.font = `700 34px ${DISPLAY}`;
    ctx.fillStyle = goldFill(ctx, y + 100, y + 140);
    ctx.fillText(fit(ctx, d.archetype, max), x, y + 130);
    ctx.font = `500 20px ${UI}`;
    ctx.fillStyle = C.muted;
    ctx.fillText(fit(ctx, `${d.site} · ${d.foot}`, max), x, h - 44);
  }
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('export failed'))), 'image/png'));
}
