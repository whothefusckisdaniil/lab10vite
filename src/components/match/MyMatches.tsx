import { useEffect, useState } from 'react';
import { langPath, useI18n } from '../../i18n';
import type { StringKey } from '../../i18n/strings';
import type { Hero } from '../../types';
import { fetchRecent, searchPlayers, type SearchHit } from '../../player/api';
import { parsePlayerInput } from '../../player/parseId';
import type { RecentGame } from '../../player/poolStats';
import { useMe } from '../../player/usePlayer';
import { HeroPortrait } from '../HeroPortrait';
import { ScrollStrip } from '../ui';

type Load = { kind: 'loading' } | { kind: 'ready'; games: RecentGame[] } | { kind: 'error' };

function ago(t: (k: StringKey, v?: Record<string, string | number>) => string, unixSec: number, now = Date.now()): string {
  const min = Math.max(0, Math.round((now - unixSec * 1000) / 60_000));
  if (min < 60) return t('match.recent.min', { n: Math.max(1, min) });
  const h = Math.round(min / 60);
  if (h < 24) return t('match.recent.h', { n: h });
  return t('match.recent.d', { n: Math.round(h / 24) });
}

/** A strip of a player's last matches (fresh each time; the cached list if the service is down). */
function RecentStrip({ accountId, title, hint, heroById, current, onPick }: {
  accountId: number;
  title: string;
  hint: string;
  heroById: Map<number, Hero> | undefined;
  current: number | null;
  onPick: (matchId: number, accountId: number) => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  useEffect(() => {
    let alive = true;
    setLoad({ kind: 'loading' });
    fetchRecent(accountId, { fresh: true })
      .then((games) => alive && setLoad({ kind: 'ready', games }))
      .catch(() => alive && setLoad({ kind: 'error' }));
    return () => { alive = false; };
  }, [accountId]);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="label">{title}</h3>
        <span className="hidden text-[11px] text-muted sm:block">{hint}</span>
      </div>
      {load.kind === 'loading' && (
        <div className="mt-2 flex gap-2 overflow-hidden" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map((k) => <div key={k} className="skeleton h-[124px] w-[104px] flex-none !rounded-xl" />)}
        </div>
      )}
      {load.kind === 'error' && <p className="mt-2 text-[13px] text-muted">{t('match.recent.error')}</p>}
      {load.kind === 'ready' && (load.games.length === 0 ? (
        <p className="mt-2 text-[13px] text-muted">{t('match.recent.none')}</p>
      ) : (
        <div className="-mx-4 mt-2 sm:-mx-6"><ScrollStrip className="stagger flex snap-x scroll-pl-4 gap-2 px-4 pb-2 pt-1 sm:scroll-pl-6 sm:px-6" label={title} prevLabel={t('match.recent.prev')} nextLabel={t('match.recent.next')}>
          {load.games.map((g, i) => {
            const h = heroById?.get(g.heroId);
            const on = current === g.matchId;
            return (
              <li key={g.matchId} className="flex-none snap-start" style={{ '--i': i } as React.CSSProperties}>
                <button type="button" onClick={() => onPick(g.matchId, accountId)} aria-pressed={on}
                  aria-label={`${h ? i18n.heroName(h) : ''} · ${t(g.win ? 'match.win' : 'match.loss')} · ${g.kills}/${g.deaths}/${g.assists} · ${ago(t, g.start)}`}
                  className={`my-match ${on ? 'is-on' : ''}`}>
                  <span className={`relative block h-14 w-full overflow-hidden rounded-lg border-b-[3px] ${g.win ? 'border-pos' : 'border-neg'}`}>
                    {h && <HeroPortrait hero={h} fill />}
                    {g.gameMode === 23 && <span className="absolute left-1 top-1 rounded bg-black/70 px-1 text-[9px] font-bold uppercase tracking-[0.06em] text-accent">{t('match.recent.turbo')}</span>}
                  </span>
                  <span className={`mt-1.5 block text-left text-[11px] font-bold leading-[14px] ${g.win ? 'text-pos' : 'text-neg'}`}>{t(g.win ? 'match.recent.w' : 'match.recent.l')}</span>
                  <span className="tnum block text-left text-[12px] font-semibold leading-4 text-ink" title={t('cover.kda')}>{g.kills}/{g.deaths}/{g.assists}</span>
                  <span className="block truncate text-left text-[10px] text-muted">{ago(t, g.start)}</span>
                </button>
              </li>
            );
          })}
        </ScrollStrip></div>
      ))}
    </div>
  );
}

type Find = { kind: 'idle' } | { kind: 'searching' } | { kind: 'hits'; q: string; hits: SearchHit[] } | { kind: 'vanity' } | { kind: 'error' };

/**
 * The way into a match without its ID: find a player by nickname, Steam link
 * or Dota ID and pick one of their last matches. With a connected profile your
 * own matches come first ("another player" opens the search).
 */
export function MyMatches({ heroById, current, onPick }: {
  heroById: Map<number, Hero> | undefined;
  current: number | null;
  onPick: (matchId: number, accountId: number) => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const me = useMe();
  const hidden = me.profile?.hidden ?? false;
  const [who, setWho] = useState<{ id: number; name: string } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [text, setText] = useState('');
  const [find, setFind] = useState<Find>({ kind: 'idle' });
  const mine = me.id != null && !hidden;
  const showSearch = !who && (!mine || searchOpen);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const input = parsePlayerInput(text);
    if (input.kind === 'empty') return;
    if (input.kind === 'vanity') { setFind({ kind: 'vanity' }); return; }
    if (input.kind === 'id') { setWho({ id: input.id, name: `#${input.id}` }); setFind({ kind: 'idle' }); return; }
    setFind({ kind: 'searching' });
    try {
      const hits = await searchPlayers(input.q, 8);
      setFind({ kind: 'hits', q: input.q, hits });
    } catch {
      setFind({ kind: 'error' });
    }
  }

  const finder = (
    <div>
      <h3 className="label">{t('match.find.title')}</h3>
      <form onSubmit={submit} className="mt-2 flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('match.find.placeholder')} aria-label={t('match.find.placeholder')} autoComplete="off"
          className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-bg-2 px-3 text-[15px] text-ink placeholder:text-muted focus:border-accent focus:outline-none" />
        <button type="submit" className="btn btn-accent">{t('match.find.go')}</button>
      </form>
      {find.kind === 'searching' && <p className="mt-2 text-[13px] text-muted">{t('profile.searching')}</p>}
      {find.kind === 'vanity' && <p className="mt-2 text-[13px] leading-[18px] text-muted" role="alert">{t('profile.vanity')}</p>}
      {find.kind === 'error' && <p className="mt-2 text-[13px] text-muted" role="alert">{t('match.find.error')}</p>}
      {find.kind === 'hits' && (find.hits.length === 0
        ? <p className="mt-2 text-[13px] text-muted">{t('profile.searchNone', { q: find.q })}</p>
        : (
          <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {find.hits.map((h) => (
              <li key={h.id}>
                <button type="button" onClick={() => { setWho({ id: h.id, name: h.name }); setFind({ kind: 'idle' }); }}
                  className="flex w-full items-center gap-2.5 rounded-xl border border-line bg-surface px-2.5 py-2 text-left hover:border-accent">
                  {h.avatar ? <img src={h.avatar} alt="" width={32} height={32} className="h-8 w-8 flex-none rounded-lg" loading="lazy" /> : <span className="h-8 w-8 flex-none rounded-lg bg-surface-2" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold text-ink">{h.name}</span>
                    {h.lastMatch && <span className="block text-[11px] text-muted">{t('match.find.last', { date: new Date(h.lastMatch).toLocaleDateString(i18n.lang === 'ru' ? 'ru-RU' : 'en-GB') })}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ))}
      {me.id == null && (
        <p className="mt-2 text-[12px] text-muted">{t('match.find.or')} <a href={`${langPath(i18n.lang)}?profile`} className="text-accent hover:underline">{t('match.recent.connectBtn')}</a></p>
      )}
    </div>
  );

  return (
    <div className="mt-4">
      {who ? (
        <>
          <RecentStrip accountId={who.id} title={t('match.find.recentOf', { name: who.name })} hint={t('match.find.hint')} heroById={heroById} current={current} onPick={onPick} />
          <button type="button" onClick={() => { setWho(null); setSearchOpen(true); }} className="mt-1 text-[12px] font-semibold text-accent hover:underline">{t('match.find.other')}</button>
        </>
      ) : showSearch ? finder : (
        <>
          <RecentStrip accountId={me.id!} title={t('match.recent.title')} hint={t('match.recent.hint')} heroById={heroById} current={current} onPick={onPick} />
          <button type="button" onClick={() => setSearchOpen(true)} className="mt-1 text-[12px] font-semibold text-accent hover:underline">{t('match.find.other')}</button>
        </>
      )}
      {mine && searchOpen && !who && (
        <button type="button" onClick={() => setSearchOpen(false)} className="mt-2 text-[12px] font-semibold text-muted hover:text-ink">← {t('match.recent.title')}</button>
      )}
      {me.id != null && hidden && !who && <p className="mt-2 text-[13px] leading-[18px] text-muted">{t('match.recent.hidden')}</p>}
    </div>
  );
}
