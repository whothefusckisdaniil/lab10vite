import { useI18n } from '../../i18n';
import type { StringKey } from '../../i18n/strings';
import type { MatchModel, MatchPlayer } from '../../match/model';
import type { KeyMoment, MatchOverview, OverviewFact, Side } from '../../match/summary';
import type { Hero } from '../../types';
import { HeroPortrait } from '../HeroPortrait';
import { clock, kGold, momentText, momentTitle, type MomentView } from './momentText';

/**
 * The Overview tab, block by block: the result, what happened, the top three
 * moments. Display only: everything is computed in src/match/summary. The
 * personal part (the review card) sits between them in MatchPage.
 */

/** 01 · the result: who won, the score, the length, both line-ups. */
export function MatchResult({ m, me, heroOf, meta, turbo }: {
  m: MatchModel; me: number | null; heroOf: (slot: number) => Hero | undefined; meta: string; turbo: boolean;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const team = (radiant: boolean) => t(radiant ? 'match.radiant' : 'match.dire');
  const mine = me != null ? m.players[me] : null;
  const won = mine ? mine.radiant === m.radiantWin : null;
  const line = (radiant: boolean) => {
    const ps = m.players.filter((p) => p.radiant === radiant);
    return (
      <div className="min-w-0">
        <div className={`label mb-1 ${radiant ? '!text-pos' : '!text-neg'}`}>{team(radiant)}{radiant === m.radiantWin ? ` · ${t('match.win')}` : ''}</div>
        <ul className="grid grid-cols-5 gap-1">
          {ps.map((p: MatchPlayer) => {
            const h = heroOf(p.slot);
            return (
              <li key={p.slot} className="min-w-0" title={h ? i18n.heroName(h) : undefined}>
                <span className={`block aspect-square overflow-hidden rounded-md border-b-2 ${radiant ? 'border-pos' : 'border-neg'} ${me === p.slot ? 'ring-2 ring-accent' : ''}`}>{h && <HeroPortrait hero={h} fill />}</span>
                <span className="tnum mt-0.5 block text-center text-[10px] font-semibold leading-3 text-muted">{p.kills}/{p.deaths}/{p.assists}</span>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };
  return (
    <section className="panel p-4 sm:p-6" aria-labelledby="result-title">
      <div className="label truncate">{meta}</div>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <h2 id="result-title" className={`font-display text-[24px] font-bold leading-7 sm:text-[28px] sm:leading-8 ${won === true ? 'text-pos' : won === false ? 'text-neg' : 'text-ink'}`}>
            {won === null ? t('ov.won', { team: team(m.radiantWin) }) : t(won ? 'ov.victory' : 'ov.defeat')}
          </h2>
          {mine && <p className="mt-0.5 text-[13px] text-muted">{t('ov.as', { hero: (() => { const h = heroOf(mine.slot); return h ? i18n.heroName(h) : `#${mine.heroId}`; })(), team: team(mine.radiant) })}</p>}
        </div>
        <div className="tnum flex items-baseline gap-3 font-display font-bold">
          <span className={`text-[32px] leading-none ${m.radiantWin ? 'text-pos' : 'text-muted'}`}>{m.radiantScore}</span>
          <span className="text-[18px] text-muted">:</span>
          <span className={`text-[32px] leading-none ${!m.radiantWin ? 'text-neg' : 'text-muted'}`}>{m.direScore}</span>
          <span className="ml-2 font-sans text-[14px] font-semibold text-muted">{clock(m.duration)}</span>
        </div>
      </div>
      {turbo && <p className="notice mt-3 !text-[12px] !leading-4">{t('turbo.matchNote')}</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 sm:gap-5">{line(true)}{line(false)}</div>
    </section>
  );
}

/** 02 · what happened: one headline and up to three facts from the data. */
export function SummaryBlock({ overview }: { overview: MatchOverview }) {
  const { t, lang } = useI18n();
  const team = (s: Side) => t(s === 'radiant' ? 'match.radiant' : 'match.dire');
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
  return (
    <section className="panel p-4 sm:p-6" aria-labelledby="summary-title">
      <div className="label text-accent">{t('summary.kicker')}</div>
      <h2 id="summary-title" className="mt-1 font-display text-[19px] font-bold leading-6 text-ink sm:text-[22px] sm:leading-7">
        {t(`summary.head.${overview.reason}` as StringKey, { team: team(overview.winner), min: overview.minute, gold: deficit && 'gold' in deficit ? kGold(deficit.gold, lang) : lead && 'gold' in lead ? kGold(lead.gold, lang) : '' })}
      </h2>
      {overview.facts.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {overview.facts.map((f) => <li key={f.kind} className="badge !h-auto !py-1 !text-[12px] !font-medium !text-ink">{factText(f)}</li>)}
        </ul>
      )}
      <p className="mt-3 text-[11px] leading-[14px] text-muted">{t('summary.note')}</p>
    </section>
  );
}

/** 04 · the top three moments, each opening its place in Analysis; "all moments" opens the Moments tab. */
export function TopMoments({ m, moments, heroOf, mySide = null, me = null, feedCount = 0, onOpenMoment, onAll }: {
  m: MatchModel;
  moments: KeyMoment[];
  heroOf: (slot: number) => Hero | undefined;
  /** The chosen player's side and slot: events read from their team's side. */
  mySide?: Side | null;
  me?: number | null;
  /** Events in the Moments tab. */
  feedCount?: number;
  onOpenMoment: (k: KeyMoment, rank: number) => void;
  onAll: () => void;
}) {
  const i18n = useI18n();
  const { t, lang } = i18n;
  const view: MomentView = { mySide, me, heroOf, shown: moments };
  return (
    <section className="panel p-4 sm:p-6" aria-labelledby="top-moments-title">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="top-moments-title" className="label">{t('summary.moments')}</h2>
        {feedCount > 0 && <button type="button" onClick={onAll} className="text-[12px] font-semibold text-accent hover:underline">{t('summary.allMoments', { n: feedCount })} →</button>}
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
                  <span className="mt-2 block text-[12px] font-semibold text-accent">{t('km.view', { section: t(`section.${k.target.slide}` as StringKey) })} →</span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
