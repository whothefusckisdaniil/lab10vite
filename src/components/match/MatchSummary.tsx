import type { ReactNode } from 'react';
import { useI18n } from '../../i18n';
import type { StringKey } from '../../i18n/strings';
import type { MatchModel } from '../../match/model';
import type { KeyMoment, MatchOverview, OverviewFact, Side } from '../../match/summary';
import type { Hero } from '../../types';

import { clock, kGold, momentText, momentTitle, type MomentView } from './momentText';

/**
 * Match Summary 2.0 — the entry to the analysis: what happened (overview),
 * where the game turned (up to three key moments, each opening the slide
 * that shows it) and, below, the personal part. Display only: everything is
 * computed in src/match/summary.
 */
export function MatchSummary({ m, overview, moments, heroOf, personal, onOpenMoment, mySide = null, me = null, feedCount = 0 }: {
  m: MatchModel;
  /** The chosen player's side and slot: events read from their team's side. */
  mySide?: Side | null;
  me?: number | null;
  /** Events in the Key Moments feed below ("all moments" link). */
  feedCount?: number;
  overview: MatchOverview;
  moments: KeyMoment[];
  heroOf: (slot: number) => Hero | undefined;
  /** "Your performance": the review card, or the prompt to pick yourself. */
  personal: ReactNode;
  onOpenMoment: (k: KeyMoment, rank: number) => void;
}) {
  const i18n = useI18n();
  const { t, lang } = i18n;
  const team = (s: Side) => t(s === 'radiant' ? 'match.radiant' : 'match.dire');
  const winnerScore = m.radiantWin ? [m.radiantScore, m.direScore] : [m.direScore, m.radiantScore];
  const deficit = overview.facts.find((f) => f.kind === 'deficit');
  const lead = overview.facts.find((f) => f.kind === 'lead');

  const factText = (f: OverviewFact) => {
    switch (f.kind) {
      case 'fights': return t('summary.fact.fights', { won: f.won, total: f.total });
      case 'roshan': return t('summary.fact.roshan', { n: f.n });
      case 'lanes': return t('summary.fact.lanes', { won: f.won, total: f.total });
      case 'lead': return t('summary.fact.lead', { gold: kGold(f.gold, lang), min: f.minute });
      case 'deficit': return t('summary.fact.deficit', { gold: kGold(f.gold, lang) });
      case 'barracks': return t('summary.fact.barracks', { n: f.n });
    }
  };

  const view: MomentView = { mySide, me, heroOf, shown: moments };

  return (
    <section className="panel mb-4 overflow-hidden p-4 sm:p-6" aria-labelledby="summary-title">
      {/* 01 · overview */}
      <div className="label text-accent">{t('summary.kicker')}</div>
      <h2 id="summary-title" className="mt-1 font-display text-[20px] font-bold leading-6 text-ink sm:text-[24px] sm:leading-[30px]">
        {t(`summary.head.${overview.reason}` as StringKey, { team: team(overview.winner), min: overview.minute, gold: deficit && 'gold' in deficit ? kGold(deficit.gold, lang) : lead && 'gold' in lead ? kGold(lead.gold, lang) : '' })}
      </h2>
      <div className="tnum mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted">
        <span>{t('summary.winner')}: <b className={overview.winner === 'radiant' ? 'text-pos' : 'text-neg'}>{team(overview.winner)}</b></span>
        <span>{t('summary.kills')}: <b className="text-ink">{winnerScore[0]} : {winnerScore[1]}</b></span>
        <span>{t('summary.duration')}: <b className="text-ink">{clock(m.duration)}</b></span>
      </div>
      {overview.facts.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {overview.facts.map((f) => <li key={f.kind} className="badge !h-auto !py-1 !text-[12px] !font-medium !text-ink">{factText(f)}</li>)}
        </ul>
      )}

      {/* 02 · key moments */}
      <div className="mt-5 flex items-baseline justify-between gap-2">
        <h3 className="label">{t('summary.moments')}</h3>
        {feedCount > moments.length
          ? <button type="button" onClick={() => document.getElementById('key-moments')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="text-[12px] font-semibold text-accent hover:underline">{t('summary.allMoments', { n: feedCount })} ↓</button>
          : moments.length > 0 && <span className="hidden text-[11px] text-muted sm:block">{t('summary.momentsHint')}</span>}
      </div>
      {moments.length === 0 ? (
        <p className="mt-2 text-[13px] text-muted">{t(m.parsed ? 'summary.noMoments' : 'summary.noMomentsData')}</p>
      ) : (
        <ol className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-3">
          {moments.map((k, i) => {
            const tone = k.side == null ? 'text-muted' : mySide ? (k.side === mySide ? 'text-pos' : 'text-neg') : k.side === 'radiant' ? 'text-pos' : 'text-neg';
            const kills = k.kind === 'fight' ? (k.side === 'dire' ? `${k.radiantDeaths} : ${k.direDeaths}` : `${k.direDeaths} : ${k.radiantDeaths}`) : null;
            return (
              <li key={k.id}>
                <button type="button" onClick={() => onOpenMoment(k, i + 1)} className="moment-card">
                  <span className="flex items-center justify-between gap-2">
                    <span className="tnum text-[12px] font-semibold text-accent">{clock(k.time)}</span>
                    <span className="label !text-[10px]">{t(`summary.kind.${k.kind}` as StringKey)}</span>
                  </span>
                  <span className={`mt-1 block text-[14px] font-semibold leading-5 ${tone}`}>{momentTitle(k, i18n, view)}</span>
                  <span className="mt-1 line-clamp-3 block text-[12px] leading-4 text-muted">{momentText(k, i18n, view)}</span>
                  <span className="tnum mt-2 flex flex-wrap gap-x-3 text-[11px] text-muted">
                    {kills && <span>{t('summary.kills')} <b className="text-ink">{kills}</b></span>}
                    {k.gold != null && k.gold > 0 && <span>{t('summary.gold')} <b className="text-ink">+{kGold(k.gold, lang)}</b></span>}
                  </span>
                  <span className="mt-2 block text-[12px] font-semibold text-accent">{t('summary.open')} →</span>
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {/* 03 · your performance */}
      <div className="mt-5">
        <h3 className="label mb-2">{t('summary.yours')}</h3>
        {personal}
      </div>
      <p className="mt-3 text-[11px] leading-[14px] text-muted">{t('summary.note')}</p>
    </section>
  );
}
