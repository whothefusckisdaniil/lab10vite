import { PromoScene, PromoWinter } from './season/PromoWinter';
import { heroPageUrl } from './data/heroPage';
import { NAV_GLIDE_MS, NavPill } from './components/NavPill';
import { DraftSkeleton, Handoff } from './components/DraftSkeleton';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { HeroPortrait } from './components/HeroPortrait';
import { rankProp, resetOnce, trackOnce } from './analytics';
import { useDraftData } from './data/useDraftData';
import { freshness } from './data/dataset';
import { freshnessText, langPath, useI18n, type Lang } from './i18n';
import type { StringKey } from './i18n/strings';
import { APP_CONFIG, type PositionFilter } from './config';
import type { CandidateScore, Hero } from './types';
import { BanRow, LanguageSwitch, PositionTabs, RankChip, TargetSwitch, TeamSlots, type Target } from './components/Selectors';
import { ShareMenu } from './components/ShareMenu';
import { cardPicks, type CardData } from './share/shareCard';
import { BanSuggestions } from './components/BanSuggestions';
import { ResultsGrid, ResultsSkeleton } from './components/ResultsGrid';
import { ScoreLegend } from './components/CandidateCard';
import { HeroDetailsDrawer } from './components/HeroDetailsDrawer';
import { HeroPool } from './components/HeroPool';
import { TopSupports } from './components/TopSupports';
import { Garland, Snow, SnowFooterToggle, SnowToggle, useNewYear, useSnowSetting } from './season/NewYear';
import { WinChance } from './components/WinChance';
import { BuildPanel } from './components/BuildPanel';
import { PickerSheet } from './components/PickerSheet';
import { DiamondLoader, EmptyDiamonds, Logo, LogoMark } from './components/Brand';
import { ScoringPlayground } from './components/ScoringPlayground';
import { DraftValidation } from './components/DraftValidation';
import { MatchErrorBoundary } from './components/match/MatchErrorBoundary';
import { Avatar, PoolChip, PoolResults } from './components/player/PoolResults';
import { SteamDataControls } from './components/player/SteamAccount';
import { HomeBack } from './components/player/HomeBack';
import { draftPhase } from './scoring/phase';
import { setPoolOn, useMe } from './player/usePlayer';
import { isWrappedPath, isWrappedUrl, WRAPPED_YEAR, wrappedPath, wrappedPreview, wrappedPromoOn } from './wrapped/entry';

const SHOW_PLAYGROUND = import.meta.env.DEV;
// Match analysis: its own chunk, the draft page does not download it.
const MatchPage = lazy(() => import('./components/match/MatchPage'));
// Player profile: its own chunk too.
const ProfilePage = lazy(() => import('./components/player/ProfilePage'));
// LastPick Wrapped (seasonal, full screen): its own chunk with its own CSS.
const WrappedPage = lazy(() => import('./wrapped/WrappedPage'));

type Page = 'main' | 'about' | 'privacy' | 'match' | 'profile' | 'wrapped';

/** The page the address points at: /wrapped, `?match…` or `?profile` / `?player=ID`. */
function pageFromUrl(): Page | null {
  try {
    if (isWrappedUrl(window.location.pathname, window.location.search)) return 'wrapped';
    const p = new URLSearchParams(window.location.search);
    if (p.has('match')) return 'match';
    if (p.has('profile') || p.has('player')) return 'profile';
    // the policy links here: "your data" with the delete button
    if (p.has('privacy')) return 'privacy';
  } catch { /* sandboxed */ }
  return null;
}

/** Enter / leave the match, profile or Wrapped page: a flag (or /wrapped) in the address, a history entry for Back. */
function setPageUrl(page: Page, lang: Lang) {
  try {
    const { pathname, search, hash } = window.location;
    const inWrapped = isWrappedUrl(pathname, search);
    if (page === 'wrapped') {
      if (inWrapped) return;
      const onRoot = pathname === '/' || pathname === '/ru' || pathname === '/ru/';
      window.history.pushState(null, '', onRoot ? wrappedPath(lang) : `${pathname}?wrapped`);
      return;
    }
    const p = new URLSearchParams(search);
    let base = pathname;
    if (inWrapped) {
      // Wrapped's own parameters go with it
      for (const k of ['wrapped', 'player', 'mode']) p.delete(k);
      if (isWrappedPath(pathname)) base = langPath(lang);
    }
    const want = page === 'match' ? 'match' : page === 'profile' ? 'profile' : null;
    const now = p.has('match') ? 'match' : p.has('profile') || p.has('player') ? 'profile' : null;
    if (want === now && !inWrapped) return;
    for (const k of ['match', 'me', 'profile', 'player']) p.delete(k);
    if (want) p.set(want, '');
    const qs = p.toString().replace(/%2C/gi, ',').replace(/(match|profile)=(&|$)/, '$1$2');
    window.history.pushState(null, '', `${base}${qs ? `?${qs}` : ''}${hash}`);
  } catch { /* sandboxed */ }
}

/** How Wrapped was opened, for its "opened" event (never the player). */
function wrappedFrom(): 'link' | 'direct' {
  try { return new URLSearchParams(window.location.search).has('player') ? 'link' : 'direct'; } catch { return 'direct'; }
}

const TRY_EXAMPLES = ['Puck', 'Tidehunter', 'Juggernaut'];
/** Where the draft is: how much the ranking still guards against enemy picks to come. */
function PhaseNote({ enemies }: { enemies: number }) {
  const { t } = useI18n();
  const phase = draftPhase(enemies);
  return (
    <p className="mb-3 flex items-start gap-2 text-[12px] leading-4 text-muted">
      <span className={`chip-phase ${phase === 'counter' ? 'is-counter' : ''}`}>{t(`phase.${phase}` as StringKey)}</span>
      <span className="pt-[3px]">{t(`phase.${phase}.text` as StringKey, { n: 5 - enemies })}</span>
    </p>
  );
}

/** The draft's keys, under the target switch (PC only: the hero grid is there). */
function KeyHints() {
  const { t } = useI18n();
  const K = ({ children }: { children: ReactNode }) => <kbd className="kbd">{children}</kbd>;
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] leading-4 text-muted">
      <span><K>{t('keys.letters')}</K> {t('keys.search')}</span>
      <span><K>1</K>–<K>4</K> {t('keys.target')}</span>
      <span><K>⌫</K> {t('keys.undo')}</span>
    </p>
  );
}

/** Ready drafts for the empty screen: what LastPick does that one-hero counter tables do not. */
const EXAMPLE_ENEMIES = ['Phantom Assassin', 'Invoker', 'Axe', 'Pudge', 'Crystal Maiden'];
/** The New Year look's example: a winter enemy five. */
const WINTER_ENEMIES = ['Crystal Maiden', 'Ancient Apparition', 'Tusk', 'Lich', 'Winter Wyvern'];
const EXAMPLE_TEAM = ['Juggernaut', 'Mars', 'Lion', 'Witch Doctor'];
const EXAMPLE_ME = 'Shadow Fiend';
const DESKTOP = '(min-width: 1280px)';

function useMedia(query: string): boolean {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(query).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return !!match;
}

const SearchIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <line x1="16.5" y1="16.5" x2="21" y2="21" />
  </svg>
);

export default function App() {
  const me = useMe();
  const d = useDraftData({ poolProfile: me.poolOn ? me.profile : null, favorites: me.favorites });
  const i18n = useI18n();
  const { t } = i18n;
  const [view, setView] = useState<'draft' | 'lab' | 'validate'>('draft');
  const [page, setPage] = useState<Page>(() => pageFromUrl() ?? 'main');
  // the header capsule's gliding pill; a link lights up (the pill runs to it) a moment before its page opens
  const navRef = useRef<HTMLElement | null>(null);
  const [navTarget, setNavTarget] = useState<HTMLElement | null>(null);
  const glideTo = useCallback((e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    e.preventDefault();
    const a = e.currentTarget;
    a.classList.add('is-target');
    setNavTarget(a);
    window.setTimeout(() => { window.location.href = a.href; }, NAV_GLIDE_MS);
  }, []);
  // back from that page (the browser's page cache): the pill goes home
  useEffect(() => {
    const back = (e: PageTransitionEvent) => { if (e.persisted) { document.querySelectorAll('.nav-item.is-target').forEach((x) => x.classList.remove('is-target')); setNavTarget(null); } };
    window.addEventListener('pageshow', back);
    return () => window.removeEventListener('pageshow', back);
  }, []);
  const [openedFrom, setOpenedFrom] = useState<'home' | 'link' | 'direct'>(wrappedFrom);
  const wrappedYear = WRAPPED_YEAR;
  // ?wr=1 before the season: kept for the whole visit (the address loses it on the way to /wrapped)
  const wrappedPreviewOn = useMemo(() => wrappedPreview(window.location.search), []);
  const wrappedPromo = useMemo(() => wrappedPromoOn(window.location.search, new Date()), []);
  const [details, setDetails] = useState<{ c: CandidateScore; lane: Exclude<PositionFilter, 'all'> } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  /** The letter that opened the picker from the keyboard. */
  const [pickerQuery, setPickerQuery] = useState('');
  const [scrolled, setScrolled] = useState(false);
  // 15 December – 15 January (or ?ny=1 to try it): snow, lights, a greeting
  const ny = useNewYear();
  const [snow, setSnow] = useSnowSetting();
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  const isDesktop = useMedia(DESKTOP);

  // Close the analysis whenever the draft changes or the user navigates —
  // otherwise it keeps showing a stale CandidateScore for the previous lineup.
  useEffect(() => setDetails(null), [d.enemies, d.allies, d.bans]);
  useEffect(() => setDetails(null), [page]);
  // the tab title: the match, profile and Wrapped pages set their own; back on the draft it is the draft's again
  useEffect(() => {
    if (page !== 'match' && page !== 'profile' && page !== 'wrapped' && d.title) document.title = d.title;
  }, [page, d.title]);
  useEffect(() => {
    const onPop = () => setPage((p) => pageFromUrl() ?? (p === 'match' || p === 'profile' || p === 'wrapped' ? 'main' : p));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const heroByName = useMemo(() => {
    const m = new Map<string, number>();
    for (const h of d.heroes) m.set(h.name.toLowerCase(), h.id);
    return m;
  }, [d.heroes]);

  function go(next: Page) {
    setPageUrl(next, i18n.lang);
    setPage(next);
    window.scrollTo({ top: 0 });
  }

  /** A match's analysis as you (the home page's last match). */
  function openMatch(matchId: number) {
    try {
      const p = new URLSearchParams();
      p.set('match', String(matchId));
      if (me.id) p.set('me', String(me.id));
      window.history.pushState(null, '', `${langPath(i18n.lang)}?${p.toString()}`);
    } catch { /* sandboxed */ }
    setPage('match');
    window.scrollTo({ top: 0 });
  }
  /** A saved, open profile: the empty draft page greets them back. */
  const returning = !!me.profile && !me.profile.hidden && me.id === me.profile.id;

  /** Empty slot / search: the desktop grid is always visible, elsewhere the sheet opens. */
  const openPicker = useCallback((target?: Target) => {
    if (target) d.setTarget(target);
    if (window.matchMedia?.(DESKTOP).matches) document.getElementById('pool-search')?.focus();
    else { setPickerQuery(''); setPickerOpen(true); }
  }, [d]);
  const closePicker = useCallback(() => setPickerOpen(false), []);

  const pick = useCallback((h: Hero) => {
    d.addHero(h.id, d.target);
    try { navigator.vibrate?.(10); } catch { /* unsupported */ }
  }, [d]);

  const counts = { enemy: d.enemies.length, ally: d.allies.length, ban: d.bans.length, me: d.me ? 1 : 0 };
  const ready = d.loadState.kind === 'ready';
  const hasDraft = d.enemies.length > 0 || d.allies.length > 0;
  const exampleNames = ny ? WINTER_ENEMIES : EXAMPLE_ENEMIES;
  const resultsKey = [d.enemies.join(), d.allies.join(), d.bans.join(), d.position, d.rank].join('|');
  const name = (id: number) => { const h = d.heroById.get(id); return h ? i18n.heroName(h) : `#${id}`; };
  const showMain = page === 'main' && !(SHOW_PLAYGROUND && view !== 'draft');
  /** Heroes the enemy can still pick. */
  const openHeroes = useMemo(() => d.heroes.map((h) => h.id).filter((id) => !d.taken.has(id)), [d.heroes, d.taken]);

  // Keyboard during a pick (PC): typing anywhere searches, 1–4 = enemy / ally / ban / you, Backspace takes the last hero back
  const keys = useRef({ on: false, isDesktop: false, d, counts });
  keys.current = { on: showMain && ready && !details, isDesktop, d, counts };
  useEffect(() => {
    const TARGETS: Target[] = ['enemy', 'ally', 'ban', 'me'];
    const onKey = (e: KeyboardEvent) => {
      const k = keys.current;
      if (!k.on || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const el = e.target as HTMLElement | null;
      const search = !!el?.closest?.('[data-hero-search]');
      const editable = !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
      if (editable && !search) return;
      // another dialog over the page (share menu, details…): its keys are its own
      if (!search && document.querySelector('[aria-modal="true"]')) return;
      const n = '1234'.indexOf(e.key);
      if (n >= 0) {
        const to = TARGETS[n];
        if (to !== 'me' && k.counts[to] >= k.d.limits[to] && k.d.target !== to) return;
        e.preventDefault();
        k.d.setTarget(to);
        return;
      }
      if (e.key === 'Backspace') {
        if (search && (el as HTMLInputElement).value !== '') return;
        const back = k.d.undo();
        if (back) { e.preventDefault(); k.d.setTarget(back.to); }
        return;
      }
      if (search) return;
      if (e.key === '/' || (e.key.length === 1 && /\p{L}/u.test(e.key))) {
        const input = k.isDesktop ? document.getElementById('pool-search') as HTMLInputElement | null : null;
        if (input) {
          // focused now, the letter lands in it (the default action goes to the focused field)
          if (e.key === '/') e.preventDefault();
          input.focus();
        } else {
          e.preventDefault();
          setPickerQuery(e.key === '/' ? '' : e.key);
          setPickerOpen(true);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Product analytics. A draft counts once its recommendations have been on
  // screen for a moment (picking five heroes in a row is one draft, not five).
  const poolShown = showMain && me.poolOn && !!me.profile && !!d.poolResults && !!d.pool;
  const draftShown = showMain && !!d.results;
  useEffect(() => {
    if (!draftShown) return;
    const timer = window.setTimeout(() => trackOnce(`${resultsKey}|${poolShown}`, 'draft_results_viewed', {
      position: d.position, rank: rankProp(d.rank),
      enemyCount: d.enemies.length, allyCount: d.allies.length, banCount: d.bans.length, pool: poolShown,
    }), 1500);
    return () => window.clearTimeout(timer);
  }, [draftShown, resultsKey, poolShown]); // eslint-disable-line react-hooks/exhaustive-deps
  // "My pool" applied: once per switch-on, when its recommendations are shown
  useEffect(() => {
    if (!me.poolOn) { resetOnce('my_pool_applied', 'on'); return; }
    if (!poolShown || !d.pool) return;
    const n = d.pool.heroes.size;
    trackOnce('on', 'my_pool_applied', {
      position: d.position, rank: rankProp(d.rank),
      poolSize: n < 10 ? '<10' : n < 20 ? '10-19' : n < 40 ? '20-39' : '40+', lowData: d.pool.lowData,
    });
  }, [me.poolOn, poolShown]); // eslint-disable-line react-hooks/exhaustive-deps
  const rankName = d.rank === 'ALL' || d.rankError ? t('rank.all') : t(`rank.${d.rank}` as StringKey);
  const roleName = d.position === 'all' ? t('results.perRole') : t(`pos.${d.position}.long` as StringKey);

  /** Data for the share image, read when the user asks for it. */
  const shareCard = (): CardData => ({
    enemies: d.enemies.flatMap((id) => { const h = d.heroById.get(id); return h ? [{ hero: h, name: i18n.heroName(h) }] : []; }),
    picks: cardPicks(d.results, d.position === 'all', (lane) => t(`lane.${lane}` as StringKey), i18n.heroName),
    context: `${roleName} · ${rankName}`,
    labels: { enemies: t('draft.title'), counters: t('results.title'), slogan: t('app.slogan'), notAffiliated: t('app.notAffiliated') },
    site: window.location.host,
  });

  // Wrapped is a full-screen story of its own: nothing of the draft page behind it
  if (page === 'wrapped') {
    return (
      <MatchErrorBoundary text={t('match.crash')} reset={t('match.crashReset')}>
        <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-bg"><DiamondLoader label={t('wrapped.loading')} /></div>}>
          <WrappedPage from={openedFrom} preview={wrappedPreviewOn} onExit={() => go('main')} />
        </Suspense>
      </MatchErrorBoundary>
    );
  }

  return (
    <div className="relative min-h-screen bg-bg text-ink">
      <div className="bg-fx" aria-hidden="true">
        <div className="bg-glow a" />
        <div className="bg-glow b" />
        <div className="bg-grid" />
        <i className="bg-spark" /><i className="bg-spark" /><i className="bg-spark" /><i className="bg-spark" /><i className="bg-spark" />
      </div>
      {ny && snow && <Snow />}
      <div className="status-cover" aria-hidden="true" />
      <div className="app-shell relative z-[1] mx-auto w-full max-w-[1360px] pb-28 md:pb-10">
        <header className="site-header flex h-14 items-center justify-between gap-3 md:mb-4 md:h-16" data-scrolled={scrolled}>
          <button type="button" onClick={() => go('main')} className="flex min-h-[44px] items-center" aria-label="LASTPICK">
            <Logo markOnlyNarrow hat={ny} />
          </button>
          {page !== 'main' && <h1 className="sr-only">LASTPICK — {t('app.tagline')}</h1>}
          <div className="flex items-center gap-2">
            {SHOW_PLAYGROUND && (
              <select
                value={view}
                onChange={(e) => { setPage('main'); setView(e.target.value as typeof view); }}
                className="hidden h-9 rounded-lg border border-line bg-surface px-2 text-xs text-muted lg:block"
                aria-label="Dev view"
              >
                <option value="draft">Draft</option>
                <option value="validate">Draft validation</option>
                <option value="lab">Scoring lab</option>
              </select>
            )}
            {/* the sections in one capsule; the current one lit (the same markup on the public pages: scripts/seo/render.mjs) */}
            <nav ref={navRef} className="nav-seg has-pill" aria-label="LASTPICK">
              <NavPill nav={navRef} target={navTarget} />
              {/* the draft: the main page, lit by default */}
              <button type="button" onClick={() => go('main')} aria-pressed={page === 'main'} className="nav-item" title={t('nav.draft')}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5" /><line x1="13" x2="19" y1="19" y2="13" /><line x1="16" x2="20" y1="16" y2="20" /><line x1="19" x2="21" y1="21" y2="19" /><polyline points="14.5 6.5 18 3 21 3 21 6 17.5 9.5" /><line x1="5" x2="9" y1="14" y2="18" /><line x1="7" x2="4" y1="17" y2="20" /><line x1="3" x2="5" y1="19" y2="21" />
                </svg>
                <span className="hidden lg:inline">{t('nav.draft')}</span>
                <span className="sr-only lg:hidden">{t('nav.draft')}</span>
              </button>
              {/* the meta of the patch: static pages of their own (scripts/seo/heroes.mjs) */}
              <a href={i18n.lang === 'ru' ? '/ru/heroes' : '/heroes'} onClick={glideTo} className="nav-item" title={t('nav.heroes')}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 20h16" /><path d="M6 16V9" /><path d="M12 16V4" /><path d="M18 16v-5" />
                </svg>
                {/* the patch in the label: "Meta 7.42" is what people look for after a patch */}
                <span className="hidden lg:inline">{d.meta?.latestPatch ? t('nav.meta', { patch: d.meta.latestPatch }) : t('nav.heroes')}</span>
                <span className="sr-only lg:hidden">{t('nav.heroes')}</span>
              </a>
              <button type="button" onClick={() => go(page === 'profile' ? 'main' : 'profile')} aria-pressed={page === 'profile'} className="nav-item" title={t('nav.profile')}>
                {me.profile ? <Avatar src={me.profile.avatar} name={me.profile.name} size={20} /> : (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
                  </svg>
                )}
                <span className="hidden lg:inline">{t('nav.profile')}</span>
                <span className="sr-only lg:hidden">{t('nav.profile')}</span>
              </button>
              <button type="button" onClick={() => go(page === 'match' ? 'main' : 'match')} aria-pressed={page === 'match'} className="nav-item" title={t('nav.match')}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 3v18h18" /><path d="M7 15l4-4 3 3 6-7" />
                </svg>
                <span className="hidden lg:inline">{t('nav.match')}</span>
                <span className="sr-only lg:hidden">{t('nav.match')}</span>
              </button>
              {/* the Midway of Madness guide (static pages, scripts/seo/balagan.mjs): the carnival's colours, so it is seen */}
              <a href={i18n.lang === 'ru' ? '/ru/balagan' : '/balagan'} onClick={glideTo} className="nav-item nav-carn" title={t('nav.balaganLong')}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M2 20 12 5l10 15Z" /><path d="M10 20l2-5 2 5" /><path d="M12 5V2l4 1.5L12 5" />
                </svg>
                <span className="hidden lg:inline">{t('nav.balagan')}</span>
                <span className="sr-only lg:hidden">{t('nav.balaganLong')}</span>
              </a>
            </nav>
            {ready && page === 'main' && me.profile && !me.profile.hidden && (
              <span className="hidden sm:inline-flex"><PoolChip profile={me.profile} on={me.poolOn} onToggle={() => setPoolOn(!me.poolWanted)} /></span>
            )}
            {ready && page !== 'match' && <RankChip value={d.rank} options={d.rankOptions} onChange={d.setRank} />}
            {ny && <SnowToggle on={snow} onChange={setSnow} />}
            <LanguageSwitch />
          </div>
          {ny && <Garland />}
        </header>

        <div key={page} className="page-in">

        {page === 'about' && (
          <section className="panel mx-auto mt-4 max-w-3xl p-6 text-[15px] leading-relaxed text-muted sm:p-8">
            <h2 className="mb-3 font-display text-[20px] font-bold leading-6 text-ink">{t('about.title')}</h2>
            <p className="text-ink">{t('app.slogan')}.</p>
            <p className="mt-3">{t('about.p1')}</p>
            <p className="mt-2">{t('about.p2')}</p>
            <p className="mt-2">{t('about.p3')}</p>
            <p className="mt-2">{t('about.p4')}</p>
            <p className="mt-2">{t('about.p5')}</p>
            <p className="mt-2">{t('about.disclaimer')}</p>
            <p className="mt-2">{t('about.trademark')}</p>
          </section>
        )}
        {page === 'privacy' && (
          <section className="panel mx-auto mt-4 max-w-3xl p-6 text-[15px] leading-relaxed text-muted sm:p-8">
            <h2 className="mb-3 font-display text-[20px] font-bold leading-6 text-ink">{t('privacy.title')}</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>{t('privacy.s.account')}</li>
              <li>{t('privacy.s.browser')}</li>
              <li>{t('privacy.s.steam')}</li>
              <li>{t('privacy.s.analytics')}</li>
            </ul>
            <SteamDataControls />
            <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1">
              <a href={`${langPath(i18n.lang)}privacy`.replace('//', '/')} className="font-semibold text-accent hover:underline">{t('legal.privacy')} →</a>
              <a href={`${langPath(i18n.lang)}terms`.replace('//', '/')} className="text-accent hover:underline">{t('legal.terms')}</a>
              <a href={`${langPath(i18n.lang)}contact`.replace('//', '/')} className="text-accent hover:underline">{t('legal.contact')}</a>
            </p>
          </section>
        )}

        {page === 'match' && (
          <MatchErrorBoundary text={t('match.crash')} reset={t('match.crashReset')}>
            <Suspense fallback={<div className="mt-10 flex justify-center"><DiamondLoader label={t('match.loading')} /></div>}>
              <MatchPage />
            </Suspense>
          </MatchErrorBoundary>
        )}

        {page === 'profile' && (
          <MatchErrorBoundary text={t('match.crash')} reset={t('match.crashReset')}>
            <Suspense fallback={<div className="mt-10 flex justify-center"><DiamondLoader label={t('profile.loading')} /></div>}>
              <ProfilePage onRank={d.setRank} rankOptions={d.rankOptions} onUsePool={() => go('main')} />
            </Suspense>
          </MatchErrorBoundary>
        )}

        {page === 'main' && SHOW_PLAYGROUND && view === 'lab' && <ScoringPlayground />}
        {page === 'main' && SHOW_PLAYGROUND && view === 'validate' && <DraftValidation />}

        {/* the heading first: it is there before the data, in the same place as in index.html */}
        {showMain && (
          <header className="mb-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-2 md:mb-4">
            <div className="min-w-0 max-w-3xl">
              <h1 className="font-display text-[16px] font-bold leading-5 text-ink sm:text-[19px] sm:leading-6">{t('seo.h1')}</h1>
              <p className="mt-0.5 text-[13px] leading-[18px] text-muted">{t('seo.lead')}</p>
            </div>
          </header>
        )}
        {/* LastPick Wrapped 2026: 15 Dec 2026 – 15 Jan 2027 (or a ?wr=1 preview before it) */}
        {showMain && wrappedPromo && (
          <button type="button" onClick={() => { setOpenedFrom('home'); go('wrapped'); }} className="wrapped-promo winter mb-3 flex w-full items-center gap-3 rounded-2xl px-3 text-left sm:px-4 md:mb-4">
            <PromoWinter />
            <span className="wrapped-promo-logo">
              <LogoMark size={36} className="wrapped-promo-mark" />
            </span>
            <span className="wrapped-promo-text min-w-0 flex-1">
              <span className="block font-display text-[14px] font-bold leading-5 text-ink sm:text-[16px]">{t('wrapped.promo.title', { year: wrappedYear })}</span>
              <span className="block text-[12px] leading-4 text-muted sm:text-[13px]">{t('wrapped.promo.lead')}</span>
            </span>
            <PromoScene />
            <span className="btn btn-accent btn-sm wrapped-promo-cta !min-h-[36px] shrink-0">{t('wrapped.promo.cta')}</span>
          </button>
        )}
        {showMain && d.loadState.kind === 'error' && (
          <div className="notice mx-auto mt-10 max-w-xl justify-between">
            <span className="text-ink">{t('load.errorTitle')}</span>
            <button type="button" onClick={() => window.location.reload()} className="btn btn-accent btn-sm">{t('load.retry')}</button>
          </div>
        )}

        {showMain && d.loadState.kind !== 'error' && (
          // a crash in the draft (results, build, a card) shows a way out, not a blank page
          <MatchErrorBoundary text={t('draft.crash')} reset={t('draft.crashReset')} onReset={() => { window.location.href = langPath(i18n.lang); }}>
          {/* the skeleton in the page's own grid hands over to the page when the data arrives */}
          <Handoff ready={ready} skeleton={<DraftSkeleton slowText={t('load.slow')} />}>
          <div className="layout">
            {/* Desktop: the hero grid is always visible — a tap picks, no modal. */}
            <aside className="pool-col rounded-[14px] border border-line bg-surface p-3" style={{ height: 'calc(100vh - 96px)' }} aria-label={t('picker.title')}>
              {isDesktop && (
                <HeroPool
                  heroes={d.heroes}
                  taken={d.taken}
                  onPick={pick}
                  inputId="pool-search"
                  header={<div className="mb-3"><TargetSwitch value={d.target} onChange={d.setTarget} counts={counts} limits={d.limits} /><KeyHints /></div>}
                />
              )}
            </aside>

            {/* Draft: sticky strip on phones; a sticky side panel from 768 px. */}
            <section className="draft-col md:rounded-[14px] md:border md:border-line md:bg-surface md:p-4" aria-label={t('draft.title')}>
              <div className="draft-strip">
                <TeamSlots
                  team="enemy"
                  ids={d.enemies}
                  max={d.limits.enemy}
                  heroById={d.heroById}
                  active={d.target === 'enemy'}
                  onRemove={(id) => d.remove(id, 'enemy')}
                  onAdd={openPicker}
                  actions={d.taken.size > 0 ? (
                    <button type="button" onClick={d.clearAll} className="btn btn-ghost btn-sm !min-h-[28px] !px-2.5 md:hidden">{t('draft.clear')}</button>
                  ) : undefined}
                />
              </div>
              <div className="mt-3 grid gap-4 md:mt-5">
                <button type="button" onClick={() => openPicker()} className="search-pill hidden !h-11 !shadow-none md:flex xl:hidden">
                  <SearchIcon /> {t('picker.open')}
                </button>
                <TeamSlots
                  team="ally"
                  ids={d.allies}
                  max={d.limits.ally}
                  heroById={d.heroById}
                  active={d.target === 'ally'}
                  onRemove={(id) => d.remove(id, 'ally')}
                  onAdd={openPicker}
                  me={d.me}
                  meActive={d.target === 'me'}
                  allyPositions={d.allyPositions}
                  onAllyPos={d.setAllyPos}
                  onRemoveMe={() => d.me && d.remove(d.me, 'me')}
                />
                <BanRow
                  ids={d.bans}
                  max={d.limits.ban}
                  heroById={d.heroById}
                  active={d.target === 'ban'}
                  onRemove={(id) => d.remove(id, 'ban')}
                  onAdd={openPicker}
                />
                <div>
                  <h2 className="label mb-2">{t('role.title')}</h2>
                  <PositionTabs value={d.position} onChange={d.setPosition} />
                </div>
                {me.profile && !me.profile.hidden && (
                  <div className="sm:hidden"><PoolChip profile={me.profile} on={me.poolOn} onToggle={() => setPoolOn(!me.poolWanted)} /></div>
                )}
                {d.taken.size > 0 && (
                  <div className="hidden gap-2 md:flex">
                    <ShareMenu card={shareCard} align="left" />
                    <button type="button" onClick={d.clearAll} className="btn btn-ghost btn-sm">{t('draft.clear')}</button>
                  </div>
                )}
              </div>
            </section>

            <main className="results-col mt-5 md:mt-0" aria-live="polite">
              {d.enemies.length > 0 && d.missingTables.length > 0 && (
                <div className="notice mb-4">{t('missing.data', { names: d.missingTables.map(name).join(', ') })}</div>
              )}
              {d.rankError && d.rank !== 'ALL' && <div className="notice mb-4">{t(`rank.${d.rankError}` as StringKey)}</div>}
              {d.synergyUnavailable && <div className="notice mb-4">{t('synergy.unavailable')}</div>}

              {d.draftWin && <WinChance data={d.draftWin} heroById={d.heroById} festive={ny} />}
              {!d.draftWin && d.draftWinPending && <WinChance data={null} heroById={d.heroById} />}
              {d.draftWinNeedsMe && <div className="notice mb-4">{t('win.needMe')}</div>}
              {d.me && d.heroById.get(d.me) && (
                <BuildPanel
                  hero={d.heroById.get(d.me)!}
                  preferLane={d.position !== 'all' ? d.position : null}
                  onLane={(l) => d.setPosition(l as Exclude<PositionFilter, 'all'>)}
                  enemies={d.enemies.flatMap((id) => { const h = d.heroById.get(id); return h ? [h] : []; })}
                  allies={d.allies.flatMap((id) => { const h = d.heroById.get(id); return h ? [h] : []; })}
                  onClose={() => { if (d.me) d.remove(d.me, 'me'); }}
                />
              )}
              {!hasDraft ? (
                <div className="fade-in">
                  {/* someone who came back: their last match, goal, week and heroes after the patch first */}
                  {returning && me.profile && <HomeBack profile={me.profile} heroById={d.heroById} onOpenMatch={openMatch} onProfile={() => go('profile')} />}
                  {/* Short prompt: the draft is still the main action. */}
                  <div className="flex flex-col items-center px-4 pb-6 pt-4 text-center md:pt-2">
                    <EmptyDiamonds />
                    <p className="mt-4 font-display text-[16px] font-bold leading-5 text-ink">{t('empty.title')}</p>
                    <p className="mt-1.5 text-[13px] leading-[18px] text-muted">{t('empty.text', { max: APP_CONFIG.ui.maxEnemies })}</p>
                    <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                      <span className="text-[13px] text-muted">{t('empty.try')}</span>
                      {TRY_EXAMPLES.map((n) => {
                        const id = heroByName.get(n.toLowerCase());
                        const h = id !== undefined ? d.heroById.get(id) : undefined;
                        return (
                          <button key={n} type="button" onClick={() => id !== undefined && d.addHero(id, 'enemy')} className="btn btn-ghost btn-sm">
                            {h ? i18n.heroName(h) : n}
                          </button>
                        );
                      })}
                    </div>
                    {/* the two things one-hero counter tables cannot do, one click away */}
                    {!returning && (() => {
                      const ids = (names: string[]) => names.map((n) => heroByName.get(n.toLowerCase())).filter((x): x is number => x !== undefined);
                      const enemies = ids(exampleNames), team = ids(EXAMPLE_TEAM), me = heroByName.get(EXAMPLE_ME.toLowerCase());
                      if (enemies.length !== 5 || team.length !== 4 || me === undefined) return null;
                      const card = (key: 'counter' | 'win', heroes: number[], onClick: () => void) => (
                        <button key={key} type="button" onClick={onClick}
                          className="group flex min-w-0 flex-1 basis-[240px] flex-col gap-2.5 rounded-[var(--radius-card)] border border-line bg-surface p-3.5 text-left transition-colors hover:border-accent">
                          <span className="flex -space-x-2">
                            {heroes.map((id) => { const h = d.heroById.get(id); return h ? <span key={id} className="h-7 w-12 overflow-hidden rounded-md ring-2 ring-surface"><HeroPortrait hero={h} fill variant="small" /></span> : null; })}
                          </span>
                          <span className="font-display text-[14px] font-bold leading-[18px] text-ink">{t(`empty.ex.${key}.title` as StringKey)}</span>
                          <span className="text-[12px] leading-4 text-muted">{t(`empty.ex.${key}.text` as StringKey)}</span>
                          <span className="text-[12px] font-semibold text-accent group-hover:underline">{t('empty.ex.open')} →</span>
                        </button>
                      );
                      return (
                        <div className="mt-6 w-full max-w-[560px]">
                          <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-muted">{t('empty.showcase')}</p>
                          <div className="flex flex-wrap gap-2.5">
                            {card('counter', enemies, () => d.loadDraft({ enemies }))}
                            {card('win', [...team, me], () => d.loadDraft({ enemies, allies: team, me }))}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                  {/* the ban phase, before any pick: who to ban (against your heroes, else the rank's strongest) */}
                  <div className="mb-6">
                    <BanSuggestions
                      items={d.banSuggestions}
                      heroById={d.heroById}
                      canBan={d.bans.length < d.limits.ban}
                      onBan={(id) => d.addHero(id, 'ban')}
                      mode={d.banMode}
                      protect={d.banProtect}
                    />
                  </div>
                  {/* The first pick: strong on the position in your rank and hard to counter. */}
                  <TopSupports
                    stats={d.roleStats}
                    heroes={d.heroes}
                    rank={d.rank}
                    rankOptions={d.rankOptions}
                    onRank={d.setRank}
                    initialPos={d.position === 'all' ? 5 : (Number(d.position) as 1 | 2 | 3 | 4 | 5)}
                    matchups={d.matchups}
                    baseWinrates={d.baseWinrates}
                    open={openHeroes}
                  />
                </div>
              ) : (
                <>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                    <div className="min-w-0">
                      <h2 className="font-display text-[16px] font-bold leading-5 text-ink sm:text-[20px] sm:leading-6">
                        {d.allies.length > 0 && !d.synergyUnavailable
                          ? t(d.enemies.length > 0 ? 'results.titleTeam' : 'results.titleAllies')
                          : t('results.title')}
                      </h2>
                      <p className="mt-0.5 text-[13px] leading-4 text-muted">
                        {roleName} · {rankName}
                      </p>
                    </div>
                    <div className="md:hidden"><ShareMenu card={shareCard} /></div>
                  </div>

                  {d.results && <PhaseNote enemies={d.enemies.length} />}
                  {d.results && <ScoreLegend />}
                  {me.poolWanted && me.status.kind === 'loading' && <div className="notice mb-3">{t('pool.loading')}</div>}
                  {me.poolWanted && me.status.kind === 'error' && <div className="notice mb-3">{t('pool.error')}</div>}
                  {(d.rankLoading || (d.allies.length > 0 && d.synergyLoading)) && !d.results ? (
                    <ResultsSkeleton />
                  ) : me.poolOn && me.profile && d.poolResults && d.pool ? (
                    <div key={`pool|${resultsKey}`} className="fade-in">
                      <PoolResults
                        results={d.poolResults}
                        overall={d.results}
                        profile={me.profile}
                        lowData={d.pool.lowData}
                        favorites={d.pool.favorites}
                        summary={d.position === 'all'}
                        roles={me.roles}
                        onViewDetails={(candidate, lane) => setDetails({ c: candidate, lane })}
                        onOff={() => setPoolOn(false)}
                      />
                    </div>
                  ) : (
                    <div key={resultsKey} className="fade-in">
                      <ResultsGrid
                        results={d.results}
                        heroById={d.heroById}
                        onViewDetails={(candidate, lane) => setDetails({ c: candidate, lane })}
                        summary={d.position === 'all'}
                      />
                    </div>
                  )}

                  <BanSuggestions
                    items={d.banSuggestions}
                    heroById={d.heroById}
                    canBan={d.bans.length < d.limits.ban}
                    onBan={(id) => d.addHero(id, 'ban')}
                  />
                  <p className="mt-6 text-[11px] leading-[14px] text-muted">{t('results.footnote')}</p>
                </>
              )}
            </main>
          </div>
          </Handoff>
          </MatchErrorBoundary>
        )}

        </div>

        <footer className="mt-12 border-t border-line pt-6 text-[11px] leading-[16px] text-muted">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Logo compact hat={ny} />
              <span>{t('app.tagline')} · {t('app.notAffiliated')}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {/* the public pages about each tool: real links, crawlable */}
              <a href={i18n.lang === 'ru' ? '/ru/heroes' : '/heroes'} className="btn btn-sm !min-h-[36px] !border-0 text-muted hover:text-ink">{t('nav.heroes')}</a>
              <a href={i18n.lang === 'ru' ? '/ru/balagan' : '/balagan'} className="btn btn-sm !min-h-[36px] !border-0 text-muted hover:text-ink">{t('nav.balaganLong')}</a>
              <a href={i18n.lang === 'ru' ? '/ru/features' : '/features'} className="btn btn-sm !min-h-[36px] !border-0 text-muted hover:text-ink">{t('nav.features')}</a>
              <button type="button" onClick={() => go('profile')} className={`btn btn-sm !min-h-[36px] !border-0 ${page === 'profile' ? 'text-accent' : 'text-muted hover:text-ink'}`}>{t('nav.profile')}</button>
              <button type="button" onClick={() => go('match')} className={`btn btn-sm !min-h-[36px] !border-0 ${page === 'match' ? 'text-accent' : 'text-muted hover:text-ink'}`}>{t('nav.match')}</button>
              <button type="button" onClick={() => go('about')} className={`btn btn-sm !min-h-[36px] !border-0 ${page === 'about' ? 'text-accent' : 'text-muted hover:text-ink'}`}>{t('nav.about')}</button>
              {wrappedPromo && <button type="button" onClick={() => { setOpenedFrom('home'); go('wrapped'); }} className="btn btn-sm !min-h-[36px] !border-0 text-muted hover:text-ink">Wrapped {wrappedYear}</button>}
              {ny && <SnowFooterToggle on={snow} onChange={setSnow} />}
              {/* the policies and the contact page are plain pages of their own */}
              <a href={i18n.lang === 'ru' ? '/ru/privacy' : '/privacy'} className="btn btn-sm !min-h-[36px] !border-0 text-muted hover:text-ink">{t('nav.privacy')}</a>
              <a href={i18n.lang === 'ru' ? '/ru/terms' : '/terms'} className="btn btn-sm !min-h-[36px] !border-0 text-muted hover:text-ink">{t('legal.terms')}</a>
              <a href={i18n.lang === 'ru' ? '/ru/contact' : '/contact'} className="btn btn-sm !min-h-[36px] !border-0 text-muted hover:text-ink">{t('legal.contact')}</a>
            </div>
          </div>
          <p className="mt-3">
            {/* Attribution required by the data providers: kept here, small, and nowhere else. */}
            {t('footer.matchups')}{' '}
            <a href="https://stratz.com" target="_blank" rel="noopener" className="underline decoration-line-2 underline-offset-2 hover:text-ink">Powered by STRATZ</a>{' · '}
            <a href="https://www.opendota.com" target="_blank" rel="noopener" className="underline decoration-line-2 underline-offset-2 hover:text-ink">OpenDota</a>
            {ready && d.meta && (
              <> · {freshnessText(freshness(d.meta), i18n)} · {t('footer.patch', { patch: d.meta.latestPatch || t('footer.unknown') })}</>
            )}
          </p>
          {d.heroes.length > 0 && (
            /* every hero's public page, by name: the app's main way into the hero pages for search engines */
            <nav className="mt-4" aria-label={t('footer.heroes')}>
              <h2 className="font-semibold text-muted">{t('footer.heroes')}</h2>
              <p className="mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5">
                {[...d.heroes].sort((a, b) => a.name.localeCompare(b.name)).map((h) => (
                  <a key={h.id} href={heroPageUrl(h, i18n.lang)} className="hover:text-ink">{h.name}</a>
                ))}
              </p>
            </nav>
          )}
          <p className="mt-2">{t('footer.trademark')}</p>
        </footer>
      </div>

      {/* The main action sits in the thumb zone on phones. */}
      {showMain && ready && !pickerOpen && !details && (
        <div className="bottom-bar md:hidden">
          <button type="button" onClick={() => openPicker()} className="search-pill" aria-haspopup="dialog">
            <SearchIcon />
            <span className="flex-1 text-left">{t('picker.open')}</span>
            <span className="label !text-[11px] text-accent">
              {t(`target.${d.target}` as StringKey)} <span className="tnum">{counts[d.target]}/{d.limits[d.target]}</span>
            </span>
          </button>
        </div>
      )}

      {pickerOpen && !isDesktop && (
        <PickerSheet
          heroes={d.heroes}
          taken={d.taken}
          target={d.target}
          setTarget={d.setTarget}
          counts={counts}
          limits={d.limits}
          onPick={pick}
          onClose={closePicker}
          initialQuery={pickerQuery}
        />
      )}

      {details && (
        <HeroDetailsDrawer
          candidate={details.c}
          laneName={t(`lane.${details.lane}` as StringKey)}
          enemyIds={d.enemies}
          heroById={d.heroById}
          onClose={() => setDetails(null)}
          onShowBuild={() => {
            d.addHero(details.c.hero.id, 'me');
            // the role tab is the one switch for recommendations and build
            d.setPosition(details.lane);
            setDetails(null);
            window.setTimeout(() => document.getElementById('build-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
          }}
        />
      )}
    </div>
  );
}

