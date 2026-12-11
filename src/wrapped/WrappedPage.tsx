import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Hero } from '../types';
import { loadBuildIndex, loadDataset } from '../data/dataset';
import { useI18n } from '../i18n';
import { trackEvent, trackOnce } from '../analytics';
import { get, searchPlayers, type SearchHit } from '../player/api';
import { parsePlayerInput } from '../player/parseId';
import { useMe } from '../player/usePlayer';
import { accountApi } from '../player/account';
import { loadWrappedYear, WrappedError, type WrappedData, type WrappedErrorKind, type WrappedStep, type WrappedYear } from './api';
import { resolveTimeZone } from './stats';
import { buildStory, cardRarity, topBadges, type Story } from './story';
import { makeFmt, type Fmt } from './strings';
import { archetypeWhy, reducedMotion, SlideView, type SlideCtx } from './slides';
import { preloadHeroRender } from './HeroRender';
import { askMotion, startTilt } from './fx';
import { createWrappedMusic, type WrappedMusic } from './music';
import { renderWrappedPoster, type PosterData } from './poster';
import { cardRecord } from './PlayerCard';
import { renderSlideCard, slideCard } from './slideCard';
import { Compare } from './Compare';
import { encodeShare } from '../../api/_lib/wrappedShare';
import { WRAPPED_SEASON, WRAPPED_YEAR, wrappedAccess, wrappedPath, wrappedSeason } from './entry';
import './wrapped.css';

/**
 * LastPick Wrapped: /wrapped, /ru/wrapped. Pick a player → load the year
 * (src/wrapped/api.ts, cached) → a story of full-screen slides the viewer
 * moves through at their own pace. Its own chunk, loaded only here.
 */

const MUSIC_KEY = 'lp.wrapped.music';
const VOLUME_KEY = 'lp.wrapped.volume';

type Phase =
  | { kind: 'closed' }
  | { kind: 'entry' }
  | { kind: 'loading'; id: number; step: WrappedStep; share?: number; queue?: number | null }
  | { kind: 'error'; id: number; error: WrappedErrorKind }
  | { kind: 'ready'; year: WrappedYear; story: Story; heroById: Map<number, Hero>; items: ItemNames };

function readUrl(): { id: number | null } {
  try {
    const id = Number(new URLSearchParams(window.location.search).get('player'));
    return { id: Number.isInteger(id) && id > 0 ? id : null };
  } catch {
    return { id: null };
  }
}

/** Keep the address shareable: ?player=ID, no history entry (an old &mode= goes: the story has both modes). */
function writeUrl(id: number | null) {
  try {
    const p = new URLSearchParams(window.location.search);
    if (id) p.set('player', String(id)); else p.delete('player');
    p.delete('mode');
    const qs = p.toString().replace(/wrapped=(&|$)/, 'wrapped$1');
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
  } catch { /* sandboxed */ }
}

const pref = (key: string, fallback: string) => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } };
const savePref = (key: string, v: string) => { try { localStorage.setItem(key, v); } catch { /* not remembered */ } };

/** Item names: the builds index (key + English name) first, then OpenDota's id → key list for the rest. */
type ItemNames = Map<number, { key: string; name: string }>;
/** OpenDota's item id → key list, shared with the match pages' week-long copy (lp.const.item_ids). */
async function loadItemIds(): Promise<Record<string, string> | null> {
  const key = 'lp.const.item_ids';
  try {
    const c = JSON.parse(localStorage.getItem(key) ?? 'null') as { at: number; v: Record<string, string> } | null;
    if (c && Date.now() - c.at < 7 * 864e5) return c.v;
  } catch { /* ignore */ }
  const v = await get<Record<string, string>>('/constants/item_ids');
  try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), v })); } catch { /* ignore */ }
  return v;
}

async function loadItemNames(): Promise<ItemNames> {
  const [ix, ids] = await Promise.all([loadBuildIndex().catch(() => null), loadItemIds().catch(() => null)]);
  const out: ItemNames = new Map();
  const human = (key: string) => key.replace(/^recipe_/, '').split('_').map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');
  for (const [id, key] of Object.entries(ids ?? {})) out.set(Number(id), { key, name: human(key) });
  for (const [id, v] of Object.entries(ix?.items ?? {})) out.set(Number(id), { key: v[0], name: v[1] });
  return out;
}

/* ───────────── icons ───────────── */

const I = {
  close: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>,
  share: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12" /><path d="M7 8l5-5 5 5" /><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></svg>,
  spinner: <svg className="wr-spin" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9" /></svg>,
  restart: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /></svg>,
  soundOn: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /></svg>,
  soundOff: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="M17 9l5 6M22 9l-5 6" /></svg>,
  prev: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>,
  next: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>,
};

function Mark({ className = '', size }: { className?: string; size?: number }) {
  return (
    <svg className={className} viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
      <defs><linearGradient id="wr-mg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFE29A" /><stop offset="1" stopColor="#E07A12" /></linearGradient></defs>
      <path fill="url(#wr-mg)" d="M44.48 9.52A7.8 7.8 0 0 1 55.52 9.52L90.48 44.48A7.8 7.8 0 0 1 90.48 55.52L55.52 90.48A7.8 7.8 0 0 1 44.48 90.48L9.52 55.52A7.8 7.8 0 0 1 9.52 44.48Z" />
      <path fill="#050608" transform="rotate(-45 50 50)" d="M27 44 L53 44 L53 31 L75 50 L53 69 L53 56 L27 56 Z" />
    </svg>
  );
}

function Fx() {
  // a dozen embers, positioned once; hidden for reduced motion (CSS)
  const embers = useMemo(() => Array.from({ length: 12 }, (_, i) => ({
    left: `${(i * 37) % 100}%`, dur: `${14 + ((i * 7) % 9)}s`, delay: `${-((i * 3.1) % 14)}s`, x: `${((i * 23) % 60) - 30}px`, size: i % 3 === 0 ? 5 : 3,
  })), []);
  return (
    <div className="wr-fx" aria-hidden="true">
      <div className="wr-glow a" />
      <div className="wr-glow b" />
      <div className="wr-grain" />
      {embers.map((e, i) => (
        <i key={i} className="wr-ember" style={{ left: e.left, width: e.size, height: e.size, animationDuration: e.dur, animationDelay: e.delay, ['--x' as string]: e.x }} />
      ))}
    </div>
  );
}

/* ───────────── page ───────────── */

export default function WrappedPage({ from, preview = false, onExit }: { from: 'home' | 'link' | 'direct'; preview?: boolean; onExit: () => void }) {
  const i18n = useI18n();
  const fmt = useMemo(() => makeFmt(i18n.lang), [i18n.lang]);
  const me = useMe();
  const year = WRAPPED_YEAR;
  // the season (15 Dec 2026 – 15 Jan 2027, or a ?wr=1 preview before it); outside it nothing loads
  const open = useMemo(() => wrappedAccess(new Date(), preview), [preview]);
  const timeZone = useMemo(() => resolveTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone), []);
  const initial = useMemo(readUrl, []);
  const [phase, setPhase] = useState<Phase>(!open ? { kind: 'closed' } : initial.id ? { kind: 'loading', id: initial.id, step: 'request' } : { kind: 'entry' });
  const [musicOn, setMusicOn] = useState(() => pref(MUSIC_KEY, '1') === '1');
  const [volume, setVolume] = useState(() => Number(pref(VOLUME_KEY, '0.6')) || 0.6);
  const music = useRef<WrappedMusic | null>(null);
  const run = useRef(0);
  /** The running load's full-history wait: a new load (another player) stops it. */
  const skip = useRef<AbortController | null>(null);

  // the page: its title, no indexing, no scrolling behind it
  useEffect(() => {
    const title = document.title;
    document.title = fmt.t('page.title', { year });
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex';
    document.head.appendChild(robots);
    const html = document.documentElement;
    const overflow = html.style.overflow;
    html.style.overflow = 'hidden';
    return () => { document.title = title; robots.remove(); html.style.overflow = overflow; };
  }, [fmt, year]);

  useEffect(() => { if (open) trackOnce('wrapped', 'wrapped_opened', { from }); }, [open, from]);

  // music: created lazily, always disposed on the way out
  useEffect(() => () => { music.current?.dispose(); music.current = null; }, []);
  const getMusic = () => (music.current ??= createWrappedMusic());
  const startMusic = useCallback(() => {
    const m = getMusic();
    if (!m) return;
    m.setVolume(volume);
    void m.start();
  }, [volume]);
  const toggleMusic = useCallback(() => {
    const next = !musicOn;
    setMusicOn(next);
    savePref(MUSIC_KEY, next ? '1' : '0');
    if (next) startMusic(); else music.current?.stop();
  }, [musicOn, startMusic]);
  const changeVolume = (v: number) => {
    setVolume(v);
    savePref(VOLUME_KEY, String(v));
    music.current?.setVolume(v);
  };
  const exit = useCallback(() => { music.current?.stop(); onExit(); }, [onExit]);

  const load = useCallback(async (id: number, fresh = false) => {
    const token = ++run.current;
    skip.current?.abort();
    const ctl = new AbortController();
    skip.current = ctl;
    writeUrl(id);
    setPhase({ kind: 'loading', id, step: 'request' });
    const update = (next: Partial<Extract<Phase, { kind: 'loading' }>>) => {
      if (run.current === token) setPhase((p) => (p.kind === 'loading' ? { ...p, ...next } : p));
    };
    try {
      const [data, ds, items] = await Promise.all([
        loadWrappedYear({
          accountId: id, year, timeZone, fresh, signal: ctl.signal,
          onStep: (step) => update({ step, queue: null }),
          onHistory: (e) => update(e.kind === 'queue' ? { queue: e.position } : { queue: null, share: e.share }),
        }),
        loadDataset(),
        loadItemNames().catch((): ItemNames => new Map()),
      ]);
      if (run.current !== token) return;
      setPhase({ kind: 'ready', year: data, story: buildStory(data, ds.heroById), heroById: ds.heroById, items });
    } catch (e) {
      if (run.current !== token) return;
      const kind = e instanceof WrappedError ? e.kind : 'server';
      setPhase(kind === 'closed' ? { kind: 'closed' } : { kind: 'error', id, error: kind });
    }
  }, [year, timeZone]);

  useEffect(() => { if (open && initial.id) void load(initial.id); }, [open, initial, load]);

  // music that is on plays from the first touch or key anywhere: browsers allow sound only after one
  const wakeMusic = useCallback(() => {
    if (open && musicOn && !music.current?.running) startMusic();
  }, [open, musicOn, startMusic]);

  const toEntry = () => { run.current++; writeUrl(null); setPhase({ kind: 'entry' }); };
  const ownIds = [me.account.kind === 'signedIn' ? me.account.accountId : null, me.id].filter((x): x is number => x != null);

  let body: ReactNode;
  if (phase.kind === 'closed') {
    body = <Closed fmt={fmt} year={year} onExit={exit} />;
  } else if (phase.kind === 'entry') {
    body = <Entry fmt={fmt} year={year} me={me} musicOn={musicOn} onMusic={toggleMusic} onPick={(id) => void load(id)} onExit={exit} />;
  } else if (phase.kind === 'loading') {
    body = <Loading fmt={fmt} year={year} step={phase.step} share={phase.share ?? 0} queue={phase.queue ?? null} />;
  } else if (phase.kind === 'error') {
    body = <ErrorView fmt={fmt} kind={phase.error} onRetry={() => void load(phase.id)} onOther={toEntry} />;
  } else if (phase.year.all.player.hidden) {
    body = <Private fmt={fmt} own={!ownIds.length || ownIds.includes(phase.year.all.player.accountId)} onRetry={() => void load(phase.year.all.player.accountId, true)} onOther={toEntry} />;
  } else if (phase.story.slides.length === 0) {
    body = <Empty fmt={fmt} data={phase.year.all} year={year} onOther={toEntry} />;
  } else {
    body = (
      <StoryPlayer
        key={phase.year.all.key}
        fmt={fmt} story={phase.story} heroById={phase.heroById} items={phase.items}
        own={ownIds.includes(phase.year.all.player.accountId)} meId={ownIds[0] ?? null}
        musicOn={musicOn} volume={volume} onMusic={toggleMusic} onVolume={changeVolume} startMusic={startMusic}
        onExit={exit} onOther={toEntry}
      />
    );
  }

  return (
    <div className="wr-root" data-tone={phase.kind === 'ready' ? undefined : '0'} role="dialog" aria-modal="true" aria-label={fmt.t('page.title', { year })} onPointerDownCapture={wakeMusic} onKeyDownCapture={wakeMusic}>
      <Fx />
      {body}
    </div>
  );
}

/* ───────────── entry ───────────── */

function Entry({ fmt, year, me, musicOn, onMusic, onPick, onExit }: {
  fmt: Fmt; year: number; me: ReturnType<typeof useMe>;
  musicOn: boolean; onMusic: () => void; onPick: (id: number) => void; onExit: () => void;
}) {
  const [text, setText] = useState('');
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const signedIn = me.account.kind === 'signedIn' ? me.account.accountId : null;
  const ownId = signedIn ?? me.id;
  const ownProfile = me.profile && me.profile.id === ownId ? me.profile : null;

  const submit = async () => {
    setNote(null);
    setHits(null);
    const p = parsePlayerInput(text);
    if (p.kind === 'id') { onPick(p.id); return; }
    if (p.kind === 'vanity') { setNote(fmt.t('entry.vanity')); return; }
    if (p.kind !== 'search') return;
    setBusy(true);
    try {
      const list = await searchPlayers(p.q, 6);
      setHits(list);
      if (!list.length) setNote(fmt.t('entry.noHits'));
    } catch {
      setNote(fmt.t('err.server'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="wr-slide" style={{ animation: 'none' }}>
      <div className="wr-top" style={{ position: 'fixed' }}>
        <div className="wr-bar">
          <span className="wr-brand"><Mark size={18} /><span>Last<b>Pick</b></span></span>
          <button type="button" className="wr-icon" onClick={onExit} aria-label={fmt.t('ctl.close')} title={fmt.t('ctl.close')}>{I.close}</button>
        </div>
      </div>
      <div className="wr-panel">
        <div className="wr-center" style={{ display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center', textAlign: 'center' }}>
          <Mark className="wr-mark wr-pop" />
          <div className="wr-kicker wr-a" style={{ ['--d' as string]: 100 }}>{fmt.t('entry.kicker')}</div>
          <h1 className="wr-big wr-a" style={{ fontSize: 'clamp(48px,13vw,96px)', ['--d' as string]: 200 }}>{fmt.t('entry.title', { year })}</h1>
          <p className="wr-sub wr-a" style={{ ['--d' as string]: 350 }}>{fmt.t('entry.lead')}</p>
        </div>

        {ownId != null && (
          <button type="button" className="wr-me wr-a" style={{ ['--d' as string]: 450 }} onClick={() => onPick(ownId)}>
            {ownProfile?.avatar ? <img src={ownProfile.avatar} alt="" /> : <Mark size={44} />}
            <span style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 700 }}>{ownProfile?.name ?? fmt.t('entry.me')}</div>
              <div className="wr-note" style={{ color: 'var(--wr-muted)' }}>{fmt.t(signedIn != null ? 'entry.meSteam' : 'entry.meSaved')}</div>
            </span>
            <span className="wr-gold" style={{ fontWeight: 700 }}>{fmt.t('entry.go')} →</span>
          </button>
        )}

        <form className="wr-a" style={{ display: 'flex', flexDirection: 'column', gap: 8, ['--d' as string]: 550 }} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <label className="wr-label" htmlFor="wr-player">{ownId != null ? fmt.t('entry.or') : fmt.t('entry.label')}</label>
          <div className="wr-field">
            <input id="wr-player" className="wr-input" value={text} onChange={(e) => setText(e.target.value)} placeholder={fmt.t('entry.placeholder')} autoComplete="off" spellCheck={false} inputMode="search" />
            <button type="submit" className="wr-btn gold" disabled={!text.trim() || busy}>{busy ? fmt.t('entry.searching') : fmt.t('entry.go')}</button>
          </div>
          {note && <p className="wr-note" role="status" style={{ color: 'var(--wr-muted)' }}>{note}</p>}
          {hits && hits.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {hits.map((h) => (
                <button key={h.id} type="button" className="wr-hit" onClick={() => onPick(h.id)}>
                  {h.avatar ? <img src={h.avatar} alt="" /> : <span className="ph" />}
                  <span style={{ minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.name}</span>
                </button>
              ))}
            </div>
          )}
        </form>

        <div className="wr-a" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'center', ['--d' as string]: 650 }}>
          <button type="button" className="wr-btn sm" aria-pressed={musicOn} onClick={onMusic}>
            {musicOn ? I.soundOn : I.soundOff} {fmt.t('entry.music')}
          </button>
        </div>

        {me.account.kind === 'signedOut' && (
          <a className="wr-note wr-a" style={{ textAlign: 'center', ['--d' as string]: 700 }} href={accountApi.loginHref(`${wrappedPath(fmt.lang)}`)}>{fmt.t('entry.signIn')}</a>
        )}
        <p className="wr-note wr-a" style={{ textAlign: 'center', ['--d' as string]: 750 }}>{fmt.t('entry.note')}</p>
      </div>
    </div>
  );
}

/* ───────────── loading, errors, empty ───────────── */

/** Overall progress: the profile, then the year's matches (most of the wait), then counting. */
export function loadPercent(step: WrappedStep, share: number): number {
  if (step === 'request') return 4;
  if (step === 'history') return Math.round(6 + 86 * Math.max(0, Math.min(1, share)));
  return step === 'compute' ? 94 : 98;
}

function Loading({ fmt, year, step, share, queue }: { fmt: Fmt; year: number; step: WrappedStep; share: number; queue: number | null }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = window.setTimeout(() => setSlow(true), 8000); return () => window.clearTimeout(t); }, []);
  const order: WrappedStep[] = ['request', 'history', 'compute', 'people'];
  const at = order.indexOf(step);
  const steps: { k: WrappedStep; text: string }[] = [
    { k: 'request', text: fmt.t('load.request') },
    // no running count of matches: the story opens with a guess of that number
    { k: 'history', text: fmt.t('load.history', { year }) },
    { k: 'compute', text: fmt.t('load.compute') },
    { k: 'people', text: fmt.t('load.people') },
  ];
  const pct = loadPercent(step, share);
  return (
    <div className="wr-slide" style={{ animation: 'none' }}>
      <div className="wr-panel" role="status" aria-live="polite">
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, textAlign: 'center' }}>
          <Mark className="wr-mark" />
          <h1 className="wr-title">{fmt.t('load.title')}</h1>
        </div>
        <div className="wr-load">
          <div className="wr-load-pct tnum" aria-hidden="true">{pct}%</div>
          <div className="wr-load-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={fmt.t('load.title')}>
            <span style={{ width: `${pct}%` }} />
          </div>
        </div>
        {queue != null ? (
          <div className="wr-banner wr-queue">
            <strong>{fmt.t('load.queue.title')}</strong>
            <span>{fmt.t('load.queue.text', { n: queue })}</span>
          </div>
        ) : null}
        <ul className="wr-steps">
          {steps.map((s, i) => (
            <li key={s.k} data-s={i < at ? 'done' : i === at ? 'active' : 'wait'}><span className="wr-dot" />{s.text}</li>
          ))}
        </ul>
        {slow && queue == null && (step === 'request' || step === 'history') && <p className="wr-note" style={{ textAlign: 'center' }}>{fmt.t('load.slow')}</p>}
      </div>
    </div>
  );
}

/** Outside the season: no player input, no requests — only what is going on. */
function Closed({ fmt, year, onExit }: { fmt: Fmt; year: number; onExit: () => void }) {
  const soon = wrappedSeason(new Date()) === 'soon';
  const [y, m, d] = WRAPPED_SEASON.opens.split('-').map(Number);
  const opens = fmt.date(Date.UTC(y, m - 1, d, 12) / 1000, 'UTC');
  return (
    <div className="wr-slide" style={{ animation: 'none' }}>
      <div className="wr-panel wr-center" role="status" style={{ alignItems: 'center', textAlign: 'center' }}>
        <Mark className="wr-mark" />
        <h1 className="wr-title">{fmt.t(soon ? 'closed.soon.title' : 'closed.over.title', { year })}</h1>
        <p className="wr-sub">{fmt.t(soon ? 'closed.soon.lead' : 'closed.over.lead', { year, date: opens })}</p>
        <div className="wr-actions">
          <button type="button" className="wr-btn gold" onClick={onExit}>{fmt.t('legacy.exit')}</button>
        </div>
      </div>
    </div>
  );
}

function ErrorView({ fmt, kind, onRetry, onOther }: { fmt: Fmt; kind: WrappedErrorKind; onRetry: () => void; onOther: () => void }) {
  const known = ['rateLimit', 'network', 'server', 'badResponse', 'notFound', 'futurePeriod'] as const;
  const key = (known as readonly string[]).includes(kind) ? (`err.${kind}` as `err.${(typeof known)[number]}`) : 'err.server';
  return (
    <div className="wr-slide" style={{ animation: 'none' }}>
      <div className="wr-panel wr-center" role="alert" style={{ alignItems: 'center', textAlign: 'center' }}>
        <Mark className="wr-mark" />
        <p className="wr-sub" style={{ color: 'var(--wr-ink)' }}>{fmt.t(key)}</p>
        <div className="wr-actions">
          {kind !== 'notFound' && kind !== 'futurePeriod' && <button type="button" className="wr-btn gold" onClick={onRetry}>{fmt.t('err.retry')}</button>}
          <button type="button" className="wr-btn" onClick={onOther}>{fmt.t('err.other')}</button>
        </div>
      </div>
    </div>
  );
}

/** A profile that hides its matches gets no Wrapped: only how to open them. */
function Private({ fmt, own, onRetry, onOther }: { fmt: Fmt; own: boolean; onRetry: () => void; onOther: () => void }) {
  return (
    <div className="wr-slide" style={{ animation: 'none' }}>
      <div className="wr-panel wr-center wr-private" role="status" style={{ alignItems: 'center', textAlign: 'center' }}>
        <div className="wr-private-face" aria-hidden="true">🥲</div>
        <h1 className="wr-title">{fmt.t(own ? 'private.title' : 'private.titleOther')}</h1>
        <p className="wr-sub">{fmt.t(own ? 'private.lead' : 'private.leadOther')}</p>
        <ol className="wr-private-steps">
          <li>{fmt.t('private.step1')}</li>
          <li>{fmt.t('private.step2')}</li>
          <li>{fmt.t('private.step3')}</li>
        </ol>
        <p className="wr-private-wait">{fmt.t('private.wait')}</p>
        <div className="wr-actions">
          <button type="button" className="wr-btn gold" onClick={onRetry}>{fmt.t('private.retry')}</button>
          <button type="button" className="wr-btn" onClick={onOther}>{fmt.t('err.other')}</button>
        </div>
      </div>
    </div>
  );
}

function Empty({ fmt, data, year, onOther }: { fmt: Fmt; data: WrappedData; year: number; onOther: () => void }) {
  return (
    <div className="wr-slide" style={{ animation: 'none' }}>
      <div className="wr-panel" style={{ alignItems: 'center', textAlign: 'center' }}>
        <Mark className="wr-mark" />
        <h1 className="wr-title">{fmt.t('empty.title', { year })}</h1>
        <p className="wr-sub">{fmt.t('empty.lead', { year })}</p>
        {data.player.hidden && <p className="wr-banner">{fmt.t('empty.hidden')}</p>}
        <button type="button" className="wr-btn" onClick={onOther}>{fmt.t('err.other')}</button>
      </div>
    </div>
  );
}

/* ───────────── the story ───────────── */

/** The link people share: the player, plus the year's numbers (only numbers) for the link preview. */
export function wrappedShareLink(fmt: Fmt, story: Story): string {
  const data = story.sources.all;
  const s = data.stats;
  const base = `${window.location.origin}${wrappedPath(fmt.lang)}?player=${data.player.accountId}`;
  if (!story.mainHero || !s.year || !s.totals.matches) return base;
  const earned = story.badges.filter((b) => b.earned);
  const code = encodeShare({
    year: s.year, heroId: story.mainHero.id, matches: s.totals.matches,
    winrate: s.totals.winrate == null ? null : Math.round(s.totals.winrate * 10) / 10,
    hours: s.totals.duration.n ? Math.round(s.totals.duration.total / 3600) : null,
    badges: earned.length, gold: earned.filter((b) => b.tier === 3).length,
  });
  return `${base}&c=${code}`;
}

function StoryPlayer({ fmt, story, heroById, items, own, meId, musicOn, volume, onMusic, onVolume, startMusic, onExit, onOther }: {
  fmt: Fmt; story: Story; heroById: Map<number, Hero>; items: ItemNames; own: boolean; meId: number | null;
  musicOn: boolean; volume: number; onMusic: () => void; onVolume: (v: number) => void; startMusic: () => void;
  onExit: () => void; onOther: () => void;
}) {
  const slides = story.slides;
  const n = slides.length;
  // the whole year (both modes): notes, poster, analytics; each screen reads its own scope
  const data = story.sources.all;
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState<'fwd' | 'back'>('fwd');
  const [skipped, setSkipped] = useState(false);
  const [animating, setAnimating] = useState(true);
  const [sharing, setSharing] = useState<'busy' | 'saved' | 'failed' | null>(null);
  const [comparing, setComparing] = useState(false);
  const reduced = useMemo(reducedMotion, []);
  const started = useRef(false);
  const slide = slides[index];
  const instant = skipped || reduced;

  const go = useCallback((to: number) => {
    const next = Math.max(0, Math.min(n - 1, to));
    if (next === index) return;
    setDir(next > index ? 'fwd' : 'back');
    setIndex(next);
  }, [index, n]);
  const begin = useCallback(() => {
    if (!started.current) {
      started.current = true;
      askMotion();
      trackEvent('wrapped_started', { mode: data.stats.mode, own, music: musicOn, stale: data.stale });
      if (musicOn) startMusic();
    }
  }, [data.stats.mode, data.stale, own, musicOn, startMusic]);
  // a tap while the screen is still appearing shows all of it first; the next tap moves on
  const next = useCallback(() => {
    begin();
    if (index > 0 && animating && !instant) { setSkipped(true); setAnimating(false); return; }
    go(index + 1);
  }, [begin, go, index, animating, instant]);
  const prev = useCallback(() => go(index - 1), [go, index]);
  const restart = () => { setDir('back'); setIndex(0); };

  // per slide: analytics, a fresh animation, the "skip" button for a moment
  useEffect(() => {
    setSkipped(false);
    setAnimating(true);
    trackOnce(`${data.key}:${index}`, 'wrapped_slide_viewed', { slide: slide.kind, index });
    if (index === n - 1) trackOnce(data.key, 'wrapped_completed', { mode: data.stats.mode, slides: n });
    const t = window.setTimeout(() => setAnimating(false), 2200);
    return () => window.clearTimeout(t);
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps

  // the animated hero renders are a few MB: start the next two slides' clips early
  useEffect(() => {
    for (const s of slides.slice(index + 1, index + 3)) {
      if (s.kind === 'main' || s.kind === 'best') preloadHeroRender(heroById.get(s.hero.heroId));
    }
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps

  // the hero and the cards lean with the phone or the mouse
  useEffect(() => {
    const root = document.querySelector<HTMLElement>('.wr-root');
    return root ? startTilt(root) : undefined;
  }, []);

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (comparing) { if (e.key === 'Escape') setComparing(false); return; }
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !(e.target instanceof HTMLButtonElement))) { e.preventDefault(); next(); }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); prev(); }
      else if (e.key === 'Escape') onExit();
      else if (e.key === 'Home') restart();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, onExit, comparing]);

  // swipe and tap: right ⅔ forward, left ⅓ back; links, buttons and inputs keep their own clicks
  const touch = useRef<{ x: number; y: number; t: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => { touch.current = { x: e.clientX, y: e.clientY, t: Date.now() }; };
  const onPointerUp = (e: React.PointerEvent) => {
    const s = touch.current;
    touch.current = null;
    if (!s || (e.target as HTMLElement).closest('button, a, input, [data-nav="ignore"]')) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) { if (dx < 0) next(); else prev(); return; }
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && Date.now() - s.t < 500) {
      if (window.getSelection()?.toString()) return;
      if (e.clientX < window.innerWidth / 3) prev(); else next();
    }
  };

  // the player card of the last slide (and the poster drawn from it)
  const posterData = useCallback((): PosterData => {
    const s = data.stats;
    const main = story.mainHero;
    const arch = story.archetype;
    const c: SlideCtx = { data, heroById, fmt, instant: true, tag: null, item: (id) => items.get(id) ?? null, seed: data.player.accountId, sound: 0 };
    const stats = [{ label: fmt.t('poster.matches'), value: fmt.int(s.totals.matches) }];
    if (s.totals.winrate != null) stats.push({ label: fmt.t('poster.winrate'), value: `${fmt.pct(s.totals.winrate)}%` });
    if (s.totals.duration.n) stats.push({ label: fmt.t('poster.hours'), value: fmt.int(Math.round(s.totals.duration.total / 3600)) });
    const rarity = cardRarity(story.badges);
    const earned = story.badges.filter((b) => b.earned).length;
    return {
      year: s.year ?? new Date().getFullYear(),
      name: data.player.name,
      hero: main,
      heroLabel: fmt.t('poster.hero'),
      stats,
      archetype: fmt.t(`arch.${arch.id}` as 'arch.loyalist'),
      archetypeWhy: archetypeWhy(c, arch.id, arch.value),
      wrappedLabel: fmt.t('poster.wrapped', { year: s.year ?? '' }),
      foot: fmt.t('poster.foot'),
      site: `lastpick.pro${wrappedPath(fmt.lang)}`,
      rarity,
      rarityLabel: fmt.t(`card.rarity.${rarity}`),
      record: cardRecord(fmt, s.records, heroById),
      recordLabel: fmt.t('card.record'),
      badges: topBadges(story.badges, 5).map((b) => b.id),
      badgeCount: earned ? fmt.t('card.badges', { n: fmt.int(earned) }, { n: earned }) : null,
    };
  }, [data, story, heroById, fmt, items]);
  const card = useMemo(() => (slide.kind === 'legacy' ? posterData() : null), [slide.kind, posterData]);

  // "Share" on any screen: this screen as a 1080×1920 card (the year poster for screens about other people)
  const shareSlide = async () => {
    if (sharing === 'busy') return;
    setSharing('busy');
    const year = data.stats.year ?? WRAPPED_YEAR;
    const link = wrappedShareLink(fmt, story);
    const card = slideCard(slide, c);
    try {
      const blob = card
        ? await renderSlideCard(card, { year, name: data.player.name, cta: fmt.t('share.cta'), site: `lastpick.pro${wrappedPath(fmt.lang)}`, foot: fmt.t('poster.foot'), seed: data.player.accountId + index })
        : await renderWrappedPoster('story', posterData());
      const file = new File([blob], `lastpick-wrapped-${year}-${card ? slide.kind : 'poster'}.png`, { type: 'image/png' });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
        await nav.share({ files: [file], text: fmt.t('legacy.shareText', { year }), url: link });
        setSharing(null);
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = file.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        await navigator.clipboard?.writeText(link).catch(() => undefined);
        setSharing('saved');
        window.setTimeout(() => setSharing((v) => (v === 'saved' ? null : v)), 2600);
      }
      trackEvent('wrapped_shared', { kind: 'slide', format: 'story' });
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') { setSharing(null); return; }
      setSharing('failed');
      window.setTimeout(() => setSharing((v) => (v === 'failed' ? null : v)), 2600);
    }
  };

  const tone = String(index % 4);
  const scopeLabel = slide.scope === 'turbo' ? fmt.t('mode.turbo') : slide.scope === 'normal' ? fmt.t('mode.normal') : null;
  const c: SlideCtx = {
    data: story.sources[slide.scope], heroById, fmt, instant, tag: slide.kind === 'section' || !story.mixed ? null : scopeLabel,
    item: (id) => items.get(id) ?? null, seed: data.player.accountId, sound: musicOn ? volume : 0,
  };
  const musicButton = (
    <button type="button" className="wr-btn" aria-pressed={musicOn} onClick={onMusic} data-nav="ignore">
      {musicOn ? I.soundOn : I.soundOff} {fmt.t('entry.music')}
    </button>
  );
  const notes = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', maxWidth: 640, marginTop: 10 }}>
      {data.stale && <p className="wr-banner">{fmt.t('stale', { date: fmt.date(data.source.fetchedAt / 1000, data.stats.timeZone) })}</p>}
      {data.player.hidden && <p className="wr-banner">{fmt.t('note.hidden')}</p>}
      {data.source.history === 'skipped' || data.source.history === 'failed'
        ? <p className="wr-banner">{fmt.t('note.short')}</p>
        : data.stats.completeness.history === 'partial' && <p className="wr-banner">{fmt.t('note.partial')}</p>}
      <p className="wr-note" style={{ textAlign: 'center' }}>
        {fmt.t('note.source')}
        {data.stats.completeness.periodOngoing && data.stats.completeness.lastMatch ? ` ${fmt.t('note.ongoing', { date: fmt.date(data.stats.completeness.lastMatch, data.stats.timeZone) })}` : ''}
      </p>
    </div>
  );

  return (
    <>
      <div className="wr-top">
        <div className="wr-progress" role="group" aria-label={fmt.t('ctl.progress', { i: index + 1, n })}>
          {slides.map((s, i) => (
            <button key={`${s.kind}-${i}`} type="button" className={`wr-seg${i <= index ? ' on' : ''}`} onClick={() => { begin(); go(i); }} aria-label={fmt.t('ctl.progress', { i: i + 1, n })} aria-current={i === index ? 'step' : undefined} />
          ))}
        </div>
        <div className="wr-bar">
          <span className="wr-brand"><Mark size={18} /><span className="txt">Wrapped <b>{data.stats.year}</b></span></span>
          <div className="wr-tools">
            <input className="wr-volume" type="range" min={0} max={1} step={0.05} value={volume} onChange={(e) => onVolume(Number(e.target.value))} aria-label={fmt.t('ctl.volume')} disabled={!musicOn} />
            <button type="button" className="wr-icon" aria-pressed={musicOn} onClick={onMusic} aria-label={fmt.t(musicOn ? 'ctl.musicOff' : 'ctl.musicOn')} title={fmt.t(musicOn ? 'ctl.musicOff' : 'ctl.musicOn')}>{musicOn ? I.soundOn : I.soundOff}</button>
            <button type="button" className="wr-icon" onClick={restart} aria-label={fmt.t('ctl.restart')} title={fmt.t('ctl.restart')}>{I.restart}</button>
            <button type="button" className="wr-icon" onClick={onExit} aria-label={fmt.t('ctl.close')} title={fmt.t('ctl.close')}>{I.close}</button>
          </div>
        </div>
      </div>

      <div className="wr-stage" onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
        <section
          key={index}
          className={`wr-slide${skipped ? ' wr-skip' : ''}`}
          data-dir={dir}
          aria-roledescription="slide"
          aria-label={fmt.t('ctl.progress', { i: index + 1, n })}
        >
          <SlideView
            slide={slide} c={c} onGo={next} musicToggle={musicButton} card={card}
            legacyActions={<ShareActions fmt={fmt} data={data} link={wrappedShareLink(fmt, story)} onCompare={() => setComparing(true)} posterData={posterData} onAgain={restart} onExit={onExit} onOther={onOther} />}
          />
          {(index === 0 || slide.kind === 'legacy') && notes}
        </section>
      </div>

      {index === 0 && <div className="wr-hint">{fmt.t('ctl.hint')}</div>}
      {index > 0 && index < n - 1 && <div className="wr-nav">
        <button type="button" className="wr-icon" onClick={prev} aria-label={fmt.t('ctl.prev')} title={fmt.t('ctl.prev')}>{I.prev}</button>
        <button type="button" className="wr-btn gold wr-next" onClick={next}>{fmt.t('ctl.next')} {I.next}</button>
        <button type="button" className="wr-icon wr-share" onClick={() => void shareSlide()} disabled={sharing === 'busy'} aria-label={fmt.t('share.slide')} title={fmt.t('share.slide')}>{sharing === 'busy' ? I.spinner : I.share}</button>
      </div>}
      {sharing === 'saved' || sharing === 'failed' ? <div className="wr-toast" role="status">{fmt.t(sharing === 'saved' ? 'share.saved' : 'legacy.failed')}</div> : null}
      {animating && !instant && <button type="button" className="wr-btn sm wr-skipbtn" onClick={() => setSkipped(true)}>{fmt.t('ctl.skip')}</button>}
      <ToneSync tone={tone} />
      {comparing && <Compare fmt={fmt} story={story} heroById={heroById} meId={meId} sound={musicOn ? volume : 0} link={wrappedShareLink(fmt, story)} onClose={() => setComparing(false)} />}
    </>
  );
}

/** Moves the background light a little with each slide (a data attribute on the root). */
function ToneSync({ tone }: { tone: string }) {
  useEffect(() => {
    const root = document.querySelector('.wr-root');
    root?.setAttribute('data-tone', tone);
  }, [tone]);
  return null;
}

/* ───────────── sharing ───────────── */

function ShareActions({ fmt, data, link, onCompare, posterData, onAgain, onExit, onOther }: {
  fmt: Fmt; data: WrappedData; link: string; onCompare: () => void; posterData: () => Parameters<typeof renderWrappedPoster>[1];
  onAgain: () => void; onExit: () => void; onOther: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [choose, setChoose] = useState(false);
  const year = data.stats.year ?? '';
  const fileName = (format: 'story' | 'post') => `lastpick-wrapped-${year}-${format}.png`;
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const flash = (msg: string) => { setDone(msg); window.setTimeout(() => setDone((d) => (d === msg ? null : d)), 2500); };

  const download = async (format: 'story' | 'post') => {
    setChoose(false);
    setBusy(format);
    try {
      const blob = await renderWrappedPoster(format, posterData());
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = fileName(format);
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      trackEvent('wrapped_shared', { kind: 'image', format });
      flash(fmt.t('legacy.saved'));
    } catch {
      flash(fmt.t('legacy.failed'));
    } finally {
      setBusy(null);
    }
  };

  const share = async () => {
    setBusy('share');
    const pd = posterData();
    const text = fmt.t('card.share', { year, arch: pd.archetype, rarity: pd.rarityLabel.toLowerCase() });
    try {
      const blob = await renderWrappedPoster('story', pd);
      const file = new File([blob], fileName('story'), { type: 'image/png' });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.canShare?.({ files: [file] })) await nav.share({ files: [file], text, url: link });
      else await nav.share({ text, url: link });
      trackEvent('wrapped_shared', { kind: 'native', format: 'story' });
    } catch (e) {
      if ((e as DOMException)?.name !== 'AbortError') await copy();
    } finally {
      setBusy(null);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      trackEvent('wrapped_shared', { kind: 'link', format: 'none' });
      flash(fmt.t('legacy.copied'));
    } catch {
      window.prompt(fmt.t('legacy.copy'), link);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center', width: '100%' }} data-nav="ignore">
      <button type="button" className="wr-btn wr-cmp-open" onClick={onCompare}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14.5 17.5 3 6V3h3l11.5 11.5" /><path d="m13 19 6-6" /><path d="m16 16 4 4" /><path d="m19 21 2-2" /><path d="M9.5 6.5 21 18v3h-3L6.5 9.5" /><path d="m11 5-6 6" /><path d="m8 8-4-4" /><path d="m5 3-2 2" /></svg>
        {fmt.t('cmp.open')}
      </button>
      <div className="wr-actions">
        <button type="button" className="wr-btn gold" aria-expanded={choose} onClick={() => setChoose((v) => !v)} disabled={busy != null && busy !== 'share'}>
          {busy === 'story' || busy === 'post' ? fmt.t('legacy.working') : fmt.t('legacy.download')}
        </button>
        {canShare && <button type="button" className="wr-btn" onClick={() => void share()} disabled={busy != null}>{busy === 'share' ? fmt.t('legacy.working') : fmt.t('legacy.share')}</button>}
        <button type="button" className="wr-btn" onClick={() => void copy()}>{fmt.t('legacy.copy')}</button>
      </div>
      {choose && (
        <div className="wr-choose" role="group" aria-label={fmt.t('legacy.choose')}>
          <button type="button" className="wr-opt" onClick={() => void download('story')}>
            <span className="shape story" aria-hidden="true" />
            <span><b>{fmt.t('legacy.story')}</b><span className="wr-note">1080 × 1920</span></span>
          </button>
          <button type="button" className="wr-opt" onClick={() => void download('post')}>
            <span className="shape post" aria-hidden="true" />
            <span><b>{fmt.t('legacy.post')}</b><span className="wr-note">1200 × 630</span></span>
          </button>
        </div>
      )}
      <div className="wr-links">
        <button type="button" className="wr-link" onClick={onAgain}>{fmt.t('legacy.again')}</button>
        <button type="button" className="wr-link" onClick={onOther}>{fmt.t('err.other')}</button>
        <button type="button" className="wr-link" onClick={onExit}>{fmt.t('legacy.exit')}</button>
      </div>
      <p className="wr-note" role="status" aria-live="polite" style={{ minHeight: 18, color: 'var(--wr-gold)' }}>{done ?? ''}</p>
    </div>
  );
}

