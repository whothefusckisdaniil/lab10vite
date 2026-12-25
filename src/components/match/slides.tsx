import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Hero } from '../../types';
import type { I18n } from '../../i18n';
import type { StringKey } from '../../i18n/strings';
import type { WinChance } from '../../scoring/winChance';
import { hasRealDraft, type MatchModel, type MatchObjective, type MatchPlayer } from '../../match/model';
import type { Swing, Verdict } from '../../match/analyze/story';
import type { Award, Pos } from '../../match/analyze/players';
import type { PurchaseReview, PurchaseRow } from '../../match/analyze/builds';
import { fightScore, type FightSummary } from '../../match/analyze/fights';
import type { Laning, LaneResult } from '../../match/analyze/lanes';
import { pace, paceExtremes, PACE, PACE_METRICS, type PaceCell, type PaceMetric, type PaceRow } from '../../match/analyze/pace';
import type { DeathCost, DeathsSummary } from '../../match/analyze/deaths';
import { inPhase, lifetime, WARD_PHASES, type WardSummary } from '../../match/analyze/wards';
import { MapBackdrop } from './map/MapBase';
import { compareToNorm, normAt, type NormCompare, type NormFile } from '../../match/norms';
import { HeroPortrait } from '../HeroPortrait';
import { DiamondLoader } from '../Brand';
import type { RecapCard, RecapCardRow } from '../../share/matchCards';
import { scrollOnce } from './focusScroll';
import { perspectiveOf, type Persp } from './side';
import type { Hindsight, HindsightTables } from '../../match/analyze/hindsight';

const CDN = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react';
const itemImg = (key: string) => `${CDN}/items/${key}.png`;

export type Loadable<T> = { status: 'loading' } | { status: 'none' } | { status: 'error' } | { status: 'ready'; value: T };

export interface DraftInfo {
  /** Radiant's point of view. */
  win: WinChance;
  bracket: string | null;
  nowPatch: string | null;
  thenPatch: string | null;
  /** The tables the chance was computed with (for "what should you have picked"). */
  tables: HindsightTables;
}

export interface BuildInfo { review: PurchaseReview; pos: Pos | null; itemName: (key: string) => string }

export interface RecapCtx {
  m: MatchModel;
  i18n: I18n;
  heroOf: (p: MatchPlayer) => Hero | undefined;
  heroById: Map<number, Hero>;
  me: number | null;
  pos: Map<number, Pos>;
  posGuessed: boolean;
  verdict: Verdict;
  swings: Swing[];
  economy: { radiant: { netWorth: number; share: Map<number, number> }; dire: { netWorth: number; share: Map<number, number> }; leader: MatchPlayer; carried: MatchPlayer };
  awards: Award[];
  fights: FightSummary[];
  laning: Laning | null;
  deaths: DeathsSummary | null;
  wards: WardSummary | null;
  /** A Turbo match: no comparisons with normal-game norms or benchmarks. */
  turbo: boolean;
  /** A key moment opened from the summary: the fight starting then is opened and marked. */
  focusTime?: number | null;
  /** Which click opened it (scroll to it once per click). */
  focusN?: number | null;
  /** The opened moment's kind and the end of its window (a push: its last building). */
  focusKind?: 'fight' | 'roshan' | 'push' | 'swing' | 'death' | null;
  focusUntil?: number | null;
  /** STRATZ norm file for a player's hero / position (lobby rank, else all ranks). */
  norms: Loadable<(p: MatchPlayer) => { file: NormFile; rank: string } | null>;
  draft: Loadable<DraftInfo>;
  /** "What should you have picked" for `me` (null: no player chosen, no position, or no list). */
  hindsight: Hindsight | null;
  build: Loadable<BuildInfo>;
  buildSlot: number;
  setBuildSlot: (slot: number) => void;
  /** Opens the whole draft in the assistant; atPick: only what was known at your pick. */
  onOpenDraft: ((atPick?: boolean) => void) | null;
  /** Players → Comparison with this player first. */
  onCompare?: (slot: number) => void;
  patchName: string | null;
  card: { site: string; notAffiliated: string; footer: string };
}

export interface Slide { id: string; title: string; node: ReactNode; card: () => RecapCard }

/* ---------- small helpers ---------- */

export const kGold = (v: number, lang: string) => `${(Math.abs(v) / 1000).toFixed(1).replace('.', lang === 'ru' ? ',' : '.')}k`;
/** Whose eyes: with a chosen player "your team" is green, first and up on charts; else Radiant. */
const perspCache = new WeakMap<RecapCtx, Persp>();
const side = (c: RecapCtx): Persp => {
  let p = perspCache.get(c);
  if (!p) { p = perspectiveOf(c.i18n, c.m, c.me); perspCache.set(c, p); }
  return p;
};
const teamName = (c: RecapCtx, radiant: boolean) => side(c).label(radiant);
const toneOf = (c: RecapCtx, radiant: boolean) => side(c).tone(radiant);
const textTone = (c: RecapCtx, radiant: boolean) => (side(c).ours(radiant) ? 'text-pos' : 'text-neg');
const bgTone = (c: RecapCtx, radiant: boolean) => (side(c).ours(radiant) ? 'bg-pos' : 'bg-neg');
const borderTone = (c: RecapCtx, radiant: boolean) => (side(c).ours(radiant) ? 'border-pos' : 'border-neg');
const fillTone = (c: RecapCtx, radiant: boolean) => (side(c).ours(radiant) ? 'var(--color-pos)' : 'var(--color-neg)');
const heroName = (c: RecapCtx, p: MatchPlayer) => { const h = c.heroOf(p); return h ? c.i18n.heroName(h) : `#${p.heroId}`; };
const teamHeroes = (c: RecapCtx, radiant: boolean) => c.m.players.filter((p) => p.radiant === radiant).flatMap((p) => { const h = c.heroOf(p); return h ? [h] : []; });
const meHeroId = (c: RecapCtx) => (c.me != null ? c.m.players[c.me]?.heroId ?? null : null);
/** A card's two team rows: the good side on top. */
const cardTeams = (c: RecapCtx) => {
  const [a, b] = side(c).order;
  return { top: teamHeroes(c, a), bottom: teamHeroes(c, b), topLabel: teamName(c, a), bottomLabel: teamName(c, b), topWin: c.m.radiantWin === a, highlight: meHeroId(c) };
};

function Portrait({ c, p, size = 40, ring }: { c: RecapCtx; p: MatchPlayer; size?: number; ring?: boolean }) {
  const h = c.heroOf(p);
  return (
    <span className={`relative inline-block shrink-0 overflow-hidden rounded-lg ${ring ? 'ring-2 ring-accent' : ''}`} style={{ width: size, height: size }}>
      {h ? <HeroPortrait hero={h} fill /> : null}
    </span>
  );
}

function Kicker({ children }: { children: ReactNode }) {
  return <div className="label text-accent">{children}</div>;
}

function Headline({ children }: { children: ReactNode }) {
  return <h3 className="mt-1 font-display text-[20px] font-bold leading-[26px] text-ink sm:text-[26px] sm:leading-[32px]">{children}</h3>;
}

function Note({ children }: { children: ReactNode }) {
  return <p className="mt-4 text-[11px] leading-[15px] text-muted">{children}</p>;
}

/* ---------- 1. cover ---------- */

export function coverHeadline(c: RecapCtx): string {
  const { lang } = c.i18n;
  const v = c.verdict;
  const vars = { min: v.minute, gold: v.kind === 'comeback' ? `−${kGold(v.deficit ?? 0, lang)}` : kGold(v.maxLead ?? 0, lang) };
  const key: StringKey = v.kind === 'comeback' ? (v.deficit == null ? 'cover.comebackScore' : 'cover.comeback')
    : v.kind === 'stomp' ? (v.maxLead == null ? 'cover.stompScore' : 'cover.stomp')
      : v.kind === 'close' ? 'cover.close' : 'cover.steady';
  return side(c).say(key, v.radiantWin, vars);
}

function meLine(c: RecapCtx): string | null {
  if (c.me == null) return null;
  const p = c.m.players[c.me];
  return c.i18n.t('cover.me', { hero: heroName(c, p), result: c.i18n.t(p.radiant === c.m.radiantWin ? 'match.win' : 'match.loss') });
}

export function metaLine(c: RecapCtx): string {
  const { t, lang } = c.i18n;
  const modeKey = [1, 2, 22, 23].includes(c.m.gameMode) ? `match.mode.${c.m.gameMode}` : 'match.mode.other';
  const date = new Date(c.m.startTime * 1000).toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-US', { day: 'numeric', month: 'short', year: 'numeric' });
  const base = t('match.meta', { id: c.m.id, mode: t(modeKey as StringKey), date });
  return c.patchName ? `${base} · ${t('match.patch', { patch: c.patchName })}` : base;
}

function TeamLine({ c, radiant }: { c: RecapCtx; radiant: boolean }) {
  const win = radiant === c.m.radiantWin;
  const ps = c.m.players.filter((p) => p.radiant === radiant);
  return (
    <div>
      <div className={`label mb-1.5 ${win ? textTone(c, radiant) : ''}`}>
        {teamName(c, radiant)}{win ? ` · ${c.i18n.t('match.win')}` : ''}
      </div>
      <ul className="grid grid-cols-5 gap-1.5 sm:gap-2">
        {ps.map((p) => (
          <li key={p.slot} className="min-w-0">
            <span className={`block aspect-square overflow-hidden rounded-lg border-b-4 ${borderTone(c, radiant)} ${c.me === p.slot ? 'ring-2 ring-accent' : ''}`}>
              {c.heroOf(p) && <HeroPortrait hero={c.heroOf(p)!} fill />}
            </span>
            <span className="mt-1 block truncate text-center text-[11px] leading-[14px] text-muted">{heroName(c, p)}</span>
            <span className="tnum block text-center text-[11px] font-semibold leading-[14px] text-ink" title={c.i18n.t('cover.kda')}>{p.kills}/{p.deaths}/{p.assists}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function coverSlide(c: RecapCtx): Slide {
  const { t } = c.i18n;
  const me = meLine(c);
  const head = coverHeadline(c);
  const [first, second] = side(c).order;
  const [s1, s2] = side(c).pair(c.m.radiantScore, c.m.direScore);
  const firstWon = c.m.radiantWin === first;
  return {
    id: 'cover',
    title: t('slide.cover'),
    node: (
      <div>
        <Kicker>{metaLine(c)}</Kicker>
        <Headline>{me ?? head}</Headline>
        {me && <p className="mt-1 text-[14px] leading-5 text-muted">{head}</p>}
        <div className="mt-4 flex items-start justify-center gap-5 font-display font-bold">
          <span className="text-center">
            <span className={`tnum block text-[40px] leading-none ${firstWon ? 'text-pos' : 'text-muted'}`}>{s1}</span>
            <span className="mt-1 block font-sans text-[11px] font-medium text-muted">{t('cover.kills')}</span>
          </span>
          <span className="pt-3 text-center">
            <span className="block text-[14px] text-muted">{t('match.min', { n: c.verdict.minute })}</span>
            <span className="mt-1 block font-sans text-[11px] font-medium text-muted">{t('cover.duration')}</span>
          </span>
          <span className="text-center">
            <span className={`tnum block text-[40px] leading-none ${!firstWon ? 'text-neg' : 'text-muted'}`}>{s2}</span>
            <span className="mt-1 block font-sans text-[11px] font-medium text-muted">{t('cover.kills')}</span>
          </span>
        </div>
        <p className="mt-3 text-center text-[11px] text-muted">{t('cover.kda')}</p>
        {c.turbo && <p className="notice mt-4 !text-[12px] !leading-4">{t('turbo.matchNote')}</p>}
        <div className="mt-5 grid gap-5">
          <TeamLine c={c} radiant={first} />
          <TeamLine c={c} radiant={second} />
        </div>
      </div>
    ),
    card: () => ({
      kicker: metaLine(c),
      title: me ?? head,
      subtitle: me ? head : undefined,
      teams: cardTeams(c),
      score: { left: s1, right: s2, mid: t('match.min', { n: c.verdict.minute }), leftWin: firstWon },
      ...c.card,
    }),
  };
}

/* ---------- 2. draft ---------- */

function draftSentence(c: RecapCtx, w: WinChance): string {
  const { t } = c.i18n;
  const r = Math.round(w.chance * 100);
  if (Math.abs(r - 50) <= 2) { const [a, b] = side(c).pair(r, 100 - r); return t('draft.even', { a, b }); }
  const favRadiant = r > 50;
  const P = side(c);
  const head = P.say('draft.fav', favRadiant, { a: Math.max(r, 100 - r), b: Math.min(r, 100 - r) });
  return `${head} — ${favRadiant === c.m.radiantWin ? P.say('draft.held', favRadiant) : P.say('draft.upset', c.m.radiantWin)}`;
}

const toPts = (delta: number) => delta * 0.0345 * 25;
const signedPct = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}%`;

function edgeRows(c: RecapCtx, w: WinChance, radiant: boolean) {
  const byHero = new Map(c.m.players.map((p) => [p.heroId, p]));
  const list = radiant ? w.pairs.filter((x) => x.delta > 0.5).slice(0, 3) : [...w.pairs].reverse().filter((x) => x.delta < -0.5).slice(0, 3);
  return list.flatMap((x) => {
    const a = byHero.get(radiant ? x.a : x.b);
    const b = byHero.get(radiant ? x.b : x.a);
    return a && b ? [{ a, b, pts: Math.abs(toPts(x.delta)) }] : [];
  });
}

function DraftBody({ c }: { c: RecapCtx }) {
  const { t, i18n } = { t: c.i18n.t, i18n: c.i18n };
  if (!hasRealDraft(c.m)) return <p className="notice mt-4">{t('match.noDraft')}</p>;
  if (c.draft.status === 'loading') return <div className="mt-6"><DiamondLoader label={t('draft.loading')} /></div>;
  if (c.draft.status !== 'ready') return <p className="notice mt-4">{t('draft.unavailable')}</p>;
  const d = c.draft.value;
  const r = Math.round(d.win.chance * 100);
  const first = side(c).order[0];
  const r1 = first ? r : 100 - r;
  const rankName = d.bracket ? t(`rank.${d.bracket}` as StringKey) : t('rank.all');
  const picks = c.m.picksBans;
  const hero = (id: number) => c.m.players.find((p) => p.heroId === id);
  return (
    <>
      <Headline>{draftSentence(c, d.win)}</Headline>
      <div className="mt-4 flex items-end justify-between">
        <div><div className="text-[11px] text-pos">{teamName(c, first)}</div><div className="tnum font-display text-[30px] font-bold leading-9 text-pos">{r1}%</div></div>
        <div className="text-right"><div className="text-[11px] text-neg">{teamName(c, !first)}</div><div className="tnum font-display text-[30px] font-bold leading-9 text-neg">{100 - r1}%</div></div>
      </div>
      <div className="mt-1 flex h-2 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`${r1}% — ${100 - r1}%`}>
        <i className="block h-full bg-pos" style={{ width: `${r1}%` }} />
        <i className="block h-full flex-1 bg-neg" />
      </div>
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
        {side(c).order.map((radiant) => {
          const rows = edgeRows(c, d.win, radiant);
          if (!rows.length) return null;
          return (
            <div key={String(radiant)}>
              <h4 className="label mb-2">{side(c).say('draft.edges', radiant)}</h4>
              <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
                {rows.map((x) => (
                  <li key={`${x.a.slot}-${x.b.slot}`} className="panel-2 flex items-center gap-2 px-2 py-1.5">
                    <Portrait c={c} p={x.a} size={28} />
                    <span className="min-w-0 flex-1 truncate text-[13px] text-ink">{heroName(c, x.a)} <span className="text-muted">vs</span> {heroName(c, x.b)}</span>
                    <Portrait c={c} p={x.b} size={28} />
                    <span className={`tnum w-12 flex-none text-right text-[13px] font-semibold ${textTone(c, radiant)}`}>+{x.pts.toFixed(1)}%</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      {picks.length > 0 && (
        <div className="mt-4">
          <h4 className="label mb-2">{t('draft.order')} · {t('draft.bans')}</h4>
          <ol className="flex flex-wrap gap-1">
            {picks.map((x) => {
              const p = hero(x.heroId);
              const h = p ? c.heroOf(p) : undefined;
              const hh = h ?? c.heroById.get(x.heroId);
              const name = hh ? i18n.heroName(hh) : `#${x.heroId}`;
              return (
                <li key={`${x.order}-${x.heroId}`} title={`${x.order + 1}. ${name}${x.pick ? '' : ` (${t('draft.bans').toLowerCase()})`}`}
                  className={`relative h-8 w-8 overflow-hidden rounded-md border-b-2 ${borderTone(c, x.radiant)} ${x.pick ? '' : 'opacity-35 grayscale'}`}>
                  {p && c.heroOf(p) ? <HeroPortrait hero={c.heroOf(p)!} fill /> : <BanPortrait c={c} id={x.heroId} />}
                </li>
              );
            })}
          </ol>
        </div>
      )}
      {c.hindsight ? <HindsightBlock c={c} h={c.hindsight} /> : c.onOpenDraft ? (
        <div className="panel-2 mt-4 p-3">
          <div className="text-[14px] font-semibold text-ink">{t('draft.try')}</div>
          <p className="mt-0.5 text-[13px] leading-[18px] text-muted">{t('draft.tryText')}</p>
          <button type="button" onClick={() => c.onOpenDraft?.()} className="btn btn-accent btn-sm mt-2">{t('draft.tryGo')} <span aria-hidden="true">→</span></button>
        </div>
      ) : (
        <p className="mt-4 text-[13px] leading-[18px] text-muted">{t('draft.try')} {t('draft.tryNeedMe')}</p>
      )}
      <Note>{d.thenPatch && d.nowPatch && d.thenPatch !== d.nowPatch
        ? t('draft.note', { now: d.nowPatch, rank: rankName, then: d.thenPatch })
        : t('draft.noteSame', { now: d.nowPatch ?? '—', rank: rankName })}{c.turbo ? ` ${t('draft.noteTurbo')}` : ''}</Note>
    </>
  );
}

/** "What should you have picked": your hero's place in our list at your pick, the top 3 instead, the draft's chance with each. */
function HindsightBlock({ c, h }: { c: RecapCtx; h: Hindsight }) {
  const { t, heroName: nameOf } = c.i18n;
  const me = c.m.players[c.me!];
  const pct = (x: number) => Math.round(x * 100);
  const mine = pct(h.win);
  const posName = t(`lane.${h.pos}` as StringKey);
  const best = h.rank === 1;
  return (
    <div className="panel-2 mt-4 p-3">
      <div className="text-[14px] font-semibold text-ink">{t('hind.title')}</div>
      <p className="mt-0.5 text-[12px] leading-4 text-muted">
        {h.atPick ? t('hind.atPick', { a: h.known.allies.length, e: h.known.enemies.length }) : t('hind.final')}
      </p>
      <div className="mt-3 flex items-center gap-2.5">
        <Portrait c={c} p={me} size={36} ring />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-semibold text-ink">{heroName(c, me)}</div>
          <div className="text-[12px] leading-4 text-muted">
            {h.rank != null ? t('hind.rank', { n: h.rank, total: h.total, pos: posName }) : t('hind.notListed', { pos: posName })}
          </div>
        </div>
        <div className="text-right">
          <div className="tnum font-display text-[20px] font-bold leading-6 text-ink">{mine}%</div>
          <div className="text-[11px] leading-3 text-muted">{t('hind.chance')}</div>
        </div>
      </div>
      {best ? (
        <p className="mt-3 text-[13px] leading-[18px] text-pos">✓ {t('hind.best')}</p>
      ) : h.alternatives.length > 0 && (
        <>
          <h4 className="label mb-2 mt-3">{t('hind.instead')}</h4>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
            {h.alternatives.map((x, i) => {
              const hero = c.heroById.get(x.heroId);
              const diff = pct(x.win) - mine;
              return (
                <li key={x.heroId} className="flex items-center gap-2.5 rounded-lg border border-line px-2 py-1.5">
                  <span className="tnum w-4 flex-none text-center text-[12px] text-muted">{i + 1}</span>
                  <span className="relative inline-block h-7 w-7 shrink-0 overflow-hidden rounded-md">{hero ? <HeroPortrait hero={hero} fill /> : null}</span>
                  <span className="min-w-0 flex-1 truncate text-[13px] text-ink">{hero ? nameOf(hero) : `#${x.heroId}`}</span>
                  <span className="tnum text-[13px] font-semibold text-ink">{pct(x.win)}%</span>
                  <span className={`tnum w-10 flex-none text-right text-[12px] font-semibold ${diff > 0 ? 'text-pos' : diff < 0 ? 'text-neg' : 'text-muted'}`}>{diff > 0 ? '+' : diff < 0 ? '−' : '±'}{Math.abs(diff)}</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {c.onOpenDraft && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => c.onOpenDraft?.()} className="btn btn-accent btn-sm">{t('hind.open')} <span aria-hidden="true">→</span></button>
          {h.atPick && (
            <button type="button" onClick={() => c.onOpenDraft?.(true)} className="btn btn-ghost btn-sm" title={t('hind.openAtPickHint')}>{t('hind.openAtPick')}</button>
          )}
        </div>
      )}
    </div>
  );
}

/** Banned heroes are not in the match: their portrait comes from the hero list. */
function BanPortrait({ c, id }: { c: RecapCtx; id: number }) {
  const h = c.heroById.get(id);
  return h ? <HeroPortrait hero={h} fill /> : null;
}

export function draftSlide(c: RecapCtx): Slide {
  const { t } = c.i18n;
  return {
    id: 'draft',
    title: t('slide.draft'),
    node: <div><Kicker>{t('slide.draft')}</Kicker><DraftBody c={c} /></div>,
    card: () => {
      const d = c.draft.status === 'ready' ? c.draft.value : null;
      const h = c.hindsight;
      const rows: RecapCardRow[] = h && c.me != null && h.rank !== 1 && h.alternatives.length
        ? [
          { hero: c.heroOf(c.m.players[c.me]), title: h.rank != null ? t('hind.cardMine', { name: heroName(c, c.m.players[c.me]), n: h.rank }) : heroName(c, c.m.players[c.me]), value: `${Math.round(h.win * 100)}%` },
          ...h.alternatives.map((x) => {
            const hero = c.heroById.get(x.heroId);
            const diff = Math.round(x.win * 100) - Math.round(h.win * 100);
            return { hero, title: hero ? c.i18n.heroName(hero) : `#${x.heroId}`, value: `${Math.round(x.win * 100)}%`, tone: diff > 0 ? ('pos' as const) : diff < 0 ? ('neg' as const) : undefined };
          }),
        ]
        : d ? side(c).order.flatMap((radiant) => edgeRows(c, d.win, radiant).slice(0, 2).map((x) => ({
          hero: c.heroOf(x.a), title: `${heroName(c, x.a)} vs ${heroName(c, x.b)}`, value: `+${x.pts.toFixed(1)}%`, tone: toneOf(c, radiant),
        }))) : [];
      return {
        kicker: t('slide.draft'),
        title: d ? draftSentence(c, d.win) : t('slide.draft'),
        subtitle: d ? (() => { const [a, b] = side(c).order; const [pa, pb] = side(c).pair(Math.round(d.win.chance * 100), 100 - Math.round(d.win.chance * 100)); return `${teamName(c, a)} ${pa}% — ${pb}% ${teamName(c, b)}`; })() : undefined,
        teams: cardTeams(c),
        rows,
        ...c.card,
      };
    },
  };
}

/* ---------- 3. game flow ---------- */

const OBJ_LABEL: Record<MatchObjective['kind'], StringKey | null> = { roshan: 'flow.roshan', tower: null, barracks: null, firstblood: null, ancient: null };

function swingText(c: RecapCtx, s: Swing): string {
  const { t, lang } = c.i18n;
  const parts: string[] = [];
  if (s.fight) parts.push(t('flow.fight', s.delta > 0 ? { a: s.fight.direDeaths, b: s.fight.radiantDeaths } : { a: s.fight.radiantDeaths, b: s.fight.direDeaths }));
  if (s.roshan) parts.push(t('flow.roshan'));
  if (s.towers) parts.push(t('flow.towers', { n: s.towers }));
  if (s.barracks) parts.push(t('flow.rax', { n: s.barracks }));
  const what = parts.length ? parts.join(' + ') : t('flow.pressure');
  return `${s.from}:00–${s.to}:00 — ${what}: ${teamName(c, s.delta > 0)} +${kGold(s.delta, lang)}`;
}

/** A row a key moment points at: bring it into view once its slide has opened. */
function useFocusScroll<T extends HTMLElement>(focused: boolean, n: number | null | undefined) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!focused || n == null) return;
    scrollOnce(`row-${n}`, () => ref.current, 500, 'center');
  }, [focused, n]);
  return ref;
}

/** `values`: the lead of the good side (yours, else Radiant's) — up = ahead. */
function GoldChart({ c, values }: { c: RecapCtx; values: number[] }) {
  const { t, lang } = c.i18n;
  const P = side(c);
  const [first, second] = P.order;
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = 220, PADL = 44, PADB = 22;
  const iw = W - PADL - 8, ih = H - PADB - 8;
  const max = Math.max(1000, ...values.map(Math.abs));
  const x = (i: number) => PADL + (i / Math.max(1, values.length - 1)) * iw;
  const y = (v: number) => 8 + ih / 2 - (v / max) * (ih / 2);
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const area = `${line}L${x(values.length - 1)},${y(0)}L${x(0)},${y(0)}Z`;
  const objs = c.m.objectives.filter((o) => o.kind !== 'firstblood' && o.time >= 0);
  const ticks = values.map((_, i) => i).filter((i) => i > 0 && i % 10 === 0);
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - PADL) / iw) * (values.length - 1));
    setHover(Math.max(0, Math.min(values.length - 1, i)));
  };
  const hv = hover != null ? values[hover] : null;
  return (
    <div className="relative mt-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full touch-pan-y" onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={t('flow.tableTitle')}>
        <defs>
          <clipPath id="gc-top"><rect x={PADL} y={0} width={iw} height={y(0)} /></clipPath>
          <clipPath id="gc-bot"><rect x={PADL} y={y(0)} width={iw} height={H} /></clipPath>
        </defs>
        {[max, 0, -max].map((v) => (
          <g key={v}>
            <line x1={PADL} x2={W - 8} y1={y(v)} y2={y(v)} stroke="var(--color-line)" strokeWidth={v === 0 ? 1.5 : 1} strokeDasharray={v === 0 ? undefined : '3 4'} />
            <text x={PADL - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--color-muted)">{v === 0 ? '0' : `${v > 0 ? '+' : '−'}${kGold(v, lang)}`}</text>
          </g>
        ))}
        {ticks.map((i) => <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fontSize="11" fill="var(--color-muted)">{i}′</text>)}
        <path d={area} fill="var(--color-pos)" fillOpacity="0.22" clipPath="url(#gc-top)" />
        <path d={area} fill="var(--color-neg)" fillOpacity="0.22" clipPath="url(#gc-bot)" />
        <path d={line} fill="none" stroke="var(--color-ink)" strokeWidth="2" strokeLinejoin="round" />
        {objs.map((o, k) => c.focusTime != null && Math.abs(o.time - c.focusTime) <= 1 && (
          <circle key={`f${k}`} cx={x(o.time / 60)} cy={P.ours(o.radiant) ? 14 : H - PADB - 6} r={10} fill="none" stroke="var(--color-accent)" strokeWidth="2" className="chart-pulse" />
        ))}
        {objs.map((o, k) => (
          <circle key={k} cx={x(o.time / 60)} cy={P.ours(o.radiant) ? 14 : H - PADB - 6} r={o.kind === 'roshan' ? 5 : o.kind === 'tower' ? 3 : 4}
            fill={o.kind === 'roshan' ? 'var(--color-accent)' : fillTone(c, o.radiant)} stroke="var(--color-surface)" strokeWidth="2">
            <title>{`${Math.floor(o.time / 60)}:${String(o.time % 60).padStart(2, '0')} ${teamName(c, o.radiant)} · ${OBJ_LABEL[o.kind] ? t(OBJ_LABEL[o.kind]!) : o.kind}`}</title>
          </circle>
        ))}
        {c.focusTime != null && c.focusTime >= 0 && (() => {
          // the end of the game can fall after the last whole minute: keep the marker on the chart
          const fm = Math.min(c.focusTime / 60, values.length - 1);
          const right = fm > values.length / 2;
          return (
            <g pointerEvents="none">
              <line x1={x(fm)} x2={x(fm)} y1={8} y2={H - PADB} stroke="var(--color-accent)" strokeWidth="2" strokeDasharray="4 3" />
              <text x={x(fm)} y={H - PADB - 4} dx={right ? -4 : 4} textAnchor={right ? 'end' : 'start'} fontSize="11" fontWeight="600" fill="var(--color-accent)">{clock(c.focusTime)}</text>
            </g>
          );
        })()}
        {hover != null && hv != null && (
          <g pointerEvents="none">
            <line x1={x(hover)} x2={x(hover)} y1={8} y2={H - PADB} stroke="var(--color-muted)" strokeWidth="1" />
            <circle cx={x(hover)} cy={y(hv)} r="4.5" fill="var(--color-ink)" stroke="var(--color-surface)" strokeWidth="2" />
          </g>
        )}
      </svg>
      {hover != null && hv != null && (
        <div className="pointer-events-none absolute top-0 rounded-md border border-line bg-bg px-2 py-1 text-[12px] text-ink shadow-lg"
          style={{ left: `${(x(hover) / W) * 100}%`, transform: `translateX(${hover > values.length / 2 ? '-105%' : '5%'})` }}>
          {P.say('flow.at', hv >= 0 ? first : second, { min: hover, gold: kGold(hv, lang) })}
        </div>
      )}
      <div className="mt-1 flex justify-between text-[11px]">
        <span className="text-pos">▲ {P.say('flow.ahead', first)}</span>
        <span className="text-neg">▼ {P.say('flow.ahead', second)}</span>
      </div>
      <table className="sr-only">
        <caption>{t('flow.tableTitle')}</caption>
        <tbody>{values.map((v, i) => <tr key={i}><td>{i}</td><td>{v}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

function SwingRow({ c, s }: { c: RecapCtx; s: Swing }) {
  const focused = c.focusTime != null && c.focusTime >= s.from * 60 && c.focusTime <= s.to * 60;
  const ref = useFocusScroll<HTMLLIElement>(focused, c.focusN);
  return (
    <li ref={ref} className={`panel-2 flex items-start gap-2 px-3 py-2 text-[13px] leading-[18px] text-ink ${focused ? 'moment-focus' : ''}`}>
      <span className={`mt-1 h-2 w-2 flex-none rounded-full ${bgTone(c, s.delta > 0)}`} aria-hidden="true" />
      {swingText(c, s)}
    </li>
  );
}

function FlowBody({ c }: { c: RecapCtx }) {
  const { t } = c.i18n;
  const [kind, setKind] = useState<'gold' | 'xp'>('gold');
  const raw = kind === 'gold' ? c.m.goldAdv : c.m.xpAdv;
  const sign = side(c).sign;
  const values = useMemo(() => (raw && sign < 0 ? raw.map((v) => -v) : raw), [raw, sign]);
  const inSwing = c.focusTime != null && c.swings.some((s) => c.focusTime! >= s.from * 60 && c.focusTime! <= s.to * 60);
  const chartRef = useFocusScroll<HTMLDivElement>(c.focusTime != null && !inSwing, c.focusN);
  if (!c.m.goldAdv) return <p className="notice mt-4">{t('flow.unparsed')}</p>;
  return (
    <>
      <Headline>{coverHeadline(c)}</Headline>
      <div className="seg seg-sm mt-3 w-fit" role="tablist">
        {(['gold', 'xp'] as const).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)} className={`seg-btn ${kind === k ? 'is-active' : ''}`}>{t(k === 'gold' ? 'flow.gold' : 'flow.xp')}</button>
        ))}
      </div>
      <div ref={chartRef} className="scroll-mt-24">{values && <GoldChart c={c} values={values} />}</div>
      <h4 className="label mb-2 mt-4">{t('flow.swings')}</h4>
      {c.swings.length ? (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
          {c.swings.map((s) => <SwingRow key={s.from} c={c} s={s} />)}
        </ul>
      ) : <p className="text-[13px] text-muted">{t('flow.noSwings')}</p>}
    </>
  );
}

/** The gold graph on a card: the good side's lead, up = ahead. */
function goldCardChart(c: RecapCtx) {
  if (!c.m.goldAdv) return undefined;
  const P = side(c);
  return { values: c.m.goldAdv.map((v) => v * P.sign), topLabel: P.say('flow.ahead', P.order[0]), bottomLabel: P.say('flow.ahead', P.order[1]) };
}

export function flowSlide(c: RecapCtx): Slide {
  const { t } = c.i18n;
  return {
    id: 'flow',
    title: t('slide.flow'),
    node: <div><Kicker>{t('slide.flow')}</Kicker><FlowBody c={c} /></div>,
    card: () => ({
      kicker: t('slide.flow'),
      title: coverHeadline(c),
      subtitle: c.swings[0] ? swingText(c, [...c.swings].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0]) : undefined,
      chart: goldCardChart(c),
      rows: c.swings.map((s) => ({ title: swingText(c, s).split(' — ')[1] ?? '', sub: `${s.from}:00–${s.to}:00`, value: `${side(c).ours(s.delta > 0) ? '▲' : '▼'} ${kGold(s.delta, c.i18n.lang)}`, tone: toneOf(c, s.delta > 0) })),
      ...c.card,
    }),
  };
}

/* ---------- 6. economy ---------- */

/** Net worth against the STRATZ norm at the end minute, or null without one. */
function nwNorm(c: RecapCtx, p: MatchPlayer): NormCompare | null {
  if (c.norms.status !== 'ready') return null;
  const n = c.norms.value(p);
  const pos = c.pos.get(p.slot);
  if (!n || !pos) return null;
  return compareToNorm(c.m, p, pos, n.file).find((x) => x.key === 'nw') ?? null;
}

const pctText = (diff: number) => `${diff >= 0 ? '+' : '−'}${Math.abs(Math.round(diff * 100))}%`;

function gpmText(c: RecapCtx, p: MatchPlayer): string {
  const { t } = c.i18n;
  const n = nwNorm(c, p);
  if (n) return `${t('eco.gpm', { gpm: p.gpm })} · ${n.even ? t('eco.normEven') : t('eco.vsNorm', { pct: pctText(n.diff) })}`;
  // OpenDota's benchmarks mix in normal games: not for Turbo
  if (c.turbo) return t('eco.gpm', { gpm: p.gpm });
  const pct = p.bench.gpm;
  if (pct == null) return t('eco.gpm', { gpm: p.gpm });
  if (pct >= 0.5) return t('eco.gpmPct', { gpm: p.gpm, pct: Math.max(1, Math.round((1 - pct) * 100)) });
  if (pct <= 0.25) return t('eco.gpmLow', { gpm: p.gpm });
  return t('eco.gpm', { gpm: p.gpm });
}

function ecoTone(c: RecapCtx, p: MatchPlayer): string {
  const n = nwNorm(c, p);
  if (n) return n.even ? 'text-muted' : n.good ? 'text-pos' : 'text-neg';
  if (c.turbo) return 'text-muted';
  return p.bench.gpm != null && p.bench.gpm <= 0.25 ? 'text-neg' : p.bench.gpm != null && p.bench.gpm >= 0.75 ? 'text-pos' : 'text-muted';
}

function ecoLines(c: RecapCtx): string[] {
  const { t, lang } = c.i18n;
  const e = c.economy;
  const share = (c.m.radiantWin ? e.radiant.share : e.dire.share).get(e.carried.slot) ?? 0;
  return [
    t('eco.carried', { hero: heroName(c, e.carried), pct: Math.round(share * 100) }),
    t('eco.leader', { hero: heroName(c, e.leader), nw: kGold(e.leader.netWorth, lang) }),
  ];
}

/**
 * A player's gold minute by minute, on one scale for all ten (so the shapes
 * compare, and the end of the line is the old net-worth bar); the minute under
 * the pointer is shared by every row.
 */
function GoldSpark({ p, max, n, hover, onHover, tone }: { p: MatchPlayer; max: number; n: number; hover: number | null; onHover: (m: number | null) => void; tone: string }) {
  const g = p.goldT;
  if (!g || g.length < 2 || n < 1) return null;
  const W = 240, H = 28;
  const px = (i: number) => (i / n) * W;
  const py = (v: number) => H - 2 - (v / max) * (H - 4);
  const line = g.map((v, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)},${py(v).toFixed(1)}`).join('');
  const hi = hover != null ? Math.min(hover, g.length - 1) : null;
  return (
    <div className="relative mt-1 h-7 w-full touch-pan-y" onPointerMove={(e) => onHover(minuteAt(e, n))} onPointerDown={(e) => onHover(minuteAt(e, n))} onPointerLeave={() => onHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-full w-full" aria-hidden="true">
        <path d={`${line}L${px(g.length - 1)},${H}L0,${H}Z`} fill={tone} fillOpacity="0.14" />
        <path d={line} fill="none" stroke={tone} strokeWidth="1.75" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        {hi != null && <line x1={px(hi)} x2={px(hi)} y1={0} y2={H} stroke="var(--color-muted)" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
      </svg>
      {hi != null && (
        <i className="pointer-events-none absolute block h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface"
          style={{ left: `${(px(hi) / W) * 100}%`, top: `${(py(g[hi]) / H) * 100}%`, background: tone }} />
      )}
    </div>
  );
}

function EconomyBody({ c }: { c: RecapCtx }) {
  const { t, lang } = c.i18n;
  const e = c.economy;
  const maxNw = Math.max(...c.m.players.map((p) => p.netWorth), 1);
  const total = e.radiant.netWorth + e.dire.netWorth || 1;
  const [nw1, nw2] = side(c).pair(e.radiant.netWorth, e.dire.netWorth);
  const [l1, l2] = ecoLines(c);
  const [hover, setHover] = useState<number | null>(null);
  const spanMin = Math.max(0, ...c.m.players.map((p) => (p.goldT?.length ?? 1) - 1));
  const goldMax = Math.max(1, ...c.m.players.flatMap((p) => p.goldT ?? []));
  const hasSpark = spanMin > 0 && c.m.players.some((p) => p.goldT);
  const goldAt = (p: MatchPlayer) => (hover != null && p.goldT ? p.goldT[Math.min(hover, p.goldT.length - 1)] : null);
  return (
    <>
      <Headline>{l1}</Headline>
      <p className="mt-1 text-[14px] leading-5 text-muted">{l2}</p>
      <div className="mt-3 text-[12px] text-muted">{t('eco.teamShare', { a: kGold(nw1, lang), b: kGold(nw2, lang) })}</div>
      <div className="mt-1 flex h-2 gap-[2px] overflow-hidden rounded-full">
        <i className="block h-full rounded-l-full bg-pos" style={{ width: `${(nw1 / total) * 100}%` }} />
        <i className="block h-full flex-1 rounded-r-full bg-neg" />
      </div>
      {hasSpark && (
        <div className={`mt-3 text-[12px] ${hover != null ? 'font-semibold text-accent' : 'text-muted'}`}>
          {hover != null ? t('eco.sparkAt', { min: hover }) : t('eco.sparkHint')}
        </div>
      )}
      <div className={`${hasSpark ? 'mt-2' : 'mt-4'} grid gap-4 lg:grid-cols-2`}>
        {side(c).order.map((radiant) => (
          <div key={String(radiant)}>
            <h4 className={`label mb-2 ${textTone(c, radiant)}`}>{teamName(c, radiant)}</h4>
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
              {c.m.players.filter((p) => p.radiant === radiant).sort((a, b) => b.netWorth - a.netWorth).map((p) => (
                <li key={p.slot} className={`panel-2 flex items-center gap-2 px-2 py-1.5 ${c.me === p.slot ? '!border-accent' : ''}`}>
                  <Portrait c={c} p={p} size={32} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[13px] font-semibold text-ink">{heroName(c, p)}{p.name ? <span className="font-normal text-muted"> · {p.name}</span> : null}</span>
                      <span className={`tnum text-[13px] font-semibold ${goldAt(p) != null ? 'text-accent' : 'text-ink'}`}>{kGold(goldAt(p) ?? p.netWorth, lang)}</span>
                    </div>
                    {hasSpark && p.goldT ? <GoldSpark p={p} max={goldMax} n={spanMin} hover={hover} onHover={setHover} tone={fillTone(c, radiant)} /> : (
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface">
                        <i className={`block h-full rounded-full ${bgTone(c, radiant)}`} style={{ width: `${(p.netWorth / maxNw) * 100}%` }} />
                      </div>
                    )}
                    <div className={`mt-0.5 truncate text-[11px] leading-[14px] ${ecoTone(c, p)}`}>{gpmText(c, p)}</div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <Note>{c.turbo ? t('eco.noteTurbo') : c.norms.status === 'ready' && c.m.players.some((p) => nwNorm(c, p)) ? t('eco.noteNorm') : t('eco.note')}</Note>
    </>
  );
}

export function economySlide(c: RecapCtx): Slide {
  const { t, lang } = c.i18n;
  return {
    id: 'economy',
    title: t('slide.economy'),
    node: <div><Kicker>{t('slide.economy')}</Kicker><EconomyBody c={c} /></div>,
    card: () => ({
      kicker: t('slide.economy'),
      title: ecoLines(c)[0],
      subtitle: (() => { const [a, b] = side(c).pair(c.economy.radiant.netWorth, c.economy.dire.netWorth); return t('eco.teamShare', { a: kGold(a, lang), b: kGold(b, lang) }); })(),
      rows: [...c.m.players].sort((a, b) => b.netWorth - a.netWorth).slice(0, 6).map((p) => ({
        hero: c.heroOf(p), title: heroName(c, p), sub: gpmText(c, p), value: kGold(p.netWorth, lang), tone: toneOf(c, p.radiant),
      })),
      ...c.card,
    }),
  };
}

/* ---------- 6b. pace by minute ---------- */

/** Every player's stretches against their norm (null while the norms load or without them). */
function paceRows(c: RecapCtx, metric: PaceMetric): PaceRow[] | null {
  if (c.norms.status !== 'ready') return null;
  const normOf = c.norms.value;
  return pace(c.m, metric, (p) => {
    const n = normOf(p);
    const pos = c.pos.get(p.slot);
    return n && pos ? { file: n.file, pos } : null;
  });
}

/** The ten in the order shown: the good side first, each by position. */
function paceOrder(c: RecapCtx, rows: PaceRow[]): { radiant: boolean; rows: PaceRow[] }[] {
  const posOf = (slot: number) => c.pos.get(slot) ?? 9;
  return side(c).order.map((radiant) => ({
    radiant,
    rows: rows.filter((r) => c.m.players[r.slot].radiant === radiant).sort((a, b) => posOf(a.slot) - posOf(b.slot)),
  }));
}

function paceHead(c: RecapCtx, rows: PaceRow[]): string {
  const { t } = c.i18n;
  const mine = c.me != null ? rows.filter((r) => r.slot === c.me) : [];
  const pct = (d: number) => pctText(d);
  if (mine.length) {
    const { worst } = paceExtremes(mine);
    const hero = heroName(c, c.m.players[c.me!]);
    if (!worst) return t('pace.headNone');
    if (worst.cell.diff! > -PACE.even) return t('pace.headFine', { hero });
    return t('pace.headWorst', { hero, a: worst.cell.from, b: worst.cell.to, pct: pct(worst.cell.diff!) });
  }
  const { best } = paceExtremes(rows);
  if (!best) return t('pace.headNone');
  return t('pace.headBest', { hero: heroName(c, c.m.players[best.slot]), a: best.cell.from, b: best.cell.to, pct: pct(best.cell.diff!) });
}

/** A cell's colour: grey around the norm, then green above / red below, deeper up to ±60%. */
function paceFill(cell: PaceCell): string {
  if (cell.diff == null) return 'var(--color-surface)';
  if (Math.abs(cell.diff) < PACE.even) return 'var(--color-surface-2)';
  const k = Math.min(1, Math.abs(cell.diff) / 0.6);
  return `color-mix(in srgb, var(${cell.diff > 0 ? '--color-pos' : '--color-neg'}) ${Math.round(18 + 62 * k)}%, var(--color-surface-2))`;
}

function PaceBody({ c }: { c: RecapCtx }) {
  const { t, number } = c.i18n;
  const [metric, setMetric] = useState<PaceMetric>('gold');
  const [sel, setSel] = useState<{ slot: number; i: number } | null>(null);
  const [pinned, setPinned] = useState(false);
  const rows = useMemo(() => paceRows(c, metric), [c, metric]);
  if (c.norms.status === 'loading') return <div className="mt-5"><DiamondLoader label={t('norm.loading')} /></div>;
  if (!rows || !rows.length) return <p className="notice mt-4">{t('pace.none')}</p>;
  const cols = rows[0].cells;
  const groups = paceOrder(c, rows);
  const selRow = sel && rows.find((r) => r.slot === sel.slot);
  const selCell = selRow?.cells[sel!.i];
  const unit = (v: number) => t(`pace.u.${metric}` as StringKey, { v: number(Math.round(v)) });
  const readout = selCell && selRow ? (() => {
    const hero = heroName(c, c.m.players[selRow.slot]);
    return selCell.norm != null && selCell.diff != null
      ? t('pace.cell', { hero, a: selCell.from, b: selCell.to, v: unit(selCell.value), n: unit(selCell.norm), pct: Math.abs(selCell.diff) < PACE.even ? t('norm.even') : pctText(selCell.diff) })
      : t('pace.cellNoNorm', { hero, a: selCell.from, b: selCell.to, v: unit(selCell.value) });
  })() : null;
  const grid = { gridTemplateColumns: `fit-content(9.5rem) repeat(${cols.length}, minmax(0, 1fr))` };
  return (
    <>
      <Headline>{paceHead(c, rows)}</Headline>
      <p className="mt-1 text-[12px] leading-[16px] text-muted">{t('pace.sub')}</p>
      <div className="seg seg-sm mt-3 w-fit" role="tablist">
        {PACE_METRICS.map((k) => (
          <button key={k} type="button" role="tab" aria-selected={metric === k} onClick={() => setMetric(k)} className={`seg-btn ${metric === k ? 'is-active' : ''}`}>{t(`pace.m.${k}` as StringKey)}</button>
        ))}
      </div>
      <div className="mt-3 grid gap-[3px]" style={grid} onPointerLeave={() => { if (!pinned) setSel(null); }}>
        <span />
        {cols.map((x) => <span key={x.to} className="tnum pb-0.5 text-center text-[10px] leading-3 text-muted">{x.to}′</span>)}
        {groups.map((g) => [
          <span key={`h${g.radiant}`} className={`label col-span-full mt-1.5 ${textTone(c, g.radiant)}`}>{teamName(c, g.radiant)}</span>,
          ...g.rows.map((r) => {
            const p = c.m.players[r.slot];
            return [
              <span key={`n${r.slot}`} className="flex min-w-0 items-center gap-1.5 pr-1">
                <Portrait c={c} p={p} size={22} ring={c.me === r.slot} />
                <span className={`hidden truncate text-[12px] sm:inline ${c.me === r.slot ? 'font-semibold text-accent' : 'text-ink'}`}>{heroName(c, p)}</span>
              </span>,
              ...r.cells.map((cell, i) => {
                const on = sel?.slot === r.slot && sel.i === i;
                return (
                  <button key={`${r.slot}-${i}`} type="button" aria-label={`${heroName(c, p)} ${cell.from}–${cell.to}`} aria-pressed={on}
                    onPointerEnter={(e) => { if (e.pointerType === 'mouse' && !pinned) setSel({ slot: r.slot, i }); }}
                    onClick={() => { if (on && pinned) { setPinned(false); setSel(null); } else { setPinned(true); setSel({ slot: r.slot, i }); } }}
                    className={`h-6 rounded-[4px] transition-[outline-color] ${on ? 'outline outline-2 outline-offset-1 outline-ink' : 'outline-transparent'} ${cell.diff == null ? 'border border-dashed border-line' : ''}`}
                    style={{ background: paceFill(cell) }} />
                );
              }),
            ];
          }),
        ])}
      </div>
      <div className={`mt-2 min-h-[18px] text-[12px] leading-[18px] ${readout ? 'text-ink' : 'text-muted'}`} aria-live="polite">{readout ?? t('pace.hint')}</div>
      <div className="mt-2 flex items-center gap-2 text-[11px] text-muted" aria-hidden="true">
        <span>{t('pace.low')}</span>
        <i className="block h-1.5 w-28 rounded-full" style={{ background: 'linear-gradient(90deg, color-mix(in srgb, var(--color-neg) 80%, var(--color-surface-2)), var(--color-surface-2) 50%, color-mix(in srgb, var(--color-pos) 80%, var(--color-surface-2)))' }} />
        <span>{t('pace.high')}</span>
      </div>
      <Note>{t('pace.note')}</Note>
    </>
  );
}

export function paceSlide(c: RecapCtx): Slide {
  const { t } = c.i18n;
  return {
    id: 'pace',
    title: t('slide.pace'),
    node: <div><Kicker>{t('slide.pace')}</Kicker><PaceBody c={c} /></div>,
    card: () => {
      const rows = paceRows(c, 'gold') ?? [];
      const avg = (r: PaceRow) => { const d = r.cells.flatMap((x) => (x.diff == null ? [] : [x.diff])); return d.length ? d.reduce((a, b) => a + b, 0) / d.length : null; };
      return {
        kicker: t('slide.pace'),
        title: rows.length ? paceHead(c, rows) : t('pace.none'),
        subtitle: t('pace.sub'),
        rows: rows.flatMap((r) => { const a = avg(r); return a == null ? [] : [{ r, a }]; }).sort((x, y) => y.a - x.a).slice(0, 6).map(({ r, a }) => {
          const { best, worst } = paceExtremes([r]);
          return {
            hero: c.heroOf(c.m.players[r.slot]),
            title: heroName(c, c.m.players[r.slot]),
            sub: best && worst ? t('pace.cardSub', { a: best.cell.from, b: best.cell.to, c: worst.cell.from, d: worst.cell.to }) : '',
            value: Math.abs(a) < PACE.even ? '≈' : pctText(a),
            tone: (Math.abs(a) < PACE.even ? 'muted' : a > 0 ? 'pos' : 'neg') as 'muted' | 'pos' | 'neg',
          };
        }),
        ...c.card,
      };
    },
  };
}

/* ---------- 7. items ---------- */

/** Short label of a doubtful purchase ("Not needed") and why. */
function flagText(c: RecapCtx, r: PurchaseRow, heroLabel: string): { tag: string; why: string } | null {
  const { t } = c.i18n;
  if (r.flag === 'notNeeded') return { tag: t('bs.flag.notNeeded'), why: t(`bs.why.${r.why}` as StringKey) };
  if (r.flag === 'wasted') return { tag: t('bs.flag.wasted'), why: t('bs.why.wasted', { n: r.beforeEnd ?? 0 }) };
  if (r.flag === 'rare') return { tag: t('bs.flag.rare'), why: t('bs.why.rare', { hero: heroLabel }) };
  return null;
}

function PlayerPicker({ c, value, onChange, label }: { c: RecapCtx; value: number; onChange: (slot: number) => void; label: string }) {
  return (
    <div>
      <div className="label mb-1.5">{label}</div>
      <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={label}>
        {c.m.players.map((p) => (
          <button key={p.slot} type="button" role="radio" aria-checked={value === p.slot} onClick={() => onChange(p.slot)} title={heroName(c, p)}
            className={`h-9 w-9 overflow-hidden rounded-md border-b-2 ${borderTone(c, p.radiant)} ${value === p.slot ? 'ring-2 ring-accent' : 'opacity-60 hover:opacity-100'}`}>
            {c.heroOf(p) && <HeroPortrait hero={c.heroOf(p)!} fill />}
          </button>
        ))}
      </div>
    </div>
  );
}

function BuildBody({ c }: { c: RecapCtx }) {
  const { t } = c.i18n;
  const p = c.m.players[c.buildSlot];
  const pos = c.pos.get(p.slot);
  return (
    <>
      {c.me == null && <div className="mt-3"><PlayerPicker c={c} value={c.buildSlot} onChange={c.setBuildSlot} label={t('bs.pick')} /></div>}
      <div className="mt-3 flex items-center gap-3">
        <Portrait c={c} p={p} size={44} />
        <div className="min-w-0">
          <Headline>{t('bs.title', { hero: heroName(c, p) })}</Headline>
          {pos && <div className="text-[12px] text-muted">{t('bs.pos', { n: pos })}{c.posGuessed ? ` (${t('match.posGuess')})` : ''}</div>}
        </div>
      </div>
      {c.build.status === 'loading' && <div className="mt-5"><DiamondLoader label={t('bs.loading')} /></div>}
      {(c.build.status === 'none' || c.build.status === 'error') && <p className="notice mt-4">{t('bs.none')}</p>}
      {c.build.status === 'ready' && (() => {
        const { review, itemName } = c.build.value;
        return (
          <>
            <p className={`mt-3 text-[14px] font-semibold ${review.mistakes ? 'text-neg' : 'text-pos'}`}>
              {review.mistakes ? t('bs.mistakes', { n: review.mistakes }) : t('bs.clean')}
            </p>
            {review.rows.length === 0 && <p className="mt-2 text-[13px] text-muted">{t('bs.empty')}</p>}
            <ul className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-1.5 sm:grid-cols-2">
              {review.rows.map((r) => {
                const f = flagText(c, r, heroName(c, p));
                return (
                  <li key={r.key} className={`panel-2 flex items-center gap-2.5 px-2 py-1.5 ${f ? '!border-neg/50 sm:col-span-2' : ''}`}>
                    <span className="h-[30px] w-[41px] flex-none overflow-hidden rounded">
                      <img src={itemImg(r.key)} alt="" width={41} height={30} loading="lazy" className="h-full w-full object-cover" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold text-ink">{itemName(r.key)}</div>
                      {f && <div className="text-[11px] leading-[14px] text-muted">{f.why}</div>}
                    </div>
                    {f && <span className="flex-none rounded-md bg-neg/15 px-1.5 py-0.5 text-[11px] font-semibold text-neg">{f.tag}</span>}
                    {r.minute != null && <span className="tnum flex-none whitespace-nowrap text-right text-[12px] text-muted">{t('bs.at', { n: r.minute })}</span>}
                  </li>
                );
              })}
            </ul>
            {!review.timed && <Note>{t('bs.noTimes')}</Note>}
            <Note>{t('bs.note')}{c.turbo ? ` ${t('bs.noteTurbo')}` : ''}</Note>
          </>
        );
      })()}
    </>
  );
}

export function buildSlide(c: RecapCtx): Slide {
  const { t } = c.i18n;
  const p = c.m.players[c.buildSlot];
  return {
    id: 'build',
    title: t('slide.build'),
    node: <div><Kicker>{t('slide.build')}</Kicker><BuildBody c={c} /></div>,
    card: () => {
      const review = c.build.status === 'ready' ? c.build.value.review : null;
      const name = (k: string) => (c.build.status === 'ready' ? c.build.value.itemName(k) : k);
      // mistakes first, then the rest in purchase order
      const list = review ? [...review.rows.filter((r) => r.flag), ...review.rows.filter((r) => !r.flag)].slice(0, 7) : [];
      const rows: RecapCardRow[] = list.map((r) => {
        const f = flagText(c, r, heroName(c, p));
        return { title: name(r.key), sub: f ? f.why : undefined, value: f ? f.tag : r.minute != null ? t('bs.at', { n: r.minute }) : '', tone: f ? 'neg' : 'muted' };
      });
      const subtitle = review ? (review.mistakes ? t('bs.mistakes', { n: review.mistakes }) : t('bs.clean')) : undefined;
      return { kicker: t('slide.build'), title: t('bs.title', { hero: heroName(c, p) }), subtitle, rows: [{ hero: c.heroOf(p), title: heroName(c, p), sub: c.pos.get(p.slot) ? t('bs.pos', { n: c.pos.get(p.slot)! }) : undefined }, ...rows], ...c.card };
    },
  };
}

/* ---------- 9. awards ---------- */

function awardValue(c: RecapCtx, a: Award): string {
  const { t, number } = c.i18n;
  if (a.id === 'mvp') return t('award.mvp.v');
  const v = a.id === 'team' ? Math.round(a.value * 100) : a.id === 'control' ? Math.round(a.value) : number(Math.round(a.value));
  return t(`award.${a.id}.v` as StringKey, { v });
}

/** The player's nickname; the hero for a hidden profile. */
const playerName = (c: RecapCtx, p: MatchPlayer) => p.name?.trim() || heroName(c, p);
/** "value · Hero" when the nickname is shown, so the hero is still named. */
const awardSub = (c: RecapCtx, a: Award, p: MatchPlayer) => (p.name?.trim() ? `${awardValue(c, a)} · ${heroName(c, p)}` : awardValue(c, a));

export function awardsSlide(c: RecapCtx): Slide {
  const { t } = c.i18n;
  const mvp = c.awards.find((a) => a.id === 'mvp');
  const title = mvp ? `${t('award.mvp')}: ${playerName(c, c.m.players[mvp.slot])}` : t('slide.awards');
  return {
    id: 'awards',
    title: t('slide.awards'),
    node: (
      <div>
        <Kicker>{t('slide.awards')}</Kicker>
        <Headline>{title}</Headline>
        <ul className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">
          {c.awards.map((a) => {
            const p = c.m.players[a.slot];
            return (
              <li key={a.id} className={`panel-2 flex items-center gap-3 p-2.5 ${a.id === 'mvp' ? '!border-accent sm:col-span-2' : ''} ${c.me === a.slot ? 'ring-1 ring-accent' : ''}`}>
                <Portrait c={c} p={p} size={a.id === 'mvp' ? 52 : 40} />
                <div className="min-w-0">
                  <div className={`text-[12px] font-semibold uppercase tracking-[0.06em] ${a.id === 'mvp' ? 'text-accent' : 'text-muted'}`}>{t(`award.${a.id}` as StringKey)}</div>
                  <div className="truncate text-[14px] font-semibold text-ink">{playerName(c, p)}{c.me === a.slot ? ` · ${t('match.you')}` : ''}</div>
                  <div className="line-clamp-2 text-[12px] leading-4 text-muted">{awardSub(c, a, p)}</div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    ),
    card: () => ({
      kicker: t('slide.awards'),
      title,
      rows: c.awards.slice(0, 7).map((a) => {
        const p = c.m.players[a.slot];
        return { hero: c.heroOf(p), title: `${t(`award.${a.id}` as StringKey)} · ${playerName(c, p)}`, sub: awardSub(c, a, p), tone: 'accent' as const };
      }),
      ...c.card,
    }),
  };
}

/* ---------- shared bits for v2 ---------- */

/** Game time; before the horn "-0:13" (a fight at the runes is not at 0:00). */
const clock = (sec: number) => { const a = Math.abs(Math.round(sec)); return `${sec < 0 ? '-' : ''}${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`; };
const names = (c: RecapCtx, slots: number[]) => slots.map((s) => heroName(c, c.m.players[s])).join(', ');

function Faces({ c, slots, size = 28, dim }: { c: RecapCtx; slots: number[]; size?: number; dim?: boolean }) {
  return (
    <span className="flex flex-wrap gap-1">
      {slots.map((s) => (
        <span key={s} title={heroName(c, c.m.players[s])} className={`overflow-hidden rounded-md border-b-2 ${borderTone(c, c.m.players[s].radiant)} ${dim ? 'opacity-60 grayscale' : ''} ${c.me === s ? 'ring-2 ring-accent' : ''}`} style={{ width: size, height: size }}>
          {c.heroOf(c.m.players[s]) && <HeroPortrait hero={c.heroOf(c.m.players[s])!} fill />}
        </span>
      ))}
    </span>
  );
}

/** "Juggernaut ✕ Lion": who killed whom in a fight, team colours, "me" in bold. */
function KillPair({ c, killer, victim, n }: { c: RecapCtx; killer: number; victim: number; n: number }) {
  const face = (slot: number, dead: boolean) => {
    const p = c.m.players[slot];
    const h = c.heroOf(p);
    return (
      <span className={`h-6 w-6 flex-none overflow-hidden rounded border-b-2 ${borderTone(c, p.radiant)} ${dead ? 'opacity-60 grayscale' : ''} ${c.me === slot ? 'ring-2 ring-accent' : ''}`}>
        {h && <HeroPortrait hero={h} fill />}
      </span>
    );
  };
  const nameOf = (slot: number) => <span className={`min-w-0 truncate ${c.me === slot ? 'font-semibold text-ink' : 'text-ink'}`}>{heroName(c, c.m.players[slot])}</span>;
  const label = `${heroName(c, c.m.players[killer])} → ${heroName(c, c.m.players[victim])}${n > 1 ? ` ×${n}` : ''}`;
  return (
    <li className="flex min-w-0 items-center gap-1.5 rounded-md bg-surface-2/60 px-1.5 py-1" aria-label={label} title={label}>
      {face(killer, false)}{nameOf(killer)}
      <span className="flex-none px-0.5 text-[13px] font-bold text-neg" aria-hidden="true">✕</span>
      {face(victim, true)}{nameOf(victim)}
      {n > 1 && <span className="tnum ml-auto flex-none text-[11px] font-semibold text-muted">×{n}</span>}
    </li>
  );
}

/* ---------- 3. laning ---------- */

function lanesHead(c: RecapCtx, l: Laning): string {
  const { t } = c.i18n;
  const r = l.lanes.filter((x) => x.winner === 'radiant').length;
  const d = l.lanes.filter((x) => x.winner === 'dire').length;
  if (r === d) { const [a, b] = side(c).pair(r, d); return t('lanes.headEven', { r: a, d: b }); }
  return side(c).say('lanes.head', r > d, { n: Math.max(r, d), total: l.lanes.length });
}

/** "won by Radiant" — or, for a chosen player, "won" / "lost" for their team. */
function laneVerdict(c: RecapCtx, x: LaneResult): string {
  return x.winner === 'even' ? c.i18n.t('lanes.even') : side(c).say('lanes.won', x.winner === 'radiant');
}

const laneTone = (c: RecapCtx, x: LaneResult) => (x.winner === 'even' ? 'muted' as const : toneOf(c, x.winner === 'radiant'));

function cs10Norm(c: RecapCtx, slot: number): number | null {
  if (c.norms.status !== 'ready') return null;
  const p = c.m.players[slot];
  const n = c.norms.value(p);
  const pos = c.pos.get(slot);
  return n && pos ? normAt(n.file, p.heroId, pos, 'cs', 10) : null;
}

/** The minute under the pointer on a chart `n` minutes wide (0…n). */
const minuteAt = (e: React.PointerEvent<Element>, n: number) => {
  const r = e.currentTarget.getBoundingClientRect();
  return Math.max(0, Math.min(n, Math.round(((e.clientX - r.left) / Math.max(1, r.width)) * n)));
};

/**
 * A lane's lead minute by minute: the cores' gold + XP (what decides the
 * lane), up = the side shown first (yours, else Radiant), as on the big chart.
 */
function LaneChart({ c, x, minute }: { c: RecapCtx; x: LaneResult; minute: number }) {
  const { t, lang } = c.i18n;
  const id = useId();
  const [hover, setHover] = useState<number | null>(null);
  const P = side(c);
  const core = (ps: LaneResult['radiant']) => [...ps].sort((a, b) => b.gold + b.xp - (a.gold + a.xp))[0];
  const [a, b] = P.pair(x.radiant, x.dire).map(core);
  const pa = a && c.m.players[a.slot];
  const pb = b && c.m.players[b.slot];
  if (!pa?.goldT || !pb?.goldT) return null;
  const val = (p: MatchPlayer, i: number) => (p.goldT?.[i] ?? 0) + (p.xpT?.[i] ?? 0);
  const values = Array.from({ length: minute + 1 }, (_, i) => val(pa, i) - val(pb, i));
  const W = 300, H = 56, PAD = 4;
  const max = Math.max(600, ...values.map(Math.abs));
  const px = (i: number) => (i / minute) * W;
  const py = (v: number) => PAD + (H / 2 - PAD) * (1 - v / max);
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)},${py(v).toFixed(1)}`).join('');
  const area = `${line}L${W},${py(0)}L0,${py(0)}Z`;
  const hv = hover != null ? values[hover] : null;
  const ahead = hv != null && hv !== 0 ? (hv > 0 ? pa : pb) : null;
  return (
    <div className="mt-2.5">
      <div className="relative" onPointerMove={(e) => setHover(minuteAt(e, minute))} onPointerDown={(e) => setHover(minuteAt(e, minute))} onPointerLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-14 w-full touch-pan-y" role="img" aria-label={t('lanes.chart')}>
          <defs>
            <clipPath id={`${id}t`}><rect x={0} y={0} width={W} height={py(0)} /></clipPath>
            <clipPath id={`${id}b`}><rect x={0} y={py(0)} width={W} height={H} /></clipPath>
          </defs>
          <line x1={0} x2={W} y1={py(0)} y2={py(0)} stroke="var(--color-line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          <path d={area} fill="var(--color-pos)" fillOpacity="0.22" clipPath={`url(#${id}t)`} />
          <path d={area} fill="var(--color-neg)" fillOpacity="0.22" clipPath={`url(#${id}b)`} />
          <path d={line} fill="none" stroke="var(--color-ink)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          {hover != null && <line x1={px(hover)} x2={px(hover)} y1={0} y2={H} stroke="var(--color-muted)" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
        </svg>
        {hover != null && hv != null && (
          <>
            <i className="pointer-events-none absolute block h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-ink"
              style={{ left: `${(px(hover) / W) * 100}%`, top: `${(py(hv) / H) * 100}%` }} />
            {/* held to the chart's edge on the far side of the pointer: never off a phone's screen */}
            <div className={`pointer-events-none absolute -top-1 z-[1] max-w-full -translate-y-full truncate rounded-md border border-line bg-bg px-2 py-1 text-[12px] text-ink shadow-lg ${hover > minute / 2 ? 'left-0' : 'right-0'}`}>
              {ahead ? t('lanes.at', { min: hover, hero: heroName(c, ahead), v: kGold(hv, lang) }) : t('lanes.atEven', { min: hover })}
            </div>
          </>
        )}
      </div>
      <div className="mt-0.5 flex justify-between text-[10px] leading-3 text-muted"><span>0′</span><span>{t('lanes.chart')}</span><span>{minute}′</span></div>
    </div>
  );
}

function LaneSide({ c, ps, right }: { c: RecapCtx; ps: LaneResult['radiant']; right: boolean }) {
  const { t, number } = c.i18n;
  if (!ps.length) return <div className="text-[12px] text-muted">{t('lanes.empty')}</div>;
  return (
    <ul className="grid gap-1">
      {ps.map((p) => (
        <li key={p.slot} className={`flex items-center gap-2 ${right ? 'flex-row-reverse text-right' : ''}`}>
          <Portrait c={c} p={c.m.players[p.slot]} size={30} ring={c.me === p.slot} />
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold text-ink">{heroName(c, c.m.players[p.slot])}</div>
            <div className="tnum text-[11px] leading-[14px] text-muted">{t('lanes.stats', { gold: number(p.gold), lh: p.lh, dn: p.dn })}</div>
            {(() => {
              const n = cs10Norm(c, p.slot);
              const tone = n == null || Math.abs(p.lh / n - 1) < 0.1 ? 'text-muted' : p.lh > n ? 'text-pos' : 'text-neg';
              const parts = [
                n != null ? <span key="n" className={tone}>{t('lanes.norm', { n: Math.round(n) })}</span> : null,
                p.eff != null ? <span key="e" title={t('lanes.effHint')}>{t('lanes.eff', { pct: Math.round(p.eff * 100) })}</span> : null,
              ].filter(Boolean);
              return parts.length ? <div className="tnum text-[11px] leading-[14px] text-muted">{parts.flatMap((x, k) => (k ? [' · ', x] : [x]))}</div> : null;
            })()}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function lanesSlide(c: RecapCtx, l: Laning): Slide {
  const { t } = c.i18n;
  return {
    id: 'lanes',
    title: t('slide.lanes'),
    node: (
      <div>
        <Kicker>{t('slide.lanes')}</Kicker>
        <Headline>{lanesHead(c, l)}</Headline>
        <p className="mt-1 text-[12px] text-muted">{t('lanes.cols', { min: l.minute })}</p>
        <ul className="mt-3 grid gap-2">
          {l.lanes.map((x) => (
            <li key={x.lane} className="panel-2 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="label">{t(`lanes.${x.lane}` as StringKey)}</span>
                <span className={`text-[12px] font-semibold ${TONE_TEXT[laneTone(c, x)]}`}>{laneVerdict(c, x)}</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {side(c).pair(x.radiant, x.dire).map((ps, k) => <LaneSide key={k} c={c} ps={ps} right={k === 1} />)}
              </div>
              <LaneChart c={c} x={x} minute={l.minute} />
            </li>
          ))}
        </ul>
        {l.roamers.length > 0 && <p className="mt-3 text-[13px] text-muted">{t('lanes.roam', { names: names(c, l.roamers) })}</p>}
        <Note>{t('lanes.note', { min: l.minute })}</Note>
      </div>
    ),
    card: () => ({
      kicker: t('slide.lanes'),
      title: lanesHead(c, l),
      subtitle: t('lanes.cols', { min: l.minute }),
      rows: l.lanes.map((x) => {
        const core = (ps: LaneResult['radiant']) => [...ps].sort((a, b) => b.gold - a.gold)[0];
        const [ra, da] = side(c).pair(x.radiant, x.dire);
        const r = core(ra);
        const d = core(da);
        const tone = laneTone(c, x);
        return {
          hero: r ? c.heroOf(c.m.players[r.slot]) : d ? c.heroOf(c.m.players[d.slot]) : undefined,
          title: `${t(`lanes.${x.lane}` as StringKey)}: ${ra.length ? names(c, ra.map((p) => p.slot)) : '—'} vs ${da.length ? names(c, da.map((p) => p.slot)) : '—'}`,
          sub: `${r ? `${c.i18n.number(r.gold)} · ${r.lh}/${r.dn}` : '—'}  vs  ${d ? `${c.i18n.number(d.gold)} · ${d.lh}/${d.dn}` : '—'}`,
          value: tone === 'muted' ? '=' : tone === 'pos' ? '▲' : '▼',
          tone,
        };
      }),
      ...c.card,
    }),
  };
}

/* ---------- 5. teamfights ---------- */

function fightsHead(c: RecapCtx): string {
  const { t } = c.i18n;
  const s = fightScore(c.fights);
  if (s.radiant === s.dire) return t('fights.headEven', { a: s.radiant, b: s.dire });
  return side(c).say('fights.head', s.radiant > s.dire, { n: Math.max(s.radiant, s.dire), total: c.fights.length });
}

function fightScoreText(c: RecapCtx, f: FightSummary): string {
  // a chosen player's team's kills first ("Defeat 2:5"); else the winner's
  const radiantFirst = side(c).mine != null ? side(c).mine! : f.radiantWon !== false;
  return radiantFirst ? `${f.direDeaths}:${f.radiantDeaths}` : `${f.radiantDeaths}:${f.direDeaths}`;
}

/** "Radiant 5:2" — or "Victory 5:2" / "Defeat 2:5" for a chosen player; "trade" when even. */
const fightWho = (c: RecapCtx, f: FightSummary) =>
  f.radiantWon == null ? c.i18n.t('fights.trade') : side(c).mine != null ? side(c).say('ov.won', f.radiantWon) : teamName(c, f.radiantWon);
const fightLabel = (c: RecapCtx, f: FightSummary) => `${fightWho(c, f)} ${fightScoreText(c, f)}`;
const fightTone = (c: RecapCtx, f: FightSummary) => (f.radiantWon == null ? 'bg-line-2' : bgTone(c, f.radiantWon));

function FightRow({ c, f }: { c: RecapCtx; f: FightSummary }) {
  const { t, lang } = c.i18n;
  const focused = c.focusTime != null && c.focusTime === f.start;
  const [open, setOpen] = useState(focused);
  const row = useRef<HTMLLIElement>(null);
  // opened from a key moment: unfold it and bring it into view
  useEffect(() => {
    if (!focused) return;
    setOpen(true);
    if (c.focusN != null) scrollOnce(`row-${c.focusN}`, () => row.current, 500, 'center');
  }, [focused, c.focusN]);
  const tone = fightTone(c, f);
  const gold = f.goldSwing * side(c).sign;
  const [label, score] = [fightWho(c, f), fightScoreText(c, f)];
  return (
    <li ref={row} className={`panel-2 overflow-hidden ${f.decisive ? '!border-accent' : ''} ${focused ? 'moment-focus' : ''}`}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center gap-2.5 px-3 py-2 text-left">
        <span className={`h-2.5 w-2.5 flex-none rounded-full ${tone}`} aria-hidden="true" />
        <span className="tnum w-11 flex-none text-[13px] text-muted">{clock(f.start)}</span>
        <span className="min-w-0 flex-1 truncate text-[13px] text-ink">
          {label} <span className="tnum font-semibold">{score}</span>
          {f.decisive && <span className="ml-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-accent">{t('fights.decisive')}</span>}
        </span>
        <span className={`tnum flex-none text-[13px] font-semibold ${gold > 0 ? 'text-pos' : gold < 0 ? 'text-neg' : 'text-muted'}`}>{gold >= 0 ? '▲' : '▼'} {kGold(gold, lang)}</span>
        <span className={`flex-none text-muted transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden="true">›</span>
      </button>
      {open && (
        <div className="grid gap-2 border-t border-line px-3 py-2.5 text-[12px] text-muted">
          {f.pairs.length > 0 ? (
            <div>
              <div className="mb-1.5">{t('fights.whoKilled')}</div>
              <ul className="grid grid-cols-[minmax(0,1fr)] gap-1 sm:grid-cols-2">
                {f.pairs.map((k) => <KillPair key={`${k.killer}-${k.victim}`} c={c} killer={k.killer} victim={k.victim} n={k.n} />)}
              </ul>
            </div>
          ) : (
            <>
              {f.dead.length > 0 && <div><div className="mb-1">{t('fights.dead')}</div><Faces c={c} slots={f.dead} dim /></div>}
              {f.killers.length > 0 && <div><div className="mb-1">{t('fights.kills')}</div><Faces c={c} slots={f.killers.map((k) => k.slot)} /></div>}
            </>
          )}
          {f.pairs.length > 0 && f.unattributed.length > 0 && <div><div className="mb-1">{t('fights.noKiller')}</div><Faces c={c} slots={f.unattributed} dim /></div>}
          {f.topDamage != null && <div>{t('fights.damage', { hero: heroName(c, c.m.players[f.topDamage]) })}</div>}
          {f.buybacks.length > 0 && <div>{t('fights.buyback', { names: names(c, f.buybacks) })}</div>}
        </div>
      )}
    </li>
  );
}

export function fightsSlide(c: RecapCtx): Slide {
  const { t, lang } = c.i18n;
  const s = fightScore(c.fights);
  return {
    id: 'fights',
    title: t('slide.fights'),
    node: (
      <div>
        <Kicker>{t('slide.fights')}</Kicker>
        {c.fights.length === 0 ? <p className="notice mt-3">{t('fights.none')}</p> : (
          <>
            <Headline>{fightsHead(c)}</Headline>
            <div className="mt-3 flex h-2 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={side(c).pair(s.radiant, s.dire).join(':')}>
              {c.fights.map((f, k) => (
                <i key={k} className={`block h-full flex-1 ${fightTone(c, f)} ${f.decisive ? 'ring-1 ring-accent' : ''}`} />
              ))}
            </div>
            <p className="mt-2 text-[12px] text-muted">{t('fights.tap')}</p>
            <div className="mt-3 flex items-baseline justify-between gap-3 px-3 text-[11px] text-muted">
              <span>{t('fights.colLeft')}</span>
              <span className="text-right">{side(c).say('fights.colGold', side(c).order[0])}</span>
            </div>
            <ul className="mt-1 grid gap-1.5">{c.fights.map((f) => <FightRow key={f.start} c={c} f={f} />)}</ul>
            <Note>{t('fights.note')}</Note>
          </>
        )}
      </div>
    ),
    card: () => {
      const top = [...c.fights].sort((a, b) => Number(b.decisive) - Number(a.decisive) || Math.abs(b.goldSwing) - Math.abs(a.goldSwing)).slice(0, 3).sort((a, b) => a.start - b.start);
      return {
        kicker: t('slide.fights'),
        title: c.fights.length ? fightsHead(c) : t('fights.none'),
        chart: goldCardChart(c),
        rows: top.map((f) => {
          const gold = f.goldSwing * side(c).sign;
          return {
            title: `${clock(f.start)} · ${fightLabel(c, f)}${f.decisive ? ` · ${t('fights.decisive')}` : ''}`,
            sub: f.dead.length ? `${t('fights.dead')}: ${names(c, f.dead)}` : undefined,
            value: `${gold >= 0 ? '▲' : '▼'} ${kGold(gold, lang)}`,
            tone: (gold >= 0 ? 'pos' : 'neg') as 'pos' | 'neg',
          };
        }),
        ...c.card,
      };
    },
  };
}

/* ---------- 8. deaths and buybacks ---------- */

function tookText(c: RecapCtx, d: DeathCost): string {
  const { t } = c.i18n;
  const parts: string[] = [];
  if (d.took.ancient) parts.push(t('deaths.ancient'));
  if (d.took.roshan) parts.push(t('flow.roshan'));
  if (d.took.barracks) parts.push(t('flow.rax', { n: d.took.barracks }));
  if (d.took.tower) parts.push(t('flow.towers', { n: d.took.tower }));
  return parts.join(' + ');
}

function costText(c: RecapCtx, d: DeathCost): string {
  return c.i18n.t('deaths.cost', { time: clock(d.time), hero: names(c, d.group), what: tookText(c, d) });
}

function deathsHead(c: RecapCtx, d: DeathsSummary): string {
  const { t } = c.i18n;
  if (!d.mostDead) return t('deaths.noneCostly');
  const hero = heroName(c, c.m.players[d.mostDead.slot]);
  return d.mostDead.deadSeconds != null
    ? t('deaths.head', { hero, n: d.mostDead.deaths, min: Math.round(d.mostDead.deadSeconds / 60) })
    : t('deaths.headShort', { hero, n: d.mostDead.deaths });
}

function DeathTimeline({ c, d }: { c: RecapCtx; d: DeathsSummary }) {
  const { t } = c.i18n;
  const W = 640, H = 92, L = 8, R = 8;
  const end = Math.max(60, c.m.duration);
  const x = (sec: number) => L + (Math.max(0, sec) / end) * (W - L - R);
  const rowY = (radiant: boolean) => (side(c).ours(radiant) ? 22 : 56);
  const ticks = Array.from({ length: Math.floor(end / 600) }, (_, k) => (k + 1) * 600).filter((s) => s < end);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 block w-full" role="img" aria-label={t('deaths.timeline')}>
      {[true, false].map((r) => <line key={String(r)} x1={L} x2={W - R} y1={rowY(r)} y2={rowY(r)} stroke="var(--color-line)" strokeWidth="1" />)}
      {ticks.map((s) => <text key={s} x={x(s)} y={H - 4} textAnchor="middle" fontSize="13" fill="var(--color-muted)">{s / 60}′</text>)}
      {d.all.map((e, k) => {
        const p = c.m.players[e.slot];
        return (
          <circle key={k} cx={x(e.time)} cy={rowY(p.radiant)} r={c.me === e.slot ? 8 : 6}
            fill={fillTone(c, p.radiant)} stroke={c.me === e.slot ? 'var(--color-accent)' : 'var(--color-surface)'} strokeWidth="2">
            <title>{`${clock(e.time)} · ${heroName(c, p)}`}</title>
          </circle>
        );
      })}
      {d.buybacks.map((b, k) => {
        const p = c.m.players[b.slot];
        const cx = x(b.time), cy = rowY(p.radiant) - 15;
        return (
          <path key={`b${k}`} d={`M${cx},${cy - 7}L${cx + 7},${cy}L${cx},${cy + 7}L${cx - 7},${cy}Z`} fill="var(--color-accent)">
            <title>{`${clock(b.time)} · ${heroName(c, p)} · ${t('deaths.buybackMark')}`}</title>
          </path>
        );
      })}
    </svg>
  );
}

function CostlyRow({ c, x }: { c: RecapCtx; x: DeathsSummary['costly'][number] }) {
  const focused = c.focusTime != null && c.focusTime === x.time;
  const ref = useFocusScroll<HTMLLIElement>(focused, c.focusN);
  return (
    <li ref={ref} className={`panel-2 flex items-center gap-2.5 px-2.5 py-2 ${focused ? 'moment-focus' : ''}`}>
      <Faces c={c} slots={x.group} size={30} />
      <span className="min-w-0 flex-1 text-[13px] leading-[18px] text-ink">{costText(c, x)}</span>
      {x.noBuyback === true && <span className="flex-none text-[11px] font-semibold uppercase tracking-[0.06em] text-neg">{c.i18n.t('deaths.noBuyback')}</span>}
    </li>
  );
}

export function deathsSlide(c: RecapCtx, d: DeathsSummary): Slide {
  const { t } = c.i18n;
  return {
    id: 'deaths',
    title: t('slide.deaths'),
    node: (
      <div>
        <Kicker>{t('slide.deaths')}</Kicker>
        <Headline>{deathsHead(c, d)}</Headline>
        <h4 className="label mb-1 mt-4">{t('deaths.timeline')}</h4>
        <DeathTimeline c={c} d={d} />
        <div className="flex justify-between text-[11px]">
          <span className="text-pos">● {teamName(c, side(c).order[0])}</span>
          <span className="text-accent">◆ {t('deaths.buybackMark')}</span>
          <span className="text-neg">● {teamName(c, side(c).order[1])}</span>
        </div>
        <h4 className="label mb-2 mt-4">{t('deaths.costly')}</h4>
        {d.costly.length ? (
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
            {d.costly.map((x) => <CostlyRow key={`${x.slot}-${x.time}`} c={c} x={x} />)}
          </ul>
        ) : <p className="text-[13px] text-muted">{t('deaths.noneCostly')}</p>}
        <h4 className="label mb-2 mt-4">{t('deaths.buybacks')}</h4>
        {d.buybacks.length ? (
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
            {d.buybacks.map((b) => (
              <li key={`${b.slot}-${b.time}`} className="panel-2 flex items-center gap-2.5 px-2.5 py-2 text-[13px] text-ink">
                <Portrait c={c} p={c.m.players[b.slot]} size={30} ring={c.me === b.slot} />
                <span className="tnum text-muted">{clock(b.time)}</span>
                <span className="min-w-0 flex-1 truncate">{heroName(c, c.m.players[b.slot])}</span>
                {b.paidOff && <span className="flex-none text-[12px] text-pos">{t('deaths.paidOff')}</span>}
              </li>
            ))}
          </ul>
        ) : <p className="text-[13px] text-muted">{t('deaths.noBb')}</p>}
        <Note>{t('deaths.note')}</Note>
      </div>
    ),
    card: () => ({
      kicker: t('slide.deaths'),
      title: deathsHead(c, d),
      subtitle: d.costly.length ? t('deaths.costly') : t('deaths.noneCostly'),
      rows: [
        ...d.costly.map((x) => ({ hero: c.heroOf(c.m.players[x.slot]), title: `${clock(x.time)} · ${names(c, x.group)}`, sub: tookText(c, x), value: x.noBuyback === true ? t('deaths.noBuyback') : undefined, tone: 'neg' as const })),
        ...d.buybacks.slice(0, 3).map((b) => ({ hero: c.heroOf(c.m.players[b.slot]), title: `${clock(b.time)} · ${heroName(c, c.m.players[b.slot])}`, sub: t('deaths.buybackMark'), value: '◆', tone: 'accent' as const })),
      ],
      ...c.card,
    }),
  };
}

/* ---------- vision (ward map) ---------- */

const phaseLabel = (c: RecapCtx, id: string) => (id === 'all' ? c.i18n.t('wards.all') : `${id.replace('-', '–')}′`);

function WardMap({ c, wards }: { c: RecapCtx; wards: WardSummary['wards'] }) {
  const { t } = c.i18n;
  const S = 100;
  return (
    <svg viewBox={`0 0 ${S} ${S}`} className="block aspect-square w-full max-w-[460px]" role="img" aria-label={t('slide.wards')}>
      <MapBackdrop patchId={c.m.patchId} size={S} />
      {wards.map((w, k) => {
        const cx = w.x * S, cy = (1 - w.y) * S;
        const color = fillTone(c, w.radiant);
        const mine = c.me === w.slot;
        const who = heroName(c, c.m.players[w.slot]);
        const tip = [
          `${clock(w.time)} · ${who} · ${t(w.kind === 'obs' ? 'wards.obs' : 'wards.sen')}`,
          t('wards.lived', { t: clock(lifetime(w, c.m.duration)) }),
          w.killedBy != null ? t('wards.by', { hero: heroName(c, c.m.players[w.killedBy]) }) : '',
        ].filter(Boolean).join(' · ');
        return (
          <g key={k}>
            <title>{tip}</title>
            {w.kind === 'obs'
              ? <circle cx={cx} cy={cy} r={mine ? 2.4 : 1.8} fill={color} fillOpacity="0.85" stroke={mine ? 'var(--color-accent)' : 'var(--color-bg)'} strokeWidth={mine ? 0.7 : 0.4} />
              : <rect x={cx - 1.4} y={cy - 1.4} width="2.8" height="2.8" transform={`rotate(45 ${cx} ${cy})`} fill="none" stroke={mine ? 'var(--color-accent)' : color} strokeWidth="0.6" />}
            {w.killedBy != null && <path d={`M${cx - 1.6},${cy - 1.6}L${cx + 1.6},${cy + 1.6}M${cx + 1.6},${cy - 1.6}L${cx - 1.6},${cy + 1.6}`} stroke="var(--color-ink)" strokeWidth="0.5" />}
          </g>
        );
      })}
    </svg>
  );
}

function wardsHead(c: RecapCtx, w: WardSummary): string {
  const [a, b] = side(c).pair(w.radiant, w.dire);
  return c.i18n.t('wards.head', { a: a.obs, b: b.obs, c: a.dewards, d: b.dewards });
}

function WardsBody({ c, w }: { c: RecapCtx; w: WardSummary }) {
  const { t } = c.i18n;
  const [phase, setPhase] = useState('all');
  const [team, setTeam] = useState<'both' | 'radiant' | 'dire'>('both');
  const ph = WARD_PHASES.find((x) => x.id === phase)!;
  const shown = w.wards.filter((x) => inPhase(x, ph) && (team === 'both' || x.radiant === (team === 'radiant')));
  const P = side(c);
  return (
    <>
      <Headline>{wardsHead(c, w)}</Headline>
      <div className="mt-3 flex flex-wrap gap-2">
        <div className="seg seg-sm max-w-full [&_.seg-btn]:px-2 sm:[&_.seg-btn]:px-2.5" role="tablist">
          {WARD_PHASES.map((x) => (
            <button key={x.id} type="button" role="tab" aria-selected={phase === x.id} onClick={() => setPhase(x.id)} className={`seg-btn ${phase === x.id ? 'is-active' : ''}`}>{phaseLabel(c, x.id)}</button>
          ))}
        </div>
        <div className="seg seg-sm max-w-full" role="tablist">
          {(['both' as const, ...P.order.map((r) => (r ? 'radiant' as const : 'dire' as const))]).map((x) => (
            <button key={x} type="button" role="tab" aria-selected={team === x} onClick={() => setTeam(x)} className={`seg-btn ${team === x ? 'is-active' : ''}`}>
              {x === 'both' ? t('wards.both') : teamName(c, x === 'radiant')}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-3 grid gap-4 sm:grid-cols-[minmax(0,1fr)_240px]">
        <div className="min-w-0">
          <WardMap c={c} wards={shown} />
          {shown.length === 0 && <p className="mt-2 text-[13px] text-muted">{t('wards.none')}</p>}
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
            <span>● {t('wards.obs')}</span><span>◇ {t('wards.sen')}</span><span>✕ {t('wards.killed')}</span>
            <span className="text-pos">■ {teamName(c, P.order[0])}</span><span className="text-neg">■ {teamName(c, P.order[1])}</span>
            {c.me != null && <span className="text-accent">○ {t('match.you')}</span>}
          </div>
        </div>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3">
          {P.order.map((r) => {
            const v = r ? w.radiant : w.dire;
            return (
              <div key={String(r)} className="panel-2 p-2.5 text-[12px] leading-[16px]">
                <div className={`label mb-1 ${textTone(c, r)}`}>{teamName(c, r)}</div>
                <div className="tnum text-ink">{t('wards.row', { obs: v.obs, sen: v.sen, dw: v.dewards })}</div>
                {v.obsLife != null && <div className="text-muted">{t('wards.obsLife', { t: clock(v.obsLife) })}</div>}
              </div>
            );
          })}
          <div>
            <div className="label mb-1.5">{t('wards.players')}</div>
            <ul className="grid gap-1">
              {w.players.slice(0, 6).map((x) => (
                <li key={x.slot} className="flex items-center gap-2 text-[12px]">
                  <Portrait c={c} p={c.m.players[x.slot]} size={24} ring={c.me === x.slot} />
                  <span className="tnum min-w-0 flex-1 truncate text-muted">{t('wards.row', { obs: x.obs, sen: x.sen, dw: x.dewards })}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      <Note>{t('wards.note')}</Note>
    </>
  );
}

export function wardsSlide(c: RecapCtx, w: WardSummary): Slide {
  const { t } = c.i18n;
  return {
    id: 'wards',
    title: t('slide.wards'),
    node: <div><Kicker>{t('slide.wards')}</Kicker><WardsBody c={c} w={w} /></div>,
    card: () => ({
      kicker: t('slide.wards'),
      title: wardsHead(c, w),
      // the card colours by this flag: the good side green
      map: { wards: w.wards.map((x) => ({ x: x.x, y: x.y, radiant: side(c).ours(x.radiant), obs: x.kind === 'obs', dead: x.killedBy != null, mine: c.me === x.slot })) },
      ...c.card,
    }),
  };
}

/* ---------- against the norm ---------- */

// full class names: Tailwind only generates the ones it finds in the source
const TONE_TEXT = { pos: 'text-pos', neg: 'text-neg', muted: 'text-muted' } as const;
const TONE_BG = { pos: 'bg-pos', neg: 'bg-neg', muted: 'bg-line-2' } as const;

function normValue(c: RecapCtx, x: NormCompare, v: number): string {
  const { lang } = c.i18n;
  if (x.key === 'nw' || x.key === 'hd' || x.key === 'xp10') return kGold(v, lang);
  if (x.key === 'k' || x.key === 'd' || x.key === 'a') return v % 1 ? v.toFixed(1).replace('.', lang === 'ru' ? ',' : '.') : String(v);
  return String(Math.round(v));
}

function normData(c: RecapCtx) {
  if (c.norms.status !== 'ready') return null;
  const p = c.m.players[c.buildSlot];
  const pos = c.pos.get(p.slot);
  const n = c.norms.value(p);
  if (!n || !pos) return { p, pos, n: null, list: [] as NormCompare[] };
  return { p, pos, n, list: compareToNorm(c.m, p, pos, n.file) };
}

function normHead(c: RecapCtx, d: NonNullable<ReturnType<typeof normData>>): string {
  const good = d.list.filter((x) => !x.even && x.good).length;
  return c.i18n.t('norm.head', { hero: heroName(c, d.p), n: good, total: d.list.length });
}

function normSub(c: RecapCtx, d: NonNullable<ReturnType<typeof normData>>): string {
  const { t } = c.i18n;
  if (!d.n || !d.pos) return '';
  const rank = d.n.rank === 'ALL' ? t('rank.all') : t(`rank.${d.n.rank}` as StringKey);
  return t('norm.sub', { hero: heroName(c, d.p), pos: d.pos, rank, min: Math.round(c.m.duration / 60), patch: d.n.file.patch });
}

function NormBody({ c }: { c: RecapCtx }) {
  const { t } = c.i18n;
  if (c.norms.status === 'loading') return <div className="mt-5"><DiamondLoader label={t('norm.loading')} /></div>;
  const d = normData(c);
  return (
    <>
      {c.me == null && <div className="mt-3"><PlayerPicker c={c} value={c.buildSlot} onChange={c.setBuildSlot} label={t('bs.pick')} /></div>}
      {!d || !d.n || !d.list.length ? <p className="notice mt-4">{t('norm.none')}</p> : (
        <>
          <div className="mt-3 flex items-center gap-3">
            <Portrait c={c} p={d.p} size={44} ring={c.me === d.p.slot} />
            <div className="min-w-0"><Headline>{normHead(c, d)}</Headline></div>
          </div>
          <p className="mt-1 text-[12px] leading-[16px] text-muted">{normSub(c, d)}</p>
          <ul className="mt-3 grid gap-1.5">
            {d.list.map((x) => {
              const clamp = Math.max(-1, Math.min(1, x.diff / 0.5));
              const tone = x.even ? 'muted' : x.good ? 'pos' : 'neg';
              return (
                <li key={x.key} className="panel-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-3 py-2">
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-semibold text-ink">{t(`norm.m.${x.key}` as StringKey)}</div>
                    <div className="tnum text-[11px] leading-[14px] text-muted">{normValue(c, x, x.value)} · {t('norm.usual', { v: normValue(c, x, Math.round(x.norm * 10) / 10) })}</div>
                  </div>
                  <span className={`tnum text-[13px] font-semibold ${TONE_TEXT[tone]}`}>{x.even ? t('norm.even') : pctText(x.diff)}</span>
                  {/* diverging bar around the norm: ±50% fills a half */}
                  <div className="relative col-span-2 h-1.5 rounded-full bg-surface" aria-hidden="true">
                    <i className="absolute left-1/2 top-[-2px] h-[10px] w-px bg-line-2" />
                    <i className={`absolute top-0 h-full rounded-full ${TONE_BG[tone]}`} style={clamp >= 0 ? { left: '50%', width: `${clamp * 50}%` } : { right: '50%', width: `${-clamp * 50}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
          <Note>{t('norm.note')}</Note>
        </>
      )}
    </>
  );
}

export function normSlide(c: RecapCtx): Slide {
  const { t } = c.i18n;
  return {
    id: 'norm',
    title: t('slide.norm'),
    node: <div><Kicker>{t('slide.norm')}</Kicker><NormBody c={c} /></div>,
    card: () => {
      const d = normData(c);
      return {
        kicker: t('slide.norm'),
        title: d && d.list.length ? normHead(c, d) : t('norm.title', { hero: heroName(c, c.m.players[c.buildSlot]) }),
        subtitle: d ? normSub(c, d) : undefined,
        rows: (d?.list ?? []).map((x) => ({
          title: t(`norm.m.${x.key}` as StringKey),
          sub: `${normValue(c, x, x.value)} · ${t('norm.usual', { v: normValue(c, x, Math.round(x.norm * 10) / 10) })}`,
          value: x.even ? '≈' : pctText(x.diff),
          tone: (x.even ? 'muted' : x.good ? 'pos' : 'neg') as 'muted' | 'pos' | 'neg',
        })),
        ...c.card,
      };
    },
  };
}

/* ---------- players: the ten of them in one table ---------- */

const big = (v: number, lang: string) => (Math.abs(v) >= 1000 ? kGold(v, lang) : String(Math.round(v)));

function PlayersBody({ c }: { c: RecapCtx }) {
  const { t, lang } = c.i18n;
  // w: the column's fixed width in the table (the hero column takes the rest)
  const cols: { key: StringKey; get: (p: MatchPlayer) => string; title?: StringKey; w: number }[] = [
    { key: 'pl.kda', get: (p) => `${p.kills}/${p.deaths}/${p.assists}`, w: 72 },
    { key: 'pl.lh', get: (p) => `${p.lastHits}/${p.denies}`, title: 'pl.lhTitle', w: 64 },
    { key: 'pl.gpm', get: (p) => String(p.gpm), w: 76 },
    { key: 'pl.xpm', get: (p) => String(p.xpm), w: 84 },
    { key: 'pl.nw', get: (p) => kGold(p.netWorth, lang), w: 64 },
    { key: 'pl.dmg', get: (p) => big(p.heroDamage, lang), w: 56 },
    { key: 'pl.heal', get: (p) => big(p.heroHealing, lang), w: 62 },
  ];
  return (
    <div className="mt-3 grid gap-4">
      {side(c).order.map((radiant) => {
        const ps = c.m.players.filter((p) => p.radiant === radiant).sort((a, b) => b.netWorth - a.netWorth);
        const win = radiant === c.m.radiantWin;
        return (
          <div key={String(radiant)}>
            <h4 className={`label mb-1.5 ${textTone(c, radiant)}`}>{teamName(c, radiant)}{win ? ` · ${t('match.win')}` : ''}</h4>
            {/* wide screens: a table — fixed layout, so the numbers never squeeze the hero's name out */}
            <table className="tnum hidden w-full table-fixed text-[13px] lg:table">
              <colgroup><col />{cols.map((col) => <col key={col.key} style={{ width: col.w }} />)}{c.onCompare && <col style={{ width: 40 }} />}</colgroup>
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                  <th className="pb-1 font-semibold">{t('pl.hero')}</th>
                  {cols.map((col) => <th key={col.key} className="whitespace-nowrap pb-1 pl-2 text-right font-semibold" title={col.title ? t(col.title) : undefined}>{t(col.key)}</th>)}
                {c.onCompare && <th aria-label={t('pvp.compare')} />}
                </tr>
              </thead>
              <tbody>
                {ps.map((p) => (
                  <tr key={p.slot} className={`border-t border-line ${c.me === p.slot ? 'bg-accent/10' : ''}`}>
                    <td className="py-1.5 pr-2">
                      <span className="flex min-w-0 items-center gap-2">
                        <Portrait c={c} p={p} size={28} ring={c.me === p.slot} />
                        <span className="min-w-0">
                          <b className="block truncate font-semibold leading-4 text-ink">{heroName(c, p)}</b>
                          {p.name && <span className="block truncate text-[11px] leading-[14px] text-muted">{p.name}</span>}
                        </span>
                      </span>
                    </td>
                    {cols.map((col) => <td key={col.key} className="whitespace-nowrap py-1.5 pl-2 text-right text-ink">{col.get(p)}</td>)}
                    {c.onCompare && (
                      <td className="py-1.5 pl-2 text-right">
                        <button type="button" onClick={() => c.onCompare!(p.slot)} title={t('pvp.compareWith', { hero: heroName(c, p) })} aria-label={t('pvp.compareWith', { hero: heroName(c, p) })}
                          className="inline-grid h-7 w-7 place-items-center rounded-md border border-line-2 text-[13px] text-muted hover:border-accent hover:text-accent">⇄</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            {/* phones and narrow screens: one card per player, no sideways scrolling */}
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5 lg:hidden">
              {ps.map((p) => (
                <li key={p.slot} className={`panel-2 px-2.5 py-2 ${c.me === p.slot ? '!border-accent' : ''}`}>
                  <div className="flex items-center gap-2">
                    <Portrait c={c} p={p} size={30} ring={c.me === p.slot} />
                    <span className="min-w-0 flex-1 truncate text-[13px]"><b className="font-semibold text-ink">{heroName(c, p)}</b>{p.name ? <span className="text-muted"> · {p.name}</span> : null}</span>
                    <span className="tnum text-[13px] font-semibold text-ink">{cols[0].get(p)}</span>
                    {c.onCompare && (
                      <button type="button" onClick={() => c.onCompare!(p.slot)} aria-label={t('pvp.compareWith', { hero: heroName(c, p) })}
                        className="ml-1 inline-grid h-7 w-7 flex-none place-items-center rounded-md border border-line-2 text-[13px] text-muted hover:border-accent hover:text-accent">⇄</button>
                    )}
                  </div>
                  <dl className="tnum mt-1.5 grid grid-cols-3 gap-x-2 gap-y-1 text-[11px] leading-[14px]">
                    {cols.slice(1).map((col) => (
                      <div key={col.key} className="flex justify-between gap-1"><dt className="text-muted">{t(col.key)}</dt><dd className="font-semibold text-ink">{col.get(p)}</dd></div>
                    ))}
                  </dl>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

export function playersSlide(c: RecapCtx): Slide {
  const { t, lang } = c.i18n;
  return {
    id: 'players',
    title: t('section.players'),
    node: (
      <div>
        <Kicker>{metaLine(c)}</Kicker>
        <Headline>{coverHeadline(c)}</Headline>
        {c.turbo && <p className="notice mt-3 !text-[12px] !leading-4">{t('turbo.matchNote')}</p>}
        <PlayersBody c={c} />
      </div>
    ),
    card: () => ({
      kicker: t('section.players'),
      title: coverHeadline(c),
      rows: [...c.m.players].sort((a, b) => b.netWorth - a.netWorth).slice(0, 7).map((p) => ({
        hero: c.heroOf(p), title: heroName(c, p), sub: `${p.kills}/${p.deaths}/${p.assists} · ${t('pl.gpm')} ${p.gpm}`, value: kGold(p.netWorth, lang), tone: toneOf(c, p.radiant),
      })),
      ...c.card,
    }),
  };
}

/* ---------- objectives: Roshan, towers, barracks ---------- */

const OBJ_KEY: Record<Exclude<MatchObjective['kind'], 'firstblood'>, StringKey> = { roshan: 'obj.roshan', tower: 'obj.tower', barracks: 'obj.barracks', ancient: 'obj.ancient' };

/** Is this objective the one a key moment points at: that Roshan, or the buildings of that push. */
function objFocused(c: RecapCtx, o: MatchObjective): boolean {
  if (c.focusTime == null) return false;
  if (c.focusKind === 'roshan') return o.kind === 'roshan' && Math.abs(o.time - c.focusTime) <= 1;
  if (c.focusKind === 'push') return (o.kind === 'barracks' || o.kind === 'ancient') && o.time >= c.focusTime && o.time <= (c.focusUntil ?? c.focusTime);
  return false;
}

function ObjectiveRow({ c, o, scrollTo }: { c: RecapCtx; o: MatchObjective; scrollTo: boolean }) {
  const { t } = c.i18n;
  const focused = objFocused(c, o);
  const ref = useFocusScroll<HTMLLIElement>(scrollTo, c.focusN);
  const by = o.by != null ? c.m.players[o.by] : null;
  const major = o.kind !== 'tower';
  return (
    <li ref={ref} className={`flex items-center gap-2.5 rounded-xl border px-2.5 py-1.5 ${focused ? 'moment-focus border-transparent' : 'border-line'} ${major ? 'bg-surface-2/60' : ''}`}>
      <span className="tnum w-11 flex-none text-right text-[12px] font-semibold text-muted">{clock(o.time)}</span>
      <span className={`h-2 w-2 flex-none rounded-full ${o.kind === 'roshan' ? 'bg-accent' : bgTone(c, o.radiant)}`} aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate text-[13px] text-ink">
        <b className={`font-semibold ${major ? '' : 'font-medium'}`}>{t(OBJ_KEY[o.kind as keyof typeof OBJ_KEY])}</b>
        <span className="text-muted"> · {teamName(c, o.radiant)}</span>
      </span>
      {by && (
        <span className="flex flex-none items-center gap-1.5 text-[12px] text-muted" title={t(o.kind === 'roshan' ? 'obj.aegis' : 'obj.lastHit', { hero: heroName(c, by) })}>
          <span className="hidden sm:inline">{t(o.kind === 'roshan' ? 'obj.aegisShort' : 'obj.lastHitShort')}</span>
          <Portrait c={c} p={by} size={22} ring={c.me === by.slot} />
        </span>
      )}
    </li>
  );
}

function ObjectivesBody({ c }: { c: RecapCtx }) {
  const { t } = c.i18n;
  const list = c.m.objectives.filter((o) => o.kind !== 'firstblood');
  const [towers, setTowers] = useState(true);
  const count = (radiant: boolean, kind: MatchObjective['kind']) => list.filter((o) => o.radiant === radiant && o.kind === kind).length;
  // the opened moment's building is shown even with towers hidden
  const shown = list.filter((o) => towers || o.kind !== 'tower' || objFocused(c, o));
  const firstFocused = shown.find((o) => objFocused(c, o));
  return (
    <>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {side(c).order.map((radiant) => (
          <div key={String(radiant)} className="panel-2 px-3 py-2">
            <div className={`label ${side(c).ours(radiant) ? '!text-pos' : '!text-neg'}`}>{teamName(c, radiant)}</div>
            <dl className="tnum mt-1 grid grid-cols-3 gap-1 text-center">
              {(['roshan', 'tower', 'barracks'] as const).map((k) => (
                <div key={k}><dd className="text-[18px] font-bold leading-6 text-ink">{count(radiant, k)}</dd><dt className="text-[11px] text-muted">{t(`obj.count.${k}` as StringKey)}</dt></div>
              ))}
            </dl>
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between gap-2">
        <h4 className="label">{t('obj.timeline')}</h4>
        <button type="button" onClick={() => setTowers((v) => !v)} aria-pressed={!towers} className="btn btn-ghost btn-sm !min-h-[30px]">{t(towers ? 'obj.hideTowers' : 'obj.showTowers')}</button>
      </div>
      {shown.length ? (
        <ul className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-1">
          {shown.map((o, k) => <ObjectiveRow key={`${o.time}-${o.kind}-${k}`} c={c} o={o} scrollTo={o === firstFocused} />)}
        </ul>
      ) : <p className="mt-2 text-[13px] text-muted">{t('obj.none')}</p>}
      <Note>{t('obj.note')}</Note>
    </>
  );
}

export function objectivesSlide(c: RecapCtx): Slide {
  const { t } = c.i18n;
  const list = c.m.objectives.filter((o) => o.kind !== 'firstblood');
  const n = (radiant: boolean, kind: MatchObjective['kind']) => list.filter((o) => o.radiant === radiant && o.kind === kind).length;
  const [first, second] = side(c).order;
  return {
    id: 'objectives',
    title: t('section.objectives'),
    node: <div><Kicker>{t('section.objectives')}</Kicker><Headline>{t('obj.head', { a: n(first, 'roshan'), b: n(second, 'roshan') })}</Headline><ObjectivesBody c={c} /></div>,
    card: () => ({
      kicker: t('section.objectives'),
      title: t('obj.head', { a: n(first, 'roshan'), b: n(second, 'roshan') }),
      rows: list.filter((o) => o.kind !== 'tower').slice(0, 7).map((o) => ({
        title: `${clock(o.time)} · ${t(OBJ_KEY[o.kind as keyof typeof OBJ_KEY])}`,
        sub: teamName(c, o.radiant),
        hero: o.by != null ? c.heroOf(c.m.players[o.by]) : undefined,
        tone: (o.kind === 'roshan' ? 'accent' : toneOf(c, o.radiant)) as 'accent' | 'pos' | 'neg',
      })),
      ...c.card,
    }),
  };
}

export function useSlides(c: RecapCtx | null): Slide[] {
  return useMemo(() => {
    if (!c) return [];
    // the order of the game: draft → lanes → the middle game → fights → result
    const list = [coverSlide(c)];
    if (hasRealDraft(c.m)) list.push(draftSlide(c));
    if (c.laning) list.push(lanesSlide(c, c.laning));
    if (c.m.goldAdv) list.push(flowSlide(c));
    if (c.m.parsed) list.push(fightsSlide(c));
    if (c.wards) list.push(wardsSlide(c, c.wards));
    list.push(economySlide(c));
    // norms are of normal games
    if (!c.turbo && c.m.parsed) list.push(paceSlide(c));
    if (!c.turbo) list.push(normSlide(c));
    if (c.deaths) list.push(deathsSlide(c, c.deaths));
    list.push(buildSlide(c), awardsSlide(c), playersSlide(c));
    if (c.m.objectives.some((o) => o.kind !== 'firstblood')) list.push(objectivesSlide(c));
    return list;
  }, [c]);
}
