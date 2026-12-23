import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../../i18n';
import type { StringKey } from '../../i18n/strings';
import type { Hero } from '../../types';
import { APP_CONFIG } from '../../config';
import { staticUrl } from '../../data/staticUrl';
import { fetchRecent, loadHeroGames, loadHistory, type PlayerProfile } from '../../player/api';
import type { RecentGame } from '../../player/poolStats';
import { rankInfo } from '../../player/rankBracket';
import { weeklyReview } from '../../player/weeklyReview';
import { patchHeroes, type DailyFile, type PatchHeroes } from '../../player/patchHeroes';
import { cachedMatch } from '../../match/api';
import { goalProgress } from '../../goals/calculations';
import { goalActions, useGoals } from '../../goals/useGoals';
import { ImprovementGoalCard, type GoalProgressState } from '../goals/ImprovementGoalCard';
import { WeeklyReviewCard, type WeeklyState } from './WeeklyReviewCard';
import { HeroPortrait } from '../HeroPortrait';

type Load<T> = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; value: T };

let dailyOnce: Promise<DailyFile> | null = null;
const loadDaily = () => (dailyOnce ??= fetch(staticUrl('data', 'daily.json')).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<DailyFile>; }).catch((e) => { dailyOnce = null; throw e; }));

function ago(t: (k: StringKey, v?: Record<string, string | number>) => string, unixSec: number, now = Date.now()): string {
  const min = Math.max(0, Math.round((now - unixSec * 1000) / 60_000));
  if (min < 60) return t('match.recent.min', { n: Math.max(1, min) });
  const h = Math.round(min / 60);
  if (h < 24) return t('match.recent.h', { n: h });
  return t('match.recent.d', { n: Math.round(h / 24) });
}

/**
 * The draft page for someone who came back (a saved profile, nothing on the
 * board yet): the last match one tap from its analysis, the active goal, the
 * week, and the patch's effect on the heroes they play. The draft stays the
 * page's main action: one pick and the results take this place.
 */
export function HomeBack({ profile, heroById, onOpenMatch, onProfile }: {
  profile: PlayerProfile;
  heroById: Map<number, Hero>;
  onOpenMatch: (matchId: number) => void;
  onProfile: () => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const [last, setLast] = useState<Load<RecentGame | null>>({ kind: 'loading' });
  const [weekly, setWeekly] = useState<WeeklyState>({ kind: 'loading' });
  const [goalState, setGoalState] = useState<GoalProgressState | null>(null);
  const [patch, setPatch] = useState<PatchHeroes | null>(null);
  const goals = useGoals();
  const goal = goals.active?.accountId === profile.id ? goals.active : null;
  const bracket = rankInfo(profile.rankTier)?.bracket ?? null;

  useEffect(() => {
    let alive = true;
    fetchRecent(profile.id)
      .then((games) => alive && setLast({ kind: 'ready', value: games[0] ?? null }))
      .catch(() => alive && setLast({ kind: 'error' }));
    const now = Date.now();
    loadHistory(profile.id, now / 1000 - 2 * APP_CONFIG.player.weekly.days * 86400, { now })
      .then((h) => alive && setWeekly({ kind: 'ready', review: weeklyReview(h.games, now), stale: h.stale, fetchedAt: h.fetchedAt }))
      .catch(() => alive && setWeekly({ kind: 'error' }));
    return () => { alive = false; };
  }, [profile.id]);

  useEffect(() => {
    if (!goal) { setGoalState(null); return; }
    let alive = true;
    setGoalState({ kind: 'loading' });
    loadHeroGames(goal.accountId, goal.heroId, goal.gameMode)
      .then((games) => alive && setGoalState({ kind: 'ready', progress: goalProgress(goal, games) }))
      .catch(() => alive && setGoalState({ kind: 'error' }));
    return () => { alive = false; };
  }, [goal]);

  const played = profile.heroes90.length ? profile.heroes90 : profile.heroes;
  useEffect(() => {
    let alive = true;
    loadDaily().then((d) => alive && setPatch(patchHeroes(d, played, bracket))).catch(() => alive && setPatch(null));
    return () => { alive = false; };
  }, [played, bracket]);

  const name = profile.name?.trim();
  const g = last.kind === 'ready' ? last.value : null;
  const h = g ? heroById.get(g.heroId) : undefined;
  const analysed = useMemo(() => (g ? cachedMatch(g.matchId) != null : false), [g]);

  return (
    <section className="mb-6 grid grid-cols-[minmax(0,1fr)] gap-3" aria-labelledby="home-back-title">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="home-back-title" className="font-display text-[18px] font-bold leading-6 text-ink sm:text-[20px]">
          {name ? t('home.titleName', { name }) : t('home.title')}
        </h2>
        <button type="button" onClick={onProfile} className="text-[13px] font-semibold text-accent hover:underline">{t('home.profile')} →</button>
      </div>
      <p className="-mt-2 text-[13px] leading-[18px] text-muted">{t('home.lead')}</p>

      {/* the last match, one tap from its analysis */}
      {last.kind === 'loading' && <div className="skeleton h-[76px] !rounded-[var(--radius-card)]" aria-hidden="true" />}
      {g && (
        <button type="button" onClick={() => onOpenMatch(g.matchId)}
          className="group flex items-center gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-3 text-left transition-colors hover:border-accent">
          <span className={`relative block h-[52px] w-[92px] flex-none overflow-hidden rounded-lg border-b-[3px] ${g.win ? 'border-pos' : 'border-neg'}`}>
            {h && <HeroPortrait hero={h} fill />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="label block">{t('home.lastMatch')}</span>
            <span className="mt-0.5 block truncate text-[14px] font-semibold text-ink">
              <span className={g.win ? 'text-pos' : 'text-neg'}>{t(g.win ? 'match.recent.w' : 'match.recent.l')}</span>
              {h ? ` · ${i18n.heroName(h)}` : ''} · <span className="tnum">{g.kills}/{g.deaths}/{g.assists}</span>
            </span>
            <span className="block text-[12px] text-muted">{ago(t, g.start)}{g.gameMode === 23 ? ` · ${t('match.recent.turbo')}` : ''}</span>
          </span>
          <span className="flex-none text-[13px] font-semibold text-accent group-hover:underline">{t(analysed ? 'home.openAnalysis' : 'home.analyse')} →</span>
        </button>
      )}

      {goal && goalState && <ImprovementGoalCard goal={goal} state={goalState} hero={heroById.get(goal.heroId)} onComplete={() => goalActions.complete()} />}

      <WeeklyReviewCard state={weekly} isMe heroById={heroById} />

      {patch && (
        <section className="panel p-4 sm:p-6" aria-labelledby="home-patch-title">
          <h3 id="home-patch-title" className="font-display text-[16px] font-bold text-ink">{t('home.patch.title', { patch: patch.patch })}</h3>
          <p className="mt-1 text-[13px] leading-[18px] text-muted">{t('home.patch.text', { rank: t((bracket ? `rank.${bracket}` : 'rank.all') as StringKey) })}</p>
          <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-1.5">
            {patch.heroes.map((x) => {
              const hero = heroById.get(x.heroId);
              return (
                <li key={x.heroId} className="panel-2 flex items-center gap-2.5 px-2.5 py-2">
                  <span className="relative inline-block h-8 w-[56px] flex-none overflow-hidden rounded-md">{hero && <HeroPortrait hero={hero} fill variant="small" />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-ink">{hero ? i18n.heroName(hero) : `#${x.heroId}`}</span>
                    <span className="block text-[11px] text-muted">{t('home.patch.yours', { n: x.games })}</span>
                  </span>
                  {x.winrate != null && <span className="tnum text-[13px] text-ink">{x.winrate.toFixed(1)}%</span>}
                  <span className={`tnum w-[72px] flex-none text-right text-[13px] font-semibold ${x.delta == null ? 'text-muted' : x.delta >= 0.5 ? 'text-pos' : x.delta <= -0.5 ? 'text-neg' : 'text-muted'}`}>
                    {x.delta == null ? t('home.patch.few') : `${x.delta > 0 ? '+' : x.delta < 0 ? '−' : '±'}${Math.abs(x.delta).toFixed(1)} ${t('home.patch.pp')}`}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </section>
  );
}
