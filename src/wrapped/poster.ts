import type { Hero } from '../types';
import type { BadgeId, CardRarity } from './story';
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
  /** The player card: its rarity, the year's record, the best badges. */
  rarity: CardRarity;
  rarityLabel: string;
  /** "35" + "kills on Pudge in one match"; null without records. */
  record: { value: string; label: string } | null;
  recordLabel: string;
  badges: BadgeId[];
  badgeCount: string | null;
}

/** The frame colour of each rarity (Dota's own item rarities, roughly). */
export const RARITY_COLOR: Record<CardRarity, [string, string]> = {
  common: ['#DCE3EC', '#8E9AAB'],
  rare: ['#9CD0FF', '#3D8BFF'],
  epic: ['#E2B8FF', '#9A4DFF'],
  legendary: ['#FFE29A', '#E07A12'],
};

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

/** The hero's 3D render, through our own origin (the Steam CDN does not allow canvas reads elsewhere). */
export const heroRenderUrl = (hero: Hero) => `/api/moment-image?kind=render&hero=${hero.key.replace('npc_dota_hero_', '')}`;

/** The 3D hero standing in a window lit in the card's colour. */
function heroStage(ctx: CanvasRenderingContext2D, render: HTMLImageElement, x: number, y: number, w: number, h: number, hi: string, lo: string, zoom = 1.45) {
  const r = Math.min(w, h) * 0.09;
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  ctx.fillStyle = '#0A0B10';
  ctx.fillRect(x, y, w, h);
  const glow = ctx.createRadialGradient(x + w / 2, y + h * 0.62, 0, x + w / 2, y + h * 0.62, Math.max(w, h) * 0.62);
  glow.addColorStop(0, hexA(lo, 0.65));
  glow.addColorStop(0.45, hexA(lo, 0.22));
  glow.addColorStop(1, 'rgba(10,11,16,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, w, h);
  // the floor the hero stands on
  const fy = y + h * 0.93;
  const floor = ctx.createRadialGradient(x + w / 2, fy, 0, x + w / 2, fy, w * 0.36);
  floor.addColorStop(0, hexA(hi, 0.55));
  floor.addColorStop(1, hexA(hi, 0));
  ctx.save();
  ctx.translate(x + w / 2, fy);
  ctx.scale(1, 0.16);
  ctx.translate(-(x + w / 2), -fy);
  ctx.fillStyle = floor;
  ctx.fillRect(x, fy - w * 0.4, w, w * 0.8);
  ctx.restore();
  // the render: feet on the floor, the figure most of the window's height (and never wider than it)
  const s = Math.min(h * zoom, w * 1.1);
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 30;
  ctx.drawImage(render, x + (w - s) / 2, fy - s * 0.86, s, s);
  ctx.shadowBlur = 0;
  const shade = ctx.createLinearGradient(0, y, 0, y + h);
  shade.addColorStop(0.7, 'rgba(7,8,11,0)');
  shade.addColorStop(1, 'rgba(7,8,11,0.5)');
  ctx.fillStyle = shade;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.lineWidth = 3;
  ctx.strokeStyle = hexA(hi, 0.55);
  ctx.stroke();
  ctx.restore();
}

/** `#RRGGBB` with an alpha. */
function hexA(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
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
  const [img, render, badgeImgs] = await Promise.all([
    d.hero ? loadImage(localPortraitUrl(d.hero)) : Promise.resolve(null),
    d.hero ? loadImage(heroRenderUrl(d.hero)) : Promise.resolve(null),
    Promise.all(story ? d.badges.map((id) => loadImage(`/wrapped/badges/${id}.webp`)) : []),
    document.fonts?.load(`700 40px Unbounded`).catch(() => undefined),
    document.fonts?.load(`600 40px Inter`).catch(() => undefined),
  ]);
  backdrop(ctx, w, h, img, seedOf(d));
  ctx.textBaseline = 'alphabetic';

  if (story) {
    const cx = w / 2;
    const [hi, lo] = RARITY_COLOR[d.rarity];
    logo(ctx, 80, 96, 40);
    caps(ctx, d.wrappedLabel, w - 80, 92, 26, C.accent, 'right');

    // the card
    const cardX = 96, cardY = 170, cardW = w - 192, cardH = 1400, r = 56;
    ctx.save();
    ctx.shadowColor = hexA(lo, 0.55);
    ctx.shadowBlur = 90;
    roundRect(ctx, cardX, cardY, cardW, cardH, r);
    ctx.fillStyle = '#0C0E13';
    ctx.fill();
    ctx.restore();
    ctx.save();
    roundRect(ctx, cardX, cardY, cardW, cardH, r);
    ctx.clip();
    const inner = ctx.createLinearGradient(0, cardY, 0, cardY + cardH);
    inner.addColorStop(0, hexA(lo, 0.30));
    inner.addColorStop(0.45, 'rgba(12,14,19,0.2)');
    inner.addColorStop(1, hexA(lo, 0.18));
    ctx.fillStyle = inner;
    ctx.fillRect(cardX, cardY, cardW, cardH);
    // holographic foil: soft diagonal bands
    const foil = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
    ['rgba(255,120,200,0)', 'rgba(255,120,200,0.10)', 'rgba(120,200,255,0.12)', 'rgba(255,230,140,0.10)', 'rgba(150,255,190,0.08)', 'rgba(255,255,255,0)']
      .forEach((col, i, all) => foil.addColorStop(i / (all.length - 1), col));
    ctx.fillStyle = foil;
    ctx.fillRect(cardX, cardY, cardW, cardH);
    ctx.restore();
    // the frame
    ctx.save();
    roundRect(ctx, cardX, cardY, cardW, cardH, r);
    const frame = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
    frame.addColorStop(0, hi);
    frame.addColorStop(0.5, lo);
    frame.addColorStop(1, hi);
    ctx.lineWidth = 8;
    ctx.strokeStyle = frame;
    ctx.stroke();
    roundRect(ctx, cardX + 18, cardY + 18, cardW - 36, cardH - 36, r - 16);
    ctx.lineWidth = 2;
    ctx.strokeStyle = hexA(hi, 0.35);
    ctx.stroke();
    ctx.restore();

    // rarity pill
    ctx.font = `800 26px ${DISPLAY}`;
    ctx.letterSpacing = '4px';
    const label = d.rarityLabel.toUpperCase();
    const pw = ctx.measureText(label).width + 64;
    roundRect(ctx, cx - pw / 2, cardY + 50, pw, 56, 28);
    const pill = ctx.createLinearGradient(0, cardY + 50, 0, cardY + 106);
    pill.addColorStop(0, hi);
    pill.addColorStop(1, lo);
    ctx.fillStyle = pill;
    ctx.fill();
    ctx.fillStyle = '#120C04';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, cardY + 89);
    ctx.textAlign = 'left';
    ctx.letterSpacing = '0px';

    let y = cardY + 140;
    if (d.hero) {
      const size = 440;
      if (render) heroStage(ctx, render, cardX + 44, y - 6, cardW - 88, size + 20, hi, lo);
      else heroTile(ctx, img, cx - size / 2, y, size);
      y += size + 70;
      caps(ctx, `${d.heroLabel} · ${d.hero.name}`, cx, y, 24, C.accent, 'center');
      y += 30;
    }
    if (d.name) { centred(ctx, d.name, cx, y + 54, `600 40px ${UI}`, C.ink, cardW - 120); y += 54; }
    centred(ctx, d.archetype, cx, y + 96, `800 84px ${DISPLAY}`, goldFill(ctx, y + 20, y + 100), cardW - 100);
    centred(ctx, d.archetypeWhy, cx, y + 150, `500 32px ${UI}`, C.muted, cardW - 120);
    y += 200;

    // three numbers
    const col = (cardW - 80) / d.stats.length;
    d.stats.forEach((st, i) => {
      const x = cardX + 40 + col * i + col / 2;
      centred(ctx, st.value, x, y + 70, `700 72px ${DISPLAY}`, C.ink, col - 20);
      caps(ctx, st.label, x, y + 112, 20, C.muted, 'center');
    });
    y += 150;

    // the record
    if (d.record) {
      const rw = cardW - 120, rx = cardX + 60;
      roundRect(ctx, rx, y, rw, 118, 24);
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = hexA(hi, 0.3);
      ctx.stroke();
      caps(ctx, `★ ${d.recordLabel}`, cx, y + 40, 20, hi, 'center');
      // "35 kills on Silencer in one match", the number bold, centred together
      let vs = 44, ls = 30;
      const measure = () => {
        ctx.font = `800 ${vs}px ${DISPLAY}`;
        const vw = ctx.measureText(d.record!.value).width;
        ctx.font = `500 ${ls}px ${UI}`;
        return [vw, ctx.measureText(d.record!.label).width] as const;
      };
      let [vw, lw] = measure();
      while (vw + 16 + lw > rw - 50 && ls > 20) { vs -= 2; ls -= 1.5; [vw, lw] = measure(); }
      const left = cx - (vw + 16 + Math.min(lw, rw - 50 - vw - 16)) / 2;
      ctx.font = `800 ${vs}px ${DISPLAY}`;
      ctx.fillStyle = C.ink;
      ctx.fillText(d.record.value, left, y + 92);
      ctx.font = `500 ${ls}px ${UI}`;
      ctx.fillStyle = C.ink;
      ctx.globalAlpha = 0.75;
      ctx.fillText(fit(ctx, d.record.label, rw - 50 - vw - 16), left + vw + 16, y + 90);
      ctx.globalAlpha = 1;
      y += 146;
    }

    // badges
    if (d.badges.length) {
      const icon = 100, gap = 22;
      const rowW = d.badges.length * icon + (d.badges.length - 1) * gap;
      d.badges.forEach((_, i) => {
        const im = badgeImgs[i];
        if (im) ctx.drawImage(im, cx - rowW / 2 + i * (icon + gap), y, icon, icon);
      });
      if (d.badgeCount) caps(ctx, d.badgeCount, cx, y + icon + 36, 20, C.muted, 'center');
    }

    centred(ctx, d.site, cx, h - 150, `700 40px ${DISPLAY}`, C.ink, w - 160);
    centred(ctx, d.foot, cx, h - 96, `500 28px ${UI}`, C.muted, w - 160);
  } else {
    const size = 360, px = 70, py = (h - size) / 2;
    if (d.hero) {
      const [hi, lo] = RARITY_COLOR[d.rarity];
      if (render) heroStage(ctx, render, px, py, size, size, hi, lo, 1.15);
      else heroTile(ctx, img, px, py, size);
    }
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
    const arch = fit(ctx, d.archetype, max - 200);
    ctx.fillText(arch, x, y + 130);
    caps(ctx, d.rarityLabel, x + ctx.measureText(arch).width + 22, y + 124, 16, RARITY_COLOR[d.rarity][0]);
    ctx.font = `500 20px ${UI}`;
    ctx.fillStyle = C.muted;
    ctx.fillText(fit(ctx, `${d.site} · ${d.foot}`, max), x, h - 44);
  }
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('export failed'))), 'image/png'));
}
