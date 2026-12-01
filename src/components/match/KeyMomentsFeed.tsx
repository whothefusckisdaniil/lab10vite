import { useEffect, useMemo, useRef } from 'react';
import { useI18n } from '../../i18n';
import type { StringKey } from '../../i18n/strings';
import { CATEGORY_OF, FEED, sentimentFor, type KeyMoment, type MomentCategory, type Side } from '../../match/summary';
import type { SharedLookup } from '../../match/summary/share';
import type { Hero } from '../../types';
import { HeroPortrait } from '../HeroPortrait';
import { clock, momentText, momentTitle, myPart, type MomentView } from './momentText';

export type MomentFilter = 'all' | 'mine' | MomentCategory;
type Filter = MomentFilter;
/** The feed's view state — kept by MatchPage, so it survives switching tabs. */
export interface FeedUi { filter: MomentFilter; newestFirst: boolean; all: boolean }
export const FEED_UI: FeedUi = { filter: 'all', newestFirst: false, all: false };
const FILTERS: Filter[] = ['all', 'mine', 'teamfight', 'objective', 'death', 'economy'];
const SHOWN = 6;

/**
 * Key Moments: the match's significant events in one timeline — the
 * evidence behind the summary. Display only: the events come from the Match
 * Events Engine (src/match/summary/events.ts), the same objects as the
 * summary's top three. Each card opens the slide that shows it.
 */
export function KeyMomentsFeed({ feed, events, mine, parsed, heroOf, mySide, me, onOpen, onPickMe, ui, onUi, onShare, highlight = null }: {
  /** The match's moments (feedOf). */
  feed: KeyMoment[];
  /** Every event of the match (getMatchEvents): a type filter shows all strong ones of that type, not only the feed's. */
  events: KeyMoment[];
  /** The chosen player's moments (mineOf), null without a chosen player. */
  mine: KeyMoment[] | null;
  parsed: boolean;
  heroOf: (slot: number) => Hero | undefined;
  mySide: Side | null;
  me: number | null;
  /** rank: its place in the list as shown (filter and order applied), 1-based. */
  onOpen: (k: KeyMoment, rank: number, filter: MomentFilter) => void;
  onPickMe: () => void;
  ui: FeedUi;
  onUi: (next: FeedUi) => void;
  /** Share one moment (opens the Share window). */
  onShare?: (k: KeyMoment) => void;
  /** A moment to mark in the list (the shared one). */
  highlight?: string | null;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const { filter, newestFirst, all } = ui;

  const list = useMemo(() => {
    const mineIds = new Set((mine ?? []).map((k) => k.id));
    const base = filter === 'mine' ? mine ?? [] : filter === 'all' ? feed
      : events.filter((k) => CATEGORY_OF[k.kind] === filter && (k.impact >= FEED.minImpact || mineIds.has(k.id) || feed.includes(k)));
    const ordered = [...base].sort((a, b) => a.time - b.time);
    return newestFirst ? ordered.reverse() : ordered;
  }, [feed, events, mine, filter, newestFirst]);
  const shown = all ? list : list.slice(0, SHOWN);
  const view: MomentView = { mySide, me, heroOf, shown };
  const counts = mySide ? feed.reduce((c, k) => { c[sentimentFor(k, mySide)]++; return c; }, { positive: 0, negative: 0, neutral: 0 }) : null;

  const tone = (k: KeyMoment) => {
    if (mySide) { const s = sentimentFor(k, mySide); return s === 'positive' ? 'pos' : s === 'negative' ? 'neg' : 'neutral'; }
    return k.side === 'radiant' ? 'pos' : k.side === 'dire' ? 'neg' : 'neutral';
  };

  return (
    <section id="key-moments" className="panel p-4 sm:p-6" aria-labelledby="km-title">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="km-title" className="font-display text-[18px] font-bold leading-6 text-ink">{t('km.title')}</h2>
          <p className="mt-0.5 text-[13px] text-muted">{t('km.lead')}</p>
        </div>
        <div className="tnum flex flex-wrap gap-1.5 text-[12px]">
          <span className="badge">{t('km.count', { n: feed.length })}</span>
          {counts && (
            <>
              <span className="badge badge-pos">{t('km.positive', { n: counts.positive })}</span>
              <span className="badge badge-neg">{t('km.negative', { n: counts.negative })}</span>
              {counts.neutral > 0 && <span className="badge">{t('km.neutral', { n: counts.neutral })}</span>}
            </>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="seg seg-sm km-filters no-scrollbar max-w-full overflow-x-auto" role="radiogroup" aria-label={t('km.filter')}>
          {FILTERS.map((f) => (
            <button key={f} type="button" role="radio" aria-checked={filter === f} onClick={() => onUi({ ...ui, filter: f, all: false })}
              className={`seg-btn flex-none ${filter === f ? 'is-active' : ''}`}>{t(`km.f.${f}` as StringKey)}</button>
          ))}
        </div>
        <button type="button" onClick={() => onUi({ ...ui, newestFirst: !newestFirst })} className="btn btn-ghost btn-sm !min-h-[32px]">{t(newestFirst ? 'km.newest' : 'km.oldest')} {newestFirst ? '↑' : '↓'}</button>
      </div>

      {filter === 'mine' && mine == null ? (
        <div className="mt-3 rounded-xl border border-dashed border-line-2 p-4">
          <p className="text-[13px] leading-[18px] text-muted">{t('km.mineNeedsMe')}</p>
          <button type="button" onClick={onPickMe} className="btn btn-accent btn-sm mt-2">{t('summary.whoButton')}</button>
        </div>
      ) : list.length === 0 ? (
        <p className="mt-3 text-[13px] text-muted">{t(!parsed ? 'km.noData' : filter === 'mine' ? 'km.noneMine' : 'km.none')}</p>
      ) : (
        <ol className="km-list mt-4" aria-label={t('km.title')}>
          {shown.map((k, i) => {
            const tn = tone(k);
            const tag = mySide
              ? t(`km.s.${sentimentFor(k, mySide)}` as StringKey)
              : k.side ? t('km.adv', { team: t(k.side === 'radiant' ? 'match.radiant' : 'match.dire') }) : t('km.even');
            const mineLine = myPart(k, i18n, me);
            const faces = k.involved.slice(0, 6);
            return (
              <li key={k.id} className="km-item">
                <span className="tnum km-time">{clock(k.time)}</span>
                <span className={`km-dot km-${tn}`} aria-hidden="true" />
                <div className="relative min-w-0">
                <button type="button" onClick={() => onOpen(k, i + 1, filter)} className={`moment-card km-card w-full ${onShare ? 'pr-11' : ''} ${highlight === k.id ? '!border-accent' : ''}`}>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="label !text-[10px]">{t(`summary.kind.${k.kind}` as StringKey)}</span>
                    <span className={`text-[11px] font-semibold ${tn === 'pos' ? 'text-pos' : tn === 'neg' ? 'text-neg' : 'text-muted'}`}>{tag}</span>
                  </span>
                  <span className="mt-1 block text-[14px] font-semibold leading-5 text-ink">{momentTitle(k, i18n, view)}</span>
                  <span className="mt-0.5 line-clamp-3 block text-[12px] leading-4 text-muted">{momentText(k, i18n, view)}</span>
                  {mineLine && <span className="mt-1 block text-[12px] font-semibold text-accent">{mineLine}</span>}
                  {faces.length > 0 && (
                    <span className="mt-2 flex flex-wrap gap-1" aria-hidden="true">
                      {faces.map((s) => { const h = heroOf(s); return <span key={s} className={`h-6 w-6 overflow-hidden rounded ${k.dead.includes(s) ? 'opacity-50 grayscale' : ''} ${s === me ? 'ring-2 ring-accent' : ''}`}>{h && <HeroPortrait hero={h} fill />}</span>; })}
                    </span>
                  )}
                  <span className="mt-2 block text-[12px] font-semibold text-accent">{t('km.view', { section: t(`section.${k.target.slide}` as StringKey) })} →</span>
                </button>
                {onShare && <ShareIcon onClick={() => onShare(k)} label={t('ms.shareAria', { clock: clock(k.time) })} />}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {list.length > SHOWN && (
        <button type="button" onClick={() => onUi({ ...ui, all: !all })} className="btn btn-ghost btn-sm mt-3 w-full">
          {all ? t('km.less') : t('km.more', { n: list.length - SHOWN })}
        </button>
      )}
      <p className="mt-3 text-[11px] leading-[14px] text-muted">{t('km.note')}</p>
    </section>
  );
}

/** A small Share button in a moment card's corner (outside the card's own button). */
export function ShareIcon({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label}
      className="absolute right-1.5 top-1.5 grid h-9 w-9 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-accent">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" /></svg>
    </button>
  );
}

/**
 * The moment a link pointed at, pinned above the feed: why the visitor is
 * here, the moment itself (told by team — the link carries no player), and
 * the way into its analysis. A moment that is not there says so and offers
 * the match.
 */
export function SharedMoment({ found, parsed, heroOf, onOpen, onShare, onHide, onMatch }: {
  found: SharedLookup;
  parsed: boolean;
  heroOf: (slot: number) => Hero | undefined;
  onOpen: (k: KeyMoment) => void;
  onShare: (k: KeyMoment) => void;
  /** Back to the plain feed. */
  onHide: () => void;
  /** The match's Overview. */
  onMatch: () => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const ref = useRef<HTMLElement>(null);
  // arriving from a link: the moment is what the visitor came for
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // just under the sticky tab bar (and the site header on wide screens), wherever they end
    const nav = document.querySelector<HTMLElement>('.match-nav');
    // where the bar ends once it sticks: its sticky top + its height
    const under = nav ? (parseFloat(getComputedStyle(nav).top) || 0) + nav.getBoundingClientRect().height : 0;
    window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - under - 22) });
  }, []);

  if (found.status === 'missing') {
    return (
      <section ref={ref} className="panel p-4 sm:p-5" aria-labelledby="ms-missing">
        <h2 id="ms-missing" className="font-display text-[16px] font-bold leading-6 text-ink">{t('ms.missing')}</h2>
        <p className="mt-1 text-[13px] leading-[18px] text-muted">{t(parsed ? 'ms.missing.text' : 'ms.missing.unparsed')}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={onMatch} className="btn btn-accent btn-sm">{t('ms.toMatch')}</button>
          {parsed && <button type="button" onClick={onHide} className="btn btn-ghost btn-sm">{t('ms.allMoments')}</button>}
        </div>
      </section>
    );
  }

  const k = found.moment;
  const view: MomentView = { mySide: null, me: null, heroOf, shown: [] };
  const faces = k.involved.slice(0, 8);
  return (
    <section ref={ref} className="panel !border-accent/50 p-4 sm:p-5" aria-labelledby="ms-shared">
      <div className="flex items-start justify-between gap-2">
        <p id="ms-shared" className="label !text-accent">{t('ms.banner')}</p>
        <button type="button" onClick={onHide} className="text-[12px] font-semibold text-muted hover:text-ink">{t('ms.hide')}</button>
      </div>
      {found.status === 'nearest' && <p className="mt-1 text-[12px] leading-4 text-muted">{t('ms.nearest')}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="tnum font-display text-[15px] font-bold text-ink">{clock(k.time)}</span>
        <span className="label !text-[10px]">{t(`summary.kind.${k.kind}` as StringKey)}</span>
        <span className={`text-[11px] font-semibold ${k.side === 'radiant' ? 'text-pos' : k.side === 'dire' ? 'text-neg' : 'text-muted'}`}>
          {k.side ? t('km.adv', { team: t(k.side === 'radiant' ? 'match.radiant' : 'match.dire') }) : t('km.even')}
        </span>
      </div>
      <h3 className="mt-1 font-display text-[19px] font-bold leading-[26px] text-ink sm:text-[22px] sm:leading-[30px]">{momentTitle(k, i18n, view)}</h3>
      <p className="mt-1 text-[13px] leading-[18px] text-muted">{momentText(k, i18n, view)}</p>
      {k.kind === 'fight' && (
        <p className="tnum mt-2 font-display text-[22px] font-bold">
          <span className={k.side === 'radiant' ? 'text-pos' : 'text-muted'}>{k.direDeaths}</span>
          <span className="mx-2 text-[13px] font-semibold text-muted">{t('ms.card.kills')}</span>
          <span className={k.side === 'dire' ? 'text-neg' : 'text-muted'}>{k.radiantDeaths}</span>
        </p>
      )}
      {faces.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5" aria-hidden="true">
          {faces.map((sl) => { const h = heroOf(sl); return <span key={sl} className={`h-8 w-8 overflow-hidden rounded-md ${k.dead.includes(sl) ? 'opacity-50 grayscale' : ''}`}>{h && <HeroPortrait hero={h} fill />}</span>; })}
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={() => onOpen(k)} className="btn btn-accent btn-sm">{t('ms.open')} →</button>
        <button type="button" onClick={() => onShare(k)} className="btn btn-ghost btn-sm">{t('ms.share')}</button>
      </div>
    </section>
  );
}
