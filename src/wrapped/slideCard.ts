import type { Hero } from '../types';
import { localPortraitUrl } from '../components/HeroPortrait';
import { C, DISPLAY, UI, loadImage, logo, roundRect, wrap } from '../share/shareCard';
import { backdrop, caps, centred, goldFill, heroTile } from './poster';
import type { Slide } from './story';
import { dealOrder, type BadgeId } from './story';
import type { SlideCtx } from './slides';
import type { Fmt, WrappedKey } from './strings';

/**
 * One screen of the story as a 1080×1920 picture for stories and chats: the
 * screen's headline number, its hero or badge, two or three numbers under it.
 * Only the player's own numbers and name: screens about other people
 * (teammates, rivals) have no card of their own — the year poster goes instead.
 */
export interface SlideCard {
  kicker: string;
  hero?: Hero | null;
  badge?: { id: BadgeId; tier: number } | null;
  big?: string;
  title: string;
  line?: string;
  chips?: { label: string; value: string }[];
}

const pctStr = (c: SlideCtx, v: number | null | undefined, digits = 1) => (v == null ? null : `${c.fmt.pct(v, digits)}%`);
const chips = (list: ({ label: string; value: string | null } | null)[]) =>
  list.filter((x): x is { label: string; value: string } => x != null && x.value != null).slice(0, 3);

/** The card of a screen, or null when it has none (then the year poster is shared). */
export function slideCard(slide: Slide, c: SlideCtx): SlideCard | null {
  const { fmt, heroById } = c;
  const t = (k: string, v?: Record<string, string | number>, p?: Record<string, number>) => fmt.t(k as WrappedKey, v, p);
  const kick = (k: string) => (c.tag ? `${c.tag} · ${t(k)}` : t(k));
  const big = (n: number) => fmt.compact(n);
  switch (slide.kind) {
    case 'grind':
    case 'section': {
      const title = slide.kind === 'grind' ? t('grind.unit', { n: fmt.int(slide.matches) }, { n: slide.matches }) : t(`section.${slide.mode}.title`);
      return {
        kicker: slide.kind === 'grind' ? kick('grind.kicker') : t(`section.${slide.mode}.kicker`),
        big: fmt.int(slide.matches), title,
        chips: chips([
          { label: t('grind.winrate'), value: pctStr(c, slide.winrate) },
          { label: t('grind.wins'), value: fmt.int(slide.wins) },
          slide.hours != null ? { label: t('poster.hours'), value: fmt.int(Math.round(slide.hours)) } : null,
        ]),
      };
    }
    case 'main': {
      const hero = heroById.get(slide.hero.heroId);
      return {
        kicker: kick('main.kicker'), hero, title: hero?.name ?? '',
        big: fmt.int(slide.hero.matches),
        line: slide.hero.winrate != null
          ? t('main.lead', { n: fmt.int(slide.hero.matches), share: fmt.pct(slide.hero.share, 0), wr: fmt.pct(slide.hero.winrate) }, { n: slide.hero.matches })
          : t('main.leadNoWr', { n: fmt.int(slide.hero.matches), share: fmt.pct(slide.hero.share, 0) }, { n: slide.hero.matches }),
      };
    }
    case 'best': {
      const hero = heroById.get(slide.hero.heroId);
      return {
        kicker: kick('best.kicker'), hero, title: hero?.name ?? '', big: pctStr(c, slide.hero.winrate) ?? undefined,
        line: t('best.lead', { wr: fmt.pct(slide.hero.winrate ?? 0), n: fmt.int(slide.hero.matches) }, { n: slide.hero.matches }),
      };
    }
    case 'strength': {
      const hero = heroById.get(slide.hero.heroId);
      const title = Math.abs(slide.diff) < 1 ? 'strength.flat' : slide.diff > 0 ? 'strength.up' : 'strength.down';
      return {
        kicker: kick('strength.kicker'), hero, big: t('strength.diff', { d: fmt.signed(slide.diff) }),
        title: `${hero?.name ?? ''}: ${t(title).toLowerCase()}`,
        chips: chips([
          { label: t('strength.you', { n: fmt.int(slide.hero.matches) }, { n: slide.hero.matches }), value: pctStr(c, slide.personal) },
          { label: t('strength.avg'), value: pctStr(c, slide.base) },
        ]),
      };
    }
    case 'legendary': {
      const r = slide.headline.record;
      const hero = r.heroId != null ? heroById.get(r.heroId) : undefined;
      const v = slide.headline.kind === 'longest' ? Math.round(r.value / 60) : r.value;
      return {
        kicker: kick('legend.kicker'), hero,
        big: slide.headline.kind === 'kda' ? fmt.pct(v, 1) : fmt.int(Math.round(v)),
        title: t(`legend.${slide.headline.kind}`, { hero: hero?.name ?? '—' }, { v }),
      };
    }
    case 'kda':
      return {
        kicker: kick('kda.kicker'), big: fmt.int(slide.kills.total), title: t('kda.kills'),
        line: slide.deathless ? t('kda.deathless', { n: fmt.int(slide.deathless) }, { n: slide.deathless }) : undefined,
        chips: chips([
          { label: t('kda.deaths'), value: fmt.int(slide.deaths.total) },
          { label: t('kda.assists'), value: fmt.int(slide.assists.total) },
        ]),
      };
    case 'damage':
      return {
        kicker: kick('damage.kicker'), big: big(slide.heroDamage.total), title: t('damage.title'),
        chips: chips([
          slide.towerDamage.n ? { label: t('damage.towers'), value: big(slide.towerDamage.total) } : null,
          slide.healing.n ? { label: t('damage.healing'), value: big(slide.healing.total) } : null,
        ]),
      };
    case 'economy':
      return {
        kicker: kick('eco.kicker'), big: big(slide.gold.total), title: t('eco.title'),
        chips: chips([
          slide.xp.n ? { label: t('eco.xp'), value: big(slide.xp.total) } : null,
          slide.lastHits.n ? { label: t('eco.lastHits'), value: fmt.int(slide.lastHits.total) } : null,
          slide.denies.n ? { label: t('eco.denies'), value: fmt.int(slide.denies.total) } : null,
        ]),
      };
    case 'pool':
      return { kicker: kick('pool.kicker'), big: fmt.int(slide.unique), title: t('pool.title', { n: fmt.int(slide.unique) }, { n: slide.unique }).replace(/^\S+\s/, '') };
    case 'badges': {
      const deck = dealOrder(slide.badges);
      const top = deck[deck.length - 1];
      if (!top) return null;
      const count = (tier: number) => deck.filter((b) => b.tier === tier).length;
      return {
        kicker: t('badges.kicker'), badge: { id: top.id, tier: top.tier },
        big: t('badges.title', { n: deck.length, t: slide.badges.length }),
        title: t(`badge.${top.id}`), line: `${t(`badge.tier.${top.tier}`)} · ${t(`badge.${top.id}.how`, { min: fmt.int(top.bar) })}`,
        chips: chips([3, 2, 1].map((tier) => (count(tier) ? { label: t(`badge.tier.${tier}`), value: String(count(tier)) } : null))),
      };
    }
    case 'quizMore': {
      const v = slide.metric === 'heroDamage' ? big(slide.value) : fmt.int(Math.round(slide.value));
      const title = slide.metric === 'matches' ? t('grind.unit', { n: v }, { n: slide.value }) : slide.metric === 'hours' ? t('poster.hours') : t('damage.title');
      return { kicker: t('quiz.kicker'), big: v, title, line: t(`quiz.more.${slide.metric}`, { g: slide.metric === 'heroDamage' ? big(slide.guess) : fmt.int(slide.guess) }) };
    }
    case 'quizHero': {
      const hero = heroById.get(slide.answer);
      return hero ? { kicker: t('quiz.hero'), hero, title: hero.name } : null;
    }
    case 'marathon': {
      const m = slide.marathon;
      const mins = Math.round(m.seconds / 60);
      const tz = c.data.stats.timeZone;
      return {
        kicker: kick('mara.kicker'), big: fmt.int(m.matches), title: t('mara.title', {}, { n: m.matches }),
        line: t('mara.line', { date: fmt.date(m.start, tz), from: fmt.time(m.start, tz), to: fmt.time(m.end, tz), h: Math.floor(mins / 60), m: mins % 60, w: m.wins }, { w: m.wins }),
      };
    }
    case 'moments': {
      const f = slide.fastestWin;
      if (f?.duration) {
        const hero = f.heroId != null ? heroById.get(f.heroId) : undefined;
        return { kicker: kick('mom.kicker'), hero, big: `${Math.floor(f.duration / 60)}:${String(f.duration % 60).padStart(2, '0')}`, title: t('mom.fastest'), line: hero?.name };
      }
      const b = slide.longestBreak;
      return b ? { kicker: kick('mom.kicker'), big: fmt.int(b.days), title: t('mom.break'), line: t('mom.breakLine', { n: fmt.int(b.days), date: fmt.date(b.to, c.data.stats.timeZone) }, { n: b.days }) } : null;
    }
    case 'typical': {
      const one = (v: number | null) => (v == null ? '—' : fmt.pct(v, 1));
      if (slide.kills == null) return null;
      return {
        kicker: kick('typ.kicker'), big: `${one(slide.kills)} / ${one(slide.deaths)} / ${one(slide.assists)}`, title: t('typ.title'), line: t('typ.kda'),
        chips: chips([
          slide.gpm != null ? { label: t('typ.gpm'), value: fmt.int(Math.round(slide.gpm)) } : null,
          slide.minutes != null ? { label: t('typ.min'), value: `${fmt.int(Math.round(slide.minutes))}′` } : null,
          slide.heroDamage != null ? { label: t('typ.dmg'), value: big(Math.round(slide.heroDamage)) } : null,
        ]),
      };
    }
    case 'rhythm': {
      if (!slide.topMonth) return null;
      return {
        kicker: kick('rhythm.kicker'), big: fmt.int(slide.topMonth.matches), title: t('rhythm.title', { month: fmt.month(slide.topMonth.key) }),
        chips: chips([
          slide.topWeekday ? { label: t('rhythm.weekday'), value: fmt.weekdayShort(Number(slide.topWeekday.key)) } : null,
          slide.topHour ? { label: t('rhythm.hour'), value: `${slide.topHour.key}:00` } : null,
          { label: t('rhythm.days'), value: fmt.int(slide.days) },
        ]),
      };
    }
    case 'clock': {
      const s = slide.dayStreak;
      if (!s) return null;
      return {
        kicker: kick('clock.kicker'), big: fmt.int(s.days), title: t('clock.streak'),
        line: slide.latest ? `${t('clock.latest')}: ${String(slide.latest.hour).padStart(2, '0')}:${String(slide.latest.minute).padStart(2, '0')}` : undefined,
      };
    }
    case 'months': {
      const top = [...slide.months].sort((a, b) => b.matches - a.matches)[0];
      const hero = top ? heroById.get(top.heroId) : undefined;
      return hero ? { kicker: kick('months.kicker'), hero, title: `${fmt.month(top.key)} · ${hero.name}`, line: t('rhythm.matches', { n: fmt.int(top.matches) }, { n: top.matches }) } : null;
    }
    case 'heroFacts': {
      if (slide.discovery) {
        const hero = heroById.get(slide.discovery.heroId);
        return { kicker: kick('facts.kicker'), hero, title: t('facts.discovery'), line: hero?.name, big: fmt.int(slide.discovery.matches) };
      }
      if (slide.curse) {
        const hero = heroById.get(slide.curse.heroId);
        return { kicker: kick('facts.kicker'), hero, title: t('facts.curse'), line: hero?.name, big: pctStr(c, slide.curse.winrate) ?? undefined };
      }
      return null;
    }
    case 'items': {
      const it = c.item(slide.favourite.itemId);
      if (!it) return null;
      return {
        kicker: kick('items.favourite'), big: fmt.int(slide.favourite.matches), title: it.name,
        line: t('items.favLine', { n: fmt.int(slide.favourite.matches), wr: fmt.pct(slide.favourite.winrate ?? 0) }, { n: slide.favourite.matches }),
      };
    }
    case 'evolution': {
      if (slide.change == null) return null;
      const title = Math.abs(slide.change) < 1 ? 'evo.flat' : slide.change > 0 ? 'evo.up' : 'evo.down';
      return {
        kicker: kick('evo.kicker'), big: t('evo.change', { d: fmt.signed(slide.change) }), title: t(title),
        chips: chips([
          { label: t('evo.first'), value: pctStr(c, slide.first.winrate) },
          { label: t('evo.second'), value: pctStr(c, slide.second.winrate) },
        ]),
      };
    }
    case 'squad': {
      const p = slide.party;
      if (!p.n) return null;
      const wr = (x: { games: number; wins: number }) => (x.games ? `${fmt.pct((100 * x.wins) / x.games)}%` : null);
      return {
        kicker: kick('squad.kicker'), big: wr(p.solo) ?? fmt.int(p.solo.games), title: `${t('squad.solo')} · ${t('grind.winrate').toLowerCase()}`,
        chips: chips([
          { label: t('squad.solo'), value: fmt.int(p.solo.games) },
          { label: t('squad.party'), value: fmt.int(p.party.games) },
          { label: `${t('squad.party')} · %`, value: wr(p.party) },
        ]),
      };
    }
    case 'rivals': {
      // heroes only: never another player's name or picture
      const e = slide.enemy ?? slide.easy;
      const hero = e ? heroById.get(e.heroId) : undefined;
      if (!e || !hero) return null;
      return {
        kicker: kick(slide.enemy ? 'rivals.enemy' : 'rivals.easy'), hero, title: hero.name, big: `${fmt.pct(e.winrate)}%`,
        line: t('rivals.vsHero', { wr: fmt.pct(e.winrate), n: fmt.int(e.games) }, { n: e.games }),
      };
    }
    default:
      return null;
  }
}

const TIER = ['#FFB43A', '#D08A52', '#CFD8E3', '#FFC44D'];

export async function renderSlideCard(card: SlideCard, o: { year: number; name: string | null; cta: string; site: string; foot: string; seed: number }): Promise<Blob> {
  const w = 1080, h = 1920, cx = w / 2;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  const [heroImg, badgeImg] = await Promise.all([
    card.hero ? loadImage(localPortraitUrl(card.hero)) : Promise.resolve(null),
    card.badge ? loadImage(`/wrapped/badges/${card.badge.id}.webp`) : Promise.resolve(null),
    document.fonts?.load(`700 40px Unbounded`).catch(() => undefined),
    document.fonts?.load(`600 40px Inter`).catch(() => undefined),
  ]);
  backdrop(ctx, w, h, heroImg, o.seed);
  ctx.textBaseline = 'alphabetic';

  logo(ctx, 80, 96, 40);
  caps(ctx, `Wrapped ${o.year}`, w - 80, 128, 26, C.accent, 'right');
  if (o.name) centred(ctx, o.name, cx, 250, `600 40px ${UI}`, C.muted, w - 200);
  caps(ctx, card.kicker, cx, 350, 34, C.accent, 'center');

  let y = 420;
  const visual = 540;
  if (card.hero) {
    heroTile(ctx, heroImg, cx - visual / 2, y, visual);
    y += visual + 40;
  } else if (card.badge) {
    const color = TIER[card.badge.tier] ?? TIER[0];
    const g = ctx.createRadialGradient(cx, y + visual / 2, 0, cx, y + visual / 2, visual * 0.62);
    g.addColorStop(0, `${color}88`);
    g.addColorStop(1, `${color}00`);
    ctx.fillStyle = g;
    ctx.fillRect(0, y - 80, w, visual + 160);
    if (badgeImg) {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 40;
      ctx.drawImage(badgeImg, cx - visual / 2, y, visual, visual);
      ctx.restore();
    }
    y += visual + 40;
  } else {
    y = 700;
  }

  if (card.big) {
    const size = card.hero || card.badge ? 170 : 230;
    // shrink until it fits, however long ("9,2 / 6,5 / 12,2")
    let s = size;
    ctx.font = `700 ${s}px ${DISPLAY}`;
    while (s > 40 && ctx.measureText(card.big).width > w - 120) { s -= 4; ctx.font = `700 ${s}px ${DISPLAY}`; }
    ctx.fillStyle = goldFill(ctx, y + 20, y + size);
    ctx.textAlign = 'center';
    ctx.fillText(card.big, cx, y + size);
    ctx.textAlign = 'left';
    y += size + 30;
  }
  ctx.font = `700 ${card.title.length > 28 ? 50 : 62}px ${DISPLAY}`;
  ctx.fillStyle = C.ink;
  ctx.textAlign = 'center';
  const title = card.title.charAt(0).toUpperCase() + card.title.slice(1);
  const lines = wrap(ctx, title, cx, y + 70, w - 140, 76, 2);
  y += 70 + (lines - 1) * 76;
  if (card.line) {
    ctx.font = `500 36px ${UI}`;
    ctx.fillStyle = C.muted;
    const n = wrap(ctx, card.line, cx, y + 70, w - 160, 48, 2);
    y += 70 + (n - 1) * 48;
  }
  ctx.textAlign = 'left';

  if (card.chips?.length) {
    const top = Math.max(y + 90, 1480);
    const col = (w - 120) / card.chips.length;
    ctx.strokeStyle = 'rgba(255,180,58,0.3)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 160, top - 40);
    ctx.lineTo(cx + 160, top - 40);
    ctx.stroke();
    card.chips.forEach((s, i) => {
      const x = 60 + col * i + col / 2;
      centred(ctx, s.value, x, top + 70, `700 72px ${DISPLAY}`, C.ink, col - 20);
      caps(ctx, s.label.length > 22 ? `${s.label.slice(0, 21)}…` : s.label, x, top + 118, 22, C.muted, 'center');
    });
  }

  centred(ctx, o.cta, cx, h - 170, `700 38px ${DISPLAY}`, goldFill(ctx, h - 210, h - 160), w - 160);
  centred(ctx, o.site, cx, h - 110, `600 32px ${UI}`, C.ink, w - 160);
  centred(ctx, o.foot, cx, h - 62, `500 24px ${UI}`, C.muted, w - 160);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('export failed'))), 'image/png'));
}

/** The duel of the year as a 1080×1920 card: both heroes and names, the score, every row with its winner in gold. */
export async function renderDuelCard(o: {
  fmt: Fmt; year: number; duel: { score: { a: number; b: number } }; verdict: string;
  a: { name: string; hero: Hero | null }; b: { name: string; hero: Hero | null };
  rows: { label: string; a: string; b: string; better: 'a' | 'b' | 'tie' | null }[];
}): Promise<Blob> {
  const w = 1080, h = 1920, cx = w / 2;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  const [ia, ib] = await Promise.all([
    o.a.hero ? loadImage(localPortraitUrl(o.a.hero)) : Promise.resolve(null),
    o.b.hero ? loadImage(localPortraitUrl(o.b.hero)) : Promise.resolve(null),
    document.fonts?.load(`700 40px Unbounded`).catch(() => undefined),
    document.fonts?.load(`600 40px Inter`).catch(() => undefined),
  ]);
  backdrop(ctx, w, h, ia ?? ib, (o.a.hero?.id ?? 1) * 31 + (o.b.hero?.id ?? 2));
  ctx.textBaseline = 'alphabetic';
  logo(ctx, 80, 96, 40);
  caps(ctx, `Wrapped ${o.year}`, w - 80, 128, 26, C.accent, 'right');
  caps(ctx, o.fmt.t('cmp.kicker'), cx, 250, 40, C.accent, 'center');

  // the two sides
  const size = 260, top = 300;
  const side = (img: HTMLImageElement | null, name: string, heroName: string, x: number) => {
    heroTile(ctx, img, x - size / 2, top, size);
    centred(ctx, name, x, top + size + 64, `700 42px ${DISPLAY}`, C.ink, 420);
    centred(ctx, heroName, x, top + size + 108, `500 28px ${UI}`, C.muted, 420);
  };
  side(ia, o.a.name, o.a.hero?.name ?? '', 270);
  side(ib, o.b.name, o.b.hero?.name ?? '', w - 270);
  centred(ctx, o.fmt.t('cmp.vs').toUpperCase(), cx, top + size / 2 + 30, `700 72px ${DISPLAY}`, goldFill(ctx, top + 100, top + 200), 200);

  // the score
  const sy = 880;
  ctx.font = `700 170px ${DISPLAY}`;
  ctx.fillStyle = goldFill(ctx, sy - 170, sy);
  ctx.textAlign = 'center';
  ctx.fillText(`${o.duel.score.a} : ${o.duel.score.b}`, cx, sy);
  ctx.textAlign = 'left';
  centred(ctx, o.verdict, cx, sy + 70, `600 38px ${UI}`, C.ink, w - 140);

  // the rows
  // the rows: a pill each, the winner's side lit in gold
  let y = sy + 130;
  const gap = 10;
  const rowH = Math.min(68, (h - 240 - y) / Math.max(1, o.rows.length) - gap);
  for (const r of o.rows) {
    const x0 = 60, rw = w - 120;
    ctx.save();
    roundRect(ctx, x0, y, rw, rowH, 18);
    if (r.better === 'a' || r.better === 'b') {
      const g = ctx.createLinearGradient(r.better === 'a' ? x0 : x0 + rw, 0, r.better === 'a' ? x0 + rw : x0, 0);
      g.addColorStop(0, 'rgba(255,180,58,0.24)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.04)');
      ctx.fillStyle = g;
    } else ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = r.better === 'a' || r.better === 'b' ? 'rgba(255,180,58,0.35)' : 'rgba(255,255,255,0.08)';
    ctx.stroke();
    ctx.restore();
    const mid = y + rowH / 2 + 14;
    const color = (side: 'a' | 'b') => (r.better === side ? '#FFE29A' : r.better === 'tie' ? C.ink : C.muted);
    ctx.font = `700 40px ${DISPLAY}`;
    ctx.fillStyle = color('a');
    ctx.textAlign = 'left';
    ctx.fillText(r.a, x0 + 28, mid);
    ctx.fillStyle = color('b');
    ctx.textAlign = 'right';
    ctx.fillText(r.b, x0 + rw - 28, mid);
    ctx.textAlign = 'left';
    caps(ctx, r.label.length > 24 ? `${r.label.slice(0, 23)}…` : r.label, cx, mid - 6, 19, C.muted, 'center');
    y += rowH + gap;
  }

  centred(ctx, o.fmt.t('share.cta'), cx, h - 150, `700 38px ${DISPLAY}`, goldFill(ctx, h - 190, h - 140), w - 160);
  centred(ctx, `lastpick.pro${o.fmt.lang === 'ru' ? '/ru' : ''}/wrapped`, cx, h - 92, `600 32px ${UI}`, C.ink, w - 160);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('export failed'))), 'image/png'));
}
