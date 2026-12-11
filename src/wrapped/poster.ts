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

/** The hero's pixel minimap icon (32×32, public/heroes/icons, scripts/fetch-hero-icons.mjs). */
export const heroIconUrl = (hero: Hero) => `/heroes/icons/${hero.key.replace('npc_dota_hero_', '')}.png`;

/** The pixel hero in a window lit in the card's colour, scaled by whole pixels (no smoothing). */
function heroStage(ctx: CanvasRenderingContext2D, icon: HTMLImageElement, x: number, y: number, w: number, h: number, hi: string, lo: string) {
  const r = Math.min(w, h) * 0.09;
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  ctx.fillStyle = '#0A0B10';
  ctx.fillRect(x, y, w, h);
  const cx = x + w / 2, cy = y + h * 0.48;
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.6);
  glow.addColorStop(0, hexA(lo, 0.7));
  glow.addColorStop(0.45, hexA(lo, 0.22));
  glow.addColorStop(1, 'rgba(10,11,16,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, w, h);
  // a faint pixel grid, like an old screen
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  const cell = Math.max(6, Math.round(h / 40));
  for (let gx = x; gx < x + w; gx += cell) ctx.fillRect(gx, y, 1, h);
  for (let gy = y; gy < y + h; gy += cell) ctx.fillRect(x, gy, w, 1);
  // whole-pixel scale: each icon pixel a crisp square
  const n = icon.naturalWidth || 32;
  const scale = Math.max(1, Math.floor((h * 0.78) / n));
  const size = n * scale;
  const ix = Math.round(cx - size / 2), iy = Math.round(cy - size / 2);
  ctx.imageSmoothingEnabled = false;
  ctx.shadowColor = hexA(hi, 0.55);
  ctx.shadowBlur = size * 0.12;
  ctx.drawImage(icon, ix, iy, size, size);
  ctx.shadowBlur = 0;
  ctx.imageSmoothingEnabled = true;
  ctx.restore();
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.lineWidth = 3;
  ctx.strokeStyle = hexA(hi, 0.55);
  ctx.stroke();
  ctx.restore();
}

/** The player card's body: dark, lit in the rarity's colour, a soft foil, the gradient frame. */
function cardFrame(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, hi: string, lo: string, line = 8) {
  ctx.save();
  ctx.shadowColor = hexA(lo, 0.55);
  ctx.shadowBlur = Math.min(w, h) * 0.1;
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = '#0C0E13';
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  const inner = ctx.createLinearGradient(x, y, x + (w > h ? w : 0), y + (w > h ? 0 : h));
  inner.addColorStop(0, hexA(lo, 0.30));
  inner.addColorStop(0.45, 'rgba(12,14,19,0.2)');
  inner.addColorStop(1, hexA(lo, 0.18));
  ctx.fillStyle = inner;
  ctx.fillRect(x, y, w, h);
  // holographic foil: soft diagonal bands
  const foil = ctx.createLinearGradient(x, y, x + w, y + h);
  ['rgba(255,120,200,0)', 'rgba(255,120,200,0.10)', 'rgba(120,200,255,0.12)', 'rgba(255,230,140,0.10)', 'rgba(150,255,190,0.08)', 'rgba(255,255,255,0)']
    .forEach((col, i, all) => foil.addColorStop(i / (all.length - 1), col));
  ctx.fillStyle = foil;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  const frame = ctx.createLinearGradient(x, y, x + w, y + h);
  frame.addColorStop(0, hi);
  frame.addColorStop(0.5, lo);
  frame.addColorStop(1, hi);
  ctx.lineWidth = line;
  ctx.strokeStyle = frame;
  ctx.stroke();
  const inset = line * 2.2;
  roundRect(ctx, x + inset, y + inset, w - inset * 2, h - inset * 2, Math.max(4, r - inset));
  ctx.lineWidth = 2;
  ctx.strokeStyle = hexA(hi, 0.35);
  ctx.stroke();
  ctx.restore();
}

/** The rarity as a gradient pill; `x` is its centre or its right edge. */
function rarityPill(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, hi: string, lo: string, align: 'center' | 'right') {
  ctx.save();
  ctx.font = `800 ${size}px ${DISPLAY}`;
  ctx.letterSpacing = `${size * 0.15}px`;
  const label = text.toUpperCase();
  const ph = size * 2.15, pw = ctx.measureText(label).width + size * 2.4;
  const left = align === 'center' ? x - pw / 2 : x - pw;
  roundRect(ctx, left, y, pw, ph, ph / 2);
  const pill = ctx.createLinearGradient(0, y, 0, y + ph);
  pill.addColorStop(0, hi);
  pill.addColorStop(1, lo);
  ctx.fillStyle = pill;
  ctx.fill();
  ctx.fillStyle = '#120C04';
  ctx.textAlign = 'center';
  ctx.fillText(label, left + pw / 2 + size * 0.07, y + ph / 2 + size * 0.36);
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
  const [img, icon, badgeImgs] = await Promise.all([
    d.hero ? loadImage(localPortraitUrl(d.hero)) : Promise.resolve(null),
    d.hero ? loadImage(heroIconUrl(d.hero)) : Promise.resolve(null),
    Promise.all(d.badges.map((id) => loadImage(`/wrapped/badges/${id}.webp`))),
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
    const cardX = 96, cardY = 170, cardW = w - 192, cardH = 1400;
    cardFrame(ctx, cardX, cardY, cardW, cardH, 56, hi, lo);
    rarityPill(ctx, d.rarityLabel, cx, cardY + 50, 26, hi, lo, 'center');

    let y = cardY + 140;
    if (d.hero) {
      const size = 440;
      if (icon) heroStage(ctx, icon, cardX + 44, y - 6, cardW - 88, size + 20, hi, lo);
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
    // the same card, lying on its side: the hero on the left, the year on the right
    const [hi, lo] = RARITY_COLOR[d.rarity];
    const cardX = 36, cardY = 34, cardW = w - 72, cardH = h - 68;
    cardFrame(ctx, cardX, cardY, cardW, cardH, 40, hi, lo, 6);
    const stageX = cardX + 30, stageY = cardY + 30, stageW = 400, stageH = cardH - 60;
    if (d.hero) {
      if (icon) heroStage(ctx, icon, stageX, stageY, stageW, stageH, hi, lo);
      else heroTile(ctx, img, stageX + (stageW - 340) / 2, stageY + (stageH - 340) / 2, 340);
      caps(ctx, `${d.heroLabel} · ${d.hero.name}`, stageX + stageW / 2, stageY + stageH - 22, 15, C.accent, 'center');
    }
    const x = d.hero ? stageX + stageW + 40 : cardX + 50;
    const right = cardX + cardW - 40, max = right - x;
    logo(ctx, x, 92, 26);
    rarityPill(ctx, d.rarityLabel, right, 62, 17, hi, lo, 'right');
    let y = 166;
    if (d.name) {
      ctx.font = `600 26px ${UI}`;
      ctx.fillStyle = C.ink;
      ctx.fillText(fit(ctx, d.name, max), x, y);
      y += 10;
    }
    ctx.font = fitFont(ctx, d.archetype, 800, 58, DISPLAY, max);
    ctx.fillStyle = goldFill(ctx, y + 14, y + 70);
    ctx.fillText(fit(ctx, d.archetype, max), x, y + 62);
    ctx.font = `500 21px ${UI}`;
    ctx.fillStyle = C.muted;
    ctx.fillText(fit(ctx, d.archetypeWhy, max), x, y + 98);
    y += 122;
    // three numbers between two thin lines
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x, y, max, 1);
    const col = max / d.stats.length;
    d.stats.forEach((st, i) => {
      const cx = x + col * i + col / 2;
      centred(ctx, st.value, cx, y + 56, `700 42px ${DISPLAY}`, C.ink, col - 12);
      caps(ctx, st.label, cx, y + 84, 13, C.muted, 'center');
    });
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x, y + 104, max, 1);
    y += 122;
    // the record
    if (d.record) {
      roundRect(ctx, x, y, max, 52, 16);
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = hexA(hi, 0.3);
      ctx.stroke();
      caps(ctx, `★ ${d.recordLabel}`, x + 18, y + 33, 13, hi);
      ctx.font = `600 13px ${UI}`;
      ctx.letterSpacing = '1.8px';
      const kw = ctx.measureText(`★ ${d.recordLabel}`.toUpperCase()).width;
      ctx.letterSpacing = '0px';
      ctx.font = `800 26px ${DISPLAY}`;
      ctx.fillStyle = C.ink;
      const vx = x + 18 + kw + 16;
      ctx.fillText(d.record.value, vx, y + 36);
      const vw = ctx.measureText(d.record.value).width;
      ctx.font = `500 18px ${UI}`;
      ctx.fillStyle = C.muted;
      ctx.fillText(fit(ctx, d.record.label, right - 18 - (vx + vw + 12)), vx + vw + 12, y + 34);
      y += 70;
    }
    // badges, and the site on the right
    if (d.badges.length) {
      const size = 46, gap = 10;
      d.badges.forEach((_, i) => {
        const im = badgeImgs[i];
        if (im) ctx.drawImage(im, x + i * (size + gap), y, size, size);
      });
      if (d.badgeCount) caps(ctx, d.badgeCount, x + d.badges.length * (size + gap) + 6, y + 30, 13, C.muted);
    }
    ctx.font = `700 20px ${DISPLAY}`;
    ctx.fillStyle = C.accent;
    ctx.textAlign = 'right';
    ctx.fillText(d.site, right, cardY + cardH - 30);
    ctx.textAlign = 'left';
  }
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('export failed'))), 'image/png'));
}
