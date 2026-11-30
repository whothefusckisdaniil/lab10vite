import { useMemo } from 'react';
import { useI18n } from '../../i18n';
import type { StringKey } from '../../i18n/strings';
import { CATEGORY_OF, FEED, sentimentFor, type KeyMoment, type MomentCategory, type Side } from '../../match/summary';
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
export function KeyMomentsFeed({ feed, events, mine, parsed, heroOf, mySide, me, onOpen, onPickMe, ui, onUi }: {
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
                <button type="button" onClick={() => onOpen(k, i + 1, filter)} className="moment-card km-card">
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
