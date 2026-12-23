import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { langPath, useI18n } from '../../i18n';
import type { StringKey } from '../../i18n/strings';
import type { Hero, MatchupRow } from '../../types';
import {
  loadBracketTable, loadBuildIndex, loadDataset, loadHeroBuild, loadSynergy, loadSynergyBracket,
  type BuildIndex, type Dataset,
} from '../../data/dataset';
import { buildDraftSearch } from '../../data/draftUrl';
import { winChance } from '../../scoring/winChance';
import { cachedMatch, fetchMatch, loadItemIds, loadPatches, MatchError, requestParse, waitForParse, type MatchErrorKind } from '../../match/api';
import { parseMatchInput } from '../../match/normalize';
import { hasRealDraft, isTurbo, type MatchModel } from '../../match/model';
import { analysable } from '../../match/modes';
import { swings as findSwings, verdict as findVerdict } from '../../match/analyze/story';
import { awards as findAwards, economy as findEconomy, lobbyBracket, positions as findPositions } from '../../match/analyze/players';
import { reviewPurchases } from '../../match/analyze/builds';
import { fights as findFights } from '../../match/analyze/fights';
import { laning as findLaning } from '../../match/analyze/lanes';
import { deaths as findDeaths } from '../../match/analyze/deaths';
import { wardSummary } from '../../match/analyze/wards';
import { hindsight } from '../../match/analyze/hindsight';
import { loadNorms, normGames, type NormFile } from '../../match/norms';
import type { MatchPlayer } from '../../match/model';
import { HeroPortrait } from '../HeroPortrait';
import { DiamondLoader } from '../Brand';
import { MyMatches } from './MyMatches';
import { MatchReviewCard, type ReviewState } from './MatchReviewCard';
import { MatchResult, SummaryBlock, TopMoments } from './MatchSummary';
import { perspectiveOf } from './side';
import { isSectionId, MatchAnalysis, SectionChips, sectionsOf, ShareMenu, type SectionId } from './MatchAnalysis';
import { evidenceFor, feedOf, getMatchEvents, matchOverview, mineOf, performanceVerdict, topMoments, type KeyMoment } from '../../match/summary';
import { FEED_UI, KeyMomentsFeed, SharedMoment, type FeedUi, type MomentFilter } from './KeyMomentsFeed';
import { ShareMomentDialog } from './ShareMomentDialog';
import { momentCard, momentLink } from './momentShare';
import { findSharedMoment } from '../../match/summary/share';
import type { MomentShareProps } from '../../analytics/types';
import { reviewMatch } from '../../match/review';
import { meForUrl, meOnPop } from './urlState';
import { defaultPair, opponentOf, shownCheckpoint, type Checkpoint } from '../../match/analyze/compare';
import { PlayerCompare, type CompareState } from './PlayerCompare';
import { MatchMapSection } from './map/MatchMapSection';
import { TrackFocusButton } from '../goals/TrackFocusButton';
import { loadHeroGames, type HeroGame } from '../../player/api';
import { trackEvent, trackOnce } from '../../analytics';
import { metaLine, useSlides, type BuildInfo, type DraftInfo, type Loadable, type RecapCtx } from './slides';

const ME_KEY = 'lp.dotaId';

type LoadStatus = { kind: 'idle' } | { kind: 'loading' } | { kind: 'error'; error: MatchErrorKind } | { kind: 'ready'; model: MatchModel };
type ParseStatus = { kind: 'idle' } | { kind: 'polling'; attempt: number; since: number } | { kind: 'timeout' } | { kind: 'failed' } | { kind: 'unavailable' };

/** The three views of a match: what happened, the moments in order, the details by topic. */
export type Tab = 'overview' | 'moments' | 'analysis';
const TABS: Tab[] = ['overview', 'moments', 'analysis'];

/** Where the page is: tab, Analysis section, the opened moment — kept in the link. */
interface Nav {
  tab: Tab; section: SectionId; event: string | null;
  /** Players → Comparison: "a,b" (slots; either may be empty), null = the scoreboard. */
  cmp: string | null;
  at: Checkpoint;
}
const NAV0: Nav = { tab: 'overview', section: 'players', event: null, cmp: null, at: 10 };
const isCheckpoint = (v: string | null): Checkpoint | null => (v === '10' || v === '20' || v === '30' ? (Number(v) as Checkpoint) : v === 'end' ? 'end' : null);

function readParams() {
  const p = new URLSearchParams(window.location.search);
  const view = p.get('view');
  const section = p.get('section');
  const nav: Nav = {
    tab: view === 'moments' || view === 'analysis' ? view : 'overview',
    section: isSectionId(section) ? section : 'players',
    // Analysis: the opened moment; Moments: the moment a shared link points at (pinned on top)
    event: view === 'analysis' || view === 'moments' ? p.get('event') : null,
    cmp: view === 'analysis' && section === 'players' && /^\d?,\d?$/.test(p.get('compare') ?? '') ? p.get('compare') : null,
    at: isCheckpoint(p.get('at')) ?? 10,
  };
  return { id: parseMatchInput(p.get('match') ?? ''), me: p.get('me'), nav };
}

/** Where the page is, in the query: view, section, event (Overview = none of them). */
function setNavParams(p: URLSearchParams, nav: Nav) {
  if (nav.tab === 'overview') p.delete('view'); else p.set('view', nav.tab);
  if (nav.tab === 'analysis') p.set('section', nav.section); else p.delete('section');
  if (nav.tab !== 'overview' && nav.event) p.set('event', nav.event); else p.delete('event');
  const cmp = nav.tab === 'analysis' && nav.section === 'players' && nav.cmp != null;
  if (cmp) { p.set('compare', nav.cmp!); p.set('at', String(nav.at)); } else { p.delete('compare'); p.delete('at'); }
}

/** This page's address for a match / player / place, keeping the other query params (language, …). */
function pageUrl(id: number | null, me: string | null, nav: Nav): string {
  const p = new URLSearchParams(window.location.search);
  if (id) p.set('match', String(id)); else p.set('match', '');
  if (me) p.set('me', me); else p.delete('me');
  setNavParams(p, nav);
  const qs = p.toString().replace(/match=(&|$)/, 'match$1');
  return `${window.location.pathname}?${qs}${window.location.hash}`;
}

function writeParams(id: number | null, me: string | null, nav: Nav) {
  try { window.history.replaceState(window.history.state, '', pageUrl(id, me, nav)); } catch { /* sandboxed */ }
}

/** A link to share: the match (and player, language), optionally the place in it — nothing else from the address. */
function shareLink(id: number, me: string | null, lang: string, nav: Nav | null): string {
  const p = new URLSearchParams({ match: String(id) });
  if (me) p.set('me', me);
  if (nav) setNavParams(p, nav);
  return `${window.location.origin}${langPath(lang === 'ru' ? 'ru' : 'en')}?${p.toString()}`;
}

function storedMe(): string | null {
  try { return localStorage.getItem(ME_KEY); } catch { return null; }
}

/** `me` from the link: an account id, or `p<slot>` for a private profile. */
function resolveMe(m: MatchModel, me: string | null): number | null {
  if (!me) return null;
  const slot = /^p(\d)$/.exec(me);
  if (slot) return Number(slot[1]) < m.players.length ? Number(slot[1]) : null;
  const id = Number(me);
  const p = m.players.find((x) => x.accountId != null && x.accountId === id);
  return p ? p.slot : null;
}

const prettyItem = (key: string) => key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/** Seconds → "1:05". */
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** The parse's usual stages by elapsed seconds (OpenDota does not report progress: an estimate from typical timings). */
const PARSE_STAGES: { key: 'request' | 'download' | 'parse' | 'build'; from: number }[] = [
  { key: 'request', from: 0 },
  { key: 'download', from: 5 },
  { key: 'parse', from: 40 },
  { key: 'build', from: 100 },
];
/** Usual total, seconds: the estimate counts down to it, then says "a little longer". */
const PARSE_USUAL = 150;

/**
 * While OpenDota parses the replay: the stage it is probably at, about how
 * long is left, the blocks that will appear (skeleton), and that the tab can
 * be closed — the parse goes on on OpenDota's side and the match's link
 * opens the full analysis later.
 */
function ParseWait({ since, onSkip }: { since: number | null; onSkip: () => void }) {
  const { t } = useI18n();
  const [now, setNow] = useState(() => Date.now());
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const sec = since ? Math.max(0, (now - since) / 1000) : 0;
  // never full: approaches the end over the usual 1–3 minutes
  const fill = 1 - Math.exp(-sec / 90);
  const stage = PARSE_STAGES.reduce((cur, s, i) => (sec >= s.from ? i : cur), 0);
  const left = PARSE_USUAL - sec;
  const leftText = left > 60 ? t('match.parseWait.leftMin', { n: Math.ceil(left / 60) }) : left > 10 ? t('match.parseWait.leftSec', { n: Math.ceil(left / 10) * 10 }) : t('match.parseWait.longer');
  const copy = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch { /* no clipboard: the address bar still has it */ }
  };
  return (
    <div className="fade-up mt-4" aria-live="polite">
      <section className="panel flex flex-col items-center gap-4 p-6 text-center sm:p-8">
        <DiamondLoader label={t('match.parseWait.title')} />
        <p className="max-w-md text-[14px] leading-5 text-muted">{t('match.parseWait.body')}</p>
        <div className="w-full max-w-sm">
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
            <div className="parse-bar h-full rounded-full bg-accent" style={{ width: `${Math.round(fill * 100)}%` }} />
          </div>
          <p className="tnum mt-2 flex justify-between text-[12px] text-muted">
            <span>{t('match.parseWait.elapsed', { time: clock(sec) })}</span>
            <span>{leftText}</span>
          </p>
        </div>
        <ol className="grid w-full max-w-sm gap-1.5 text-left text-[13px] leading-[18px]">
          {PARSE_STAGES.map((s, i) => (
            <li key={s.key} className={`flex items-center gap-2 ${i < stage ? 'text-muted' : i === stage ? 'font-semibold text-ink' : 'text-muted/60'}`}>
              <span aria-hidden="true" className={`flex h-4 w-4 flex-none items-center justify-center rounded-full text-[10px] ${i < stage ? 'bg-pos/20 text-pos' : i === stage ? 'bg-accent/20 text-accent' : 'bg-surface-2'}`}>{i < stage ? '✓' : i === stage ? '•' : ''}</span>
              {t(`match.parseWait.stage.${s.key}` as StringKey)}
            </li>
          ))}
        </ol>
        <div className="w-full max-w-md rounded-xl border border-line bg-surface-2/50 p-3 text-[13px] leading-[18px] text-muted">
          <p>{t('match.parseWait.leave')}</p>
          <button type="button" onClick={copy} className="btn btn-ghost btn-sm mt-2">{copied ? t('match.parseWait.copied') : t('match.parseWait.copy')}</button>
        </div>
        <button type="button" onClick={onSkip} className="btn btn-ghost btn-sm">{t('match.parseWait.skip')}</button>
      </section>
      {/* what is coming: the blocks of the full analysis */}
      <div className="mt-4 grid gap-3 opacity-70 sm:grid-cols-2" aria-hidden="true">
        {(['laning', 'fights', 'vision', 'moments'] as const).map((k) => (
          <div key={k} className="panel p-4">
            <p className="label mb-3 text-muted">{t(`match.parseWait.block.${k}` as StringKey)}</p>
            <div className="skeleton h-3 w-3/4" />
            <div className="skeleton mt-2 h-3 w-1/2" />
            <div className="skeleton mt-4 h-16 w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function MatchPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const initial = useMemo(readParams, []);
  const [text, setText] = useState(initial.id ? String(initial.id) : '');
  const [inputError, setInputError] = useState(false);
  const [id, setId] = useState<number | null>(initial.id);
  const [meParam, setMeParam] = useState<string | null>(initial.me ?? storedMe());
  const [load, setLoad] = useState<LoadStatus>({ kind: 'idle' });
  const [parse, setParse] = useState<ParseStatus>({ kind: 'idle' });
  /** The viewer chose not to wait for the parse (it still runs and replaces the page when done). */
  const [skipParse, setSkipParse] = useState(false);
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [patches, setPatches] = useState<{ id: number; name: string }[] | null>(null);
  const [draft, setDraft] = useState<Loadable<DraftInfo>>({ status: 'loading' });
  const [build, setBuild] = useState<Loadable<BuildInfo>>({ status: 'loading' });
  const [pickedSlot, setPickedSlot] = useState<number | null>(null);
  const [nonce, setNonce] = useState(0);
  const [nav, setNav] = useState<Nav>(initial.nav);
  /** With a match on screen the search folds into its card; "Analyze another match" opens it. */
  const [searchOpen, setSearchOpen] = useState(false);
  /** The Moments feed's filter and order: kept while switching tabs. */
  const [feedUi, setFeedUi] = useState<FeedUi>(FEED_UI);
  /** How the current match was opened (analytics only). */
  const openedVia = useRef<'link' | 'input' | 'recent'>('link');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => { loadDataset().then(setDataset).catch(() => setDataset(null)); }, []);
  useEffect(() => { loadPatches().then(setPatches); }, []);
  /** Item names and components (the builds index, cached): for the comparison's item timings. */
  const [itemIx, setItemIx] = useState<{ components: Map<string, string[]>; names: Map<string, string> } | null>(null);
  useEffect(() => {
    loadBuildIndex().then((ix) => {
      if (!ix) return;
      const rows = Object.values(ix.items);
      setItemIx({ components: new Map(rows.map((v) => [v[0], v[2] ?? []])), names: new Map(rows.map((v) => [v[0], v[1]])) });
    }).catch(() => {});
  }, []);

  const heroById = dataset?.heroById;
  const keyOf = useMemo(() => (heroId: number) => heroById?.get(heroId)?.key, [heroById]);

  // load the match
  useEffect(() => {
    // no match in the address (Back to the empty page): nothing on screen
    if (!id) { abortRef.current?.abort(); setParse({ kind: 'idle' }); setLoad({ kind: 'idle' }); return; }
    if (!heroById) return;
    abortRef.current?.abort();
    setParse({ kind: 'idle' });
    setSkipParse(false);
    const cached = cachedMatch(id);
    setLoad(cached ? { kind: 'ready', model: cached } : { kind: 'loading' });
    let alive = true;
    // no parsed replay yet: ask for one right away, the page waits for it
    fetchMatch(id, keyOf)
      .then((model) => {
        if (!alive) return;
        setLoad({ kind: 'ready', model });
        // a custom game, bots or an event mode: nothing to parse it for
        if (!model.parsed && analysable(model.gameMode, model.lobbyType)) startParse(id);
      })
      .catch((e) => {
        if (!alive) return;
        if (!cached) setLoad({ kind: 'error', error: e instanceof MatchError ? e.kind : 'network' });
        else if (!cached.parsed && analysable(cached.gameMode, cached.lobbyType)) startParse(id);
      });
    return () => { alive = false; };
  }, [id, heroById, keyOf, nonce]);
  useEffect(() => () => abortRef.current?.abort(), []);

  const model = load.kind === 'ready' ? load.model : null;
  const me = model ? resolveMe(model, meParam) : null;

  /** The `me` for the address: the chosen player, none for "Everyone", the address's own while the match loads. */
  const urlMe = () => meForUrl({ hasMatch: !!id, loaded: !!model, resolved: me != null, meParam, inUrl: new URLSearchParams(window.location.search).get('me') });
  useEffect(() => {
    writeParams(id, urlMe(), nav);
    document.title = id ? `${t('match.title')} ${id} — LASTPICK` : `${t('match.title')} — LASTPICK`;
  }, [id, model, me, meParam, t, nav]); // eslint-disable-line react-hooks/exhaustive-deps

  const analysis = useMemo(() => {
    if (!model) return null;
    const pos = findPositions(model);
    return {
      verdict: findVerdict(model), swings: findSwings(model), economy: findEconomy(model), awards: findAwards(model), pos,
      fights: findFights(model), laning: findLaning(model), deaths: findDeaths(model), wards: wardSummary(model),
    };
  }, [model]);

  // Match Summary 2.0: from the analyzers above only — it does not depend on who is "me"
  const summary = useMemo(() => {
    if (!model || !analysis) return null;
    const input = { m: model, verdict: analysis.verdict, swings: analysis.swings, fights: analysis.fights, laning: analysis.laning, deaths: analysis.deaths, pos: analysis.pos.bySlot };
    // one event list (Match Events Engine): the summary's top three and the feed are the same objects
    const events = getMatchEvents(input);
    return { overview: matchOverview(input), events, moments: topMoments(events), feed: feedOf(events, model.duration / 60) };
  }, [model, analysis]);
  /** A key moment opened: its Analysis section, the event marked there (n: one scroll per click). */
  const [focus, setFocus] = useState<{ time: number; until: number; kind: KeyMoment['kind']; n: number } | null>(null);
  useEffect(() => setFocus(null), [model?.id]);

  // --- navigation: one scroll position per tab / section, restored on return
  const scrollMem = useRef(new Map<string, number>());
  const pendingScroll = useRef<'restore' | 'top' | null>(null);
  const barAnchor = useRef<HTMLDivElement>(null);
  const navKey = (n: Nav) => (n.tab === 'analysis' ? `analysis:${n.section}` : n.tab);
  /** A move between tabs / sections / moments: a history entry of its own, so Back returns to the previous view. */
  const navigate = (next: Partial<Nav>, scroll: 'restore' | 'top' = 'restore', keepFocus = false, push = true) => {
    // moving on by hand: the opened moment is no longer marked
    if (!keepFocus) setFocus(null);
    scrollMem.current.set(navKey(nav), window.scrollY);
    pendingScroll.current = scroll;
    const merged: Nav = { ...nav, event: null, ...next };
    if (push) { try { window.history.pushState(null, '', pageUrl(id, urlMe(), merged)); } catch { /* sandboxed */ } }
    setNav(merged);
  };
  useLayoutEffect(() => {
    const mode = pendingScroll.current;
    pendingScroll.current = null;
    const el = barAnchor.current;
    if (!mode || !el) return;
    // the tab bar's place on the page, under the site header (sticky from 768 px)
    const top = Math.max(0, el.getBoundingClientRect().top + window.scrollY - (window.matchMedia('(min-width: 768px)').matches ? 64 : 0));
    const saved = mode === 'restore' ? scrollMem.current.get(navKey(nav)) : undefined;
    if (saved != null) window.scrollTo({ top: saved });
    else if (window.scrollY > top || mode === 'top') window.scrollTo({ top });
  }, [nav.tab, nav.section]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Clicks on moments so far: each one scrolls to its event once, even after the mark was cleared. */
  const clicks = useRef(0);
  const markMoment = (k: KeyMoment) => {
    clicks.current += 1;
    setFocus({ time: k.target.time, until: k.followUntil, kind: k.kind, n: clicks.current });
  };
  const openMoment = (k: KeyMoment, from?: { surface: 'summary' | 'feed' | 'review' | 'shared' | 'map'; rank: number; filter?: MomentFilter }, push = true) => {
    markMoment(k);
    navigate({ tab: 'analysis', section: k.target.slide, event: k.id }, 'top', true, push);
    if (from) trackEvent('key_moment_opened', { kind: k.kind, surface: from.surface, rank: from.rank, ...(from.filter ? { filter: from.filter } : {}) });
  };
  // a link to a moment (?view=analysis&event=…): open it once its events are known
  const pendingEvent = useRef(initial.nav.tab === 'analysis' ? initial.nav.event : null);
  useEffect(() => {
    const id = pendingEvent.current;
    const k = id && summary?.events.find((e) => e.id === id);
    if (!k) return;
    pendingEvent.current = null;
    openMoment(k, undefined, false); // the address already says so: no extra history entry
  }, [summary]); // eslint-disable-line react-hooks/exhaustive-deps

  // Match Sharing: the moment a link points at (Moments + event), and the Share window
  const shared = useMemo(() => (nav.tab === 'moments' && nav.event && summary ? findSharedMoment(summary.events, nav.event) : null), [nav.tab, nav.event, summary]);
  const arrivedShared = useRef(initial.nav.tab === 'moments' && !!initial.nav.event);
  useEffect(() => {
    if (!shared || !arrivedShared.current || !id) return;
    arrivedShared.current = false;
    // the visitor came from a shared link: was the moment there? (no match or moment id is sent)
    trackOnce(`${id}|${nav.event}`, 'shared_moment_opened', { kind: shared.status === 'missing' ? shared.kind ?? 'unknown' : shared.moment.kind, status: shared.status });
  }, [shared]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sharing, setSharing] = useState<{ k: KeyMoment; surface: MomentShareProps['surface'] } | null>(null);
  useEffect(() => setSharing(null), [id]);

  // Back / Forward: back to the view the address names (its scroll position, its moment marked)
  const live = useRef({ nav, summary, id });
  live.current = { nav, summary, id };
  useEffect(() => {
    const onPop = () => {
      const r = readParams();
      // the player the restored address names (or the stored one)
      setMeParam(meOnPop(r.me, storedMe()));
      if (r.id !== live.current.id) {
        // another match — or none (Back to the empty page): start from its top, nothing carried over
        setText(r.id ? String(r.id) : '');
        setId(r.id);
        setPickedSlot(null);
        setFeedUi(FEED_UI);
        setSearchOpen(false);
        scrollMem.current.clear();
        setFocus(null);
        pendingScroll.current = null;
        setNav(r.nav);
        window.scrollTo({ top: 0 });
        return;
      }
      scrollMem.current.set(navKey(live.current.nav), window.scrollY);
      const k = r.nav.event ? live.current.summary?.events.find((e) => e.id === r.nav.event) : null;
      if (k) markMoment(k); else setFocus(null);
      pendingScroll.current = k ? 'top' : 'restore';
      setNav(r.nav);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /** Another match: back to its Overview, nothing remembered from the last one. */
  const resetNav = (next: number) => {
    scrollMem.current.clear(); pendingEvent.current = null; setNav(NAV0); setFeedUi(FEED_UI); setSearchOpen(false); setFocus(null);
    // a new match starts at the top, wherever the last one was scrolled
    pendingScroll.current = null;
    window.scrollTo({ top: 0 });
    // another match is another page: Back returns to the previous one
    try { window.history.pushState(null, '', pageUrl(next, null, NAV0)); } catch { /* sandboxed */ }
  };

  // personal match review: the chosen player's own previous games on this hero
  // (one request per player + hero, cached; none for a private profile)
  const mePlayer = model && me != null ? model.players[me] : null;
  const reviewKey = mePlayer?.accountId != null && model ? `${mePlayer.accountId}:${mePlayer.heroId}:${model.gameMode}` : null;
  const [heroGames, setHeroGames] = useState<{ key: string; games: HeroGame[] | null } | null>(null);
  useEffect(() => {
    if (!reviewKey || !mePlayer?.accountId || !model) return;
    let alive = true;
    loadHeroGames(mePlayer.accountId, mePlayer.heroId, model.gameMode)
      .then((games) => alive && setHeroGames({ key: reviewKey, games }))
      .catch(() => alive && setHeroGames({ key: reviewKey, games: null }));
    return () => { alive = false; };
  }, [reviewKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const reviewState = useMemo<ReviewState | null>(() => {
    if (!model || !mePlayer || !analysis) return null;
    if (reviewKey && heroGames?.key !== reviewKey) return { kind: 'loading' };
    return {
      kind: 'ready',
      review: reviewMatch({
        player: mePlayer,
        match: { id: model.id, start: model.startTime, duration: model.duration, radiantWin: model.radiantWin, gameMode: model.gameMode },
        position: analysis.pos.bySlot.get(mePlayer.slot) ?? null,
        history: reviewKey ? heroGames?.games ?? null : null,
      }),
    };
  }, [model, mePlayer, analysis, reviewKey, heroGames]);

  // STRATZ norms: the lobby's rank, all ranks for a hero / position it lacks
  const [normFiles, setNormFiles] = useState<{ lobby: NormFile | null; all: NormFile | null; rank: string } | null | undefined>(undefined);
  useEffect(() => {
    if (!model) return;
    let alive = true;
    setNormFiles(undefined);
    const rank = lobbyBracket(model) ?? 'ALL';
    Promise.all([rank === 'ALL' ? Promise.resolve(null) : loadNorms(rank), loadNorms('ALL')])
      .then(([lobby, all]) => alive && setNormFiles(lobby || all ? { lobby, all, rank } : null));
    return () => { alive = false; };
  }, [model]);
  const norms = useMemo<Loadable<(p: MatchPlayer) => { file: NormFile; rank: string } | null>>(() => {
    // the norms are of normal games: a Turbo match is never compared with them
    if (model && isTurbo(model)) return { status: 'none' };
    if (normFiles === undefined) return { status: 'loading' };
    if (!normFiles || !analysis) return { status: 'none' };
    return {
      status: 'ready',
      value: (p) => {
        const pos = analysis.pos.bySlot.get(p.slot);
        if (!pos) return null;
        if (normFiles.lobby && normGames(normFiles.lobby, p.heroId, pos) > 0) return { file: normFiles.lobby, rank: normFiles.rank };
        if (normFiles.all && normGames(normFiles.all, p.heroId, pos) > 0) return { file: normFiles.all, rank: 'ALL' };
        return null;
      },
    };
  }, [normFiles, analysis, model]);

  // whose build: you, else the one picked, else the MVP
  const mvpSlot = analysis?.awards.find((a) => a.id === 'mvp')?.slot ?? 0;
  const buildSlot = me ?? pickedSlot ?? mvpSlot;

  // draft verdict with today's tables for the lobby's rank
  useEffect(() => {
    if (!model || !dataset || !hasRealDraft(model)) return;
    let alive = true;
    setDraft({ status: 'loading' });
    const ids = new Set(dataset.heroes.map((h) => h.id));
    const bracket = lobbyBracket(model);
    (async () => {
      let matchups = dataset.matchups;
      let base = dataset.baseWinrates;
      // all three at once: the win chance waits for the slowest, not for their sum
      const [synAll, bt, synRank] = await Promise.all([
        loadSynergy(ids),
        bracket ? loadBracketTable(bracket, ids).catch(() => null) : null,
        bracket ? loadSynergyBracket(bracket, ids).catch(() => null) : null,
      ]);
      let synergy: Map<number, MatchupRow[]> | null = synAll;
      let usedBracket: string | null = null;
      if (bracket && bt) { matchups = bt.matchups; base = bt.baseWinrates; usedBracket = bracket; synergy = synRank ?? synergy; }
      const team = model.players.filter((p) => p.radiant).map((p) => p.heroId);
      const enemies = model.players.filter((p) => !p.radiant).map((p) => p.heroId);
      const win = winChance({ team, enemies, matchupByEnemy: matchups, synergyByHero: synergy, baseWinrates: base });
      const then = patches?.find((p) => p.id === model.patchId)?.name ?? null;
      if (alive) setDraft({ status: 'ready', value: { win, bracket: usedBracket, nowPatch: dataset.meta.latestPatch || null, thenPatch: then, tables: { heroes: dataset.heroes, heroById: dataset.heroById, positions: dataset.positions, matchups, synergy, baseWinrates: base } } });
    })().catch(() => alive && setDraft({ status: 'error' }));
    return () => { alive = false; };
  }, [model, dataset, patches]);

  // what one player bought, and the doubtful purchases
  useEffect(() => {
    if (!model || !dataset || !analysis) return;
    const p = model.players[buildSlot];
    const pos = analysis.pos.bySlot.get(p.slot) ?? null;
    let alive = true;
    setBuild({ status: 'loading' });
    Promise.all([loadBuildIndex(), loadHeroBuild(p.heroId).catch(() => null), loadItemIds()])
      .then(([ix, hb, itemIds]: [BuildIndex | null, Awaited<ReturnType<typeof loadHeroBuild>> | null, Record<string, string> | null]) => {
        if (!alive) return;
        if (!ix && !itemIds) { setBuild({ status: 'none' }); return; }
        // popular builds are of normal games: in Turbo nothing is called "rare" against them
        const builds = pos && !isTurbo(model) ? Object.values(hb?.positions[pos] ?? {}) : [];
        const byKey = new Map(Object.values(ix?.items ?? {}).map((v) => [v[0], v[1]]));
        const keyOfId = (itemId: number) => itemIds?.[itemId] ?? ix?.items[itemId]?.[0];
        const enemies = model.players.filter((x) => x.radiant !== p.radiant).flatMap((x) => { const h = dataset.heroById.get(x.heroId); return h ? [h] : []; });
        const components = new Map(Object.values(ix?.items ?? {}).map((v) => [v[0], v[2] ?? []]));
        // what the enemies bought or held: an evasion or healing item is a threat whatever the hero
        const enemyItems = new Set(model.players.filter((x) => x.radiant !== p.radiant).flatMap((x) => [
          ...(x.purchases ?? []).map((b) => b.key),
          ...[...x.items, ...x.backpack].flatMap((id) => { const k = keyOfId(id); return k ? [k] : []; }),
        ]));
        const review = reviewPurchases({ player: p, duration: model.duration, builds, itemOf: (itemId) => ix?.items[itemId], keyOfId, enemies, components, enemyItems });
        setBuild({ status: 'ready', value: { review, pos, itemName: (k) => byKey.get(k) ?? prettyItem(k) } });
      })
      .catch(() => alive && setBuild({ status: 'error' }));
    return () => { alive = false; };
  }, [model, dataset, analysis, buildSlot]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const next = parseMatchInput(text);
    setInputError(!next);
    if (!next) return;
    setPickedSlot(null);
    if (next !== id) resetNav(next); else setSearchOpen(false);
    openedVia.current = 'input';
    if (next === id) setNonce((n) => n + 1); else setId(next);
  }

  /** A match from "Your recent matches": open it, centred on the player. */
  function pickMine(matchId: number, accountId: number) {
    setText(String(matchId));
    setInputError(false);
    setPickedSlot(null);
    if (matchId !== id) resetNav(matchId); else setSearchOpen(false);
    openedVia.current = 'recent';
    setMeParam(String(accountId));
    try { localStorage.setItem(ME_KEY, String(accountId)); } catch { /* ignore */ }
    if (matchId === id) setNonce((n) => n + 1); else setId(matchId);
  }

  function chooseMe(slot: number | null) {
    if (!model) return;
    if (slot == null) { setMeParam(null); try { localStorage.removeItem(ME_KEY); } catch { /* ignore */ } return; }
    const p = model.players[slot];
    const value = p.accountId ? String(p.accountId) : `p${slot}`;
    setMeParam(value);
    if (p.accountId) { try { localStorage.setItem(ME_KEY, value); } catch { /* ignore */ } }
  }

  /** The tab's title says the parse is done while the page is in the background (cleared when it comes back). */
  function announceReady() {
    if (!document.hidden) return;
    const was = document.title;
    document.title = `✓ ${t('match.parseWait.ready')} — LASTPICK`;
    const back = () => { if (!document.hidden) { document.title = was; document.removeEventListener('visibilitychange', back); } };
    document.addEventListener('visibilitychange', back);
  }

  async function startParse(target: number) {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    const since = Date.now();
    setParse({ kind: 'polling', attempt: 0, since });
    try {
      const jobId = await requestParse(target);
      const m = await waitForParse(target, keyOf, ac.signal, (attempt) => setParse({ kind: 'polling', attempt: attempt + 1, since }), { jobId });
      if (ac.signal.aborted || m == null) return;
      if (m === 'timeout' || m === 'failed') { setParse({ kind: m }); return; }
      setLoad({ kind: 'ready', model: m });
      setParse({ kind: 'idle' });
      announceReady();
    } catch (e) {
      if (ac.signal.aborted) return;
      // the service does not answer: say so (and when to come back) instead of waiting on
      const down = e instanceof MatchError && (e.kind === 'server' || e.kind === 'network' || e.kind === 'rateLimit');
      setParse({ kind: down ? 'unavailable' : 'failed' });
    }
  }

  const heroOf = useMemo(() => (p: { heroId: number }) => heroById?.get(p.heroId), [heroById]);
  const site = typeof window !== 'undefined' ? window.location.host : 'lastpick';
  const shareMe = me != null && meParam ? meParam : null;
  const shareUrl = id ? shareLink(id, shareMe, i18n.lang, null) : '';


  // what the draft assistant would have said at your pick
  const hindsightOf = useMemo(() => {
    if (!model || me == null || !analysis || draft.status !== 'ready') return null;
    const pos = analysis.pos.bySlot.get(me);
    return pos ? hindsight(model, me, pos, draft.value.tables) : null;
  }, [model, me, analysis, draft]);

  const openDraft = useMemo(() => {
    if (!model || me == null || !analysis || !hasRealDraft(model)) return null;
    const p = model.players[me];
    const pos = analysis.pos.bySlot.get(me);
    /** The whole draft; atPick: as it was at your pick (the same list as "what should you have picked"). */
    return (atPick = false) => {
      const at = atPick && hindsightOf?.atPick ? hindsightOf.known : null;
      const search = buildDraftSearch('', {
        enemies: at ? at.enemies : model.players.filter((x) => x.radiant !== p.radiant).map((x) => x.heroId),
        allies: at ? at.allies : model.players.filter((x) => x.radiant === p.radiant && x.slot !== me).map((x) => x.heroId),
        bans: model.picksBans.filter((x) => !x.pick).map((x) => x.heroId),
        position: pos ? (String(pos) as '1') : 'all',
        rank: lobbyBracket(model) ?? 'ALL',
        lang: i18n.lang,
      });
      window.location.assign(`${langPath(i18n.lang)}${search}`);
    };
  }, [model, me, analysis, i18n.lang, hindsightOf]);

  // Players → Comparison: the two players and the moment, kept in the address
  const cmpState = useMemo<CompareState | null>(() => {
    if (!model || nav.cmp == null) return null;
    const [x, y] = nav.cmp.split(',');
    const slot = (v: string | undefined) => (v != null && v !== '' && Number(v) < model.players.length ? Number(v) : null);
    return { a: slot(x), b: slot(y), at: nav.at };
  }, [model, nav.cmp, nav.at]);
  const cmpOf = (a: number | null, b: number | null) => `${a ?? ''},${b ?? ''}`;
  /** The moment this pair can be shown at: the asked one, else the end — what the screen shows is what the address says. */
  const atFor = (a: number | null, b: number | null, at: Checkpoint) => (model ? shownCheckpoint(model, a != null ? model.players[a] : null, b != null ? model.players[b] : null, at) : at);
  /** Changing the pair or the moment: the same view, the address follows (no history entry each time). */
  const setCompare = (next: CompareState) => setNav((cur) => ({ ...cur, cmp: cmpOf(next.a, next.b), at: atFor(next.a, next.b, next.at) }));
  // a link (or Back) asking for a moment this pair does not have: show the end, and say so in the address too
  useEffect(() => {
    if (!cmpState) return;
    const at = atFor(cmpState.a, cmpState.b, cmpState.at);
    if (at !== cmpState.at) setNav((cur) => ({ ...cur, at }));
  }, [cmpState]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Into the comparison: you vs your lane opponent when known; from a scoreboard row, that player first. */
  const openCompare = (slot?: number) => {
    if (!model || !analysis) return;
    const [a, b] = slot != null
      ? [slot, analysis.pos.guessed ? null : opponentOf(model, slot, analysis.pos.bySlot)]
      : defaultPair(model, me, analysis.pos.bySlot, analysis.pos.guessed);
    navigate({ tab: 'analysis', section: 'players', cmp: cmpOf(a, b), at: atFor(a, b, nav.at) }, slot != null ? 'top' : 'restore');
  };

  // the scoreboard's "Compare" sees the current state without remaking the slides on every change
  const openCompareRef = useRef(openCompare);
  openCompareRef.current = openCompare;

  const ctx = useMemo<RecapCtx | null>(() => {
    if (!model || !analysis || !heroById) return null;
    return {
      m: model, turbo: isTurbo(model), focusTime: focus?.time ?? null, focusN: focus?.n ?? null, focusKind: focus?.kind ?? null, focusUntil: focus?.until ?? null, i18n, heroOf, heroById, me, pos: analysis.pos.bySlot, posGuessed: analysis.pos.guessed,
      verdict: analysis.verdict, swings: analysis.swings, economy: analysis.economy, awards: analysis.awards,
      fights: analysis.fights, laning: analysis.laning, deaths: analysis.deaths, wards: analysis.wards, norms,
      draft, hindsight: hindsightOf, build, buildSlot, setBuildSlot: setPickedSlot, onOpenDraft: openDraft, onCompare: (slot: number) => openCompareRef.current(slot),
      patchName: patches?.find((p) => p.id === model.patchId)?.name ?? null,
      card: { site, notAffiliated: t('app.notAffiliated'), footer: t('match.meta', { id: model.id, mode: '', date: '' }).split(' · ')[0] },
    };
  }, [model, analysis, heroById, i18n, heroOf, me, draft, hindsightOf, build, buildSlot, openDraft, patches, site, t, norms, focus]);
  const slides = useSlides(ctx);
  const sections = useMemo(() => sectionsOf(slides), [slides]);
  const section = sections.some((s) => s.id === nav.section) ? nav.section : sections[0]?.id ?? 'players';
  // an unparsed match: wait for the parse instead of showing the short version
  const waiting = !!model && !model.parsed && analysable(model.gameMode, model.lobbyType) && !skipParse && parse.kind !== 'timeout' && parse.kind !== 'failed' && parse.kind !== 'unavailable';

  // analytics: the analysis counts once it is on screen — loaded, and not
  // waiting for the replay parse (an API error never gets here)
  const shownMatch = model && ctx && slides.length > 0 && !waiting ? model : null;
  useEffect(() => {
    if (!shownMatch) return;
    // lobby 7 = ranked; otherwise by game mode (1 / 22 = All Pick, 23 = Turbo)
    const mode = shownMatch.lobbyType === 7 ? 'ranked' : shownMatch.gameMode === 23 ? 'turbo' : [1, 22].includes(shownMatch.gameMode) ? 'all_pick' : 'other';
    trackOnce(`${shownMatch.id}|${shownMatch.parsed}`, 'match_analysis_loaded', {
      parsed: shownMatch.parsed, perspective: me != null ? 'player' : 'match', source: openedVia.current, mode,
    });
  }, [shownMatch]); // eslint-disable-line react-hooks/exhaustive-deps

  const searchForm = (
    <>
        {/* most players do not know a match ID: find the player, then the match */}
        <MyMatches heroById={heroById} current={id} onPick={pickMine} />
        <p className="label mt-5">{t('match.byId')}</p>
        <form onSubmit={submit} className="mt-2 flex gap-2">
          <input
            value={text}
            onChange={(e) => { setText(e.target.value); setInputError(false); }}
            placeholder={t('match.placeholder')}
            inputMode="text"
            autoComplete="off"
            aria-label={t('match.placeholder')}
            aria-invalid={inputError}
            className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-bg-2 px-3 text-[15px] text-ink placeholder:text-muted focus:border-accent focus:outline-none"
          />
          <button type="submit" className="btn btn-ghost">{t('match.go')}</button>
        </form>
        {inputError && <p className="mt-2 text-[13px] text-neg" role="alert">{t('match.badInput')}</p>}
    </>
  );
  const shown = model && ctx && !waiting ? model : null;

  return (
    <div className="mx-auto w-full min-w-0 max-w-4xl">
      {/* no match on screen yet: the search is the page */}
      {!shown && (
        <section className="panel p-4 sm:p-6">
          <h2 className="font-display text-[20px] font-bold leading-6 text-ink">{t('match.title')}</h2>
          <p className="mt-1 text-[14px] leading-5 text-muted">{t('match.lead')}</p>
          {searchForm}
        </section>
      )}

      {(load.kind === 'loading' || (id && !heroById && load.kind !== 'error')) && (
        <div className="mt-8 flex justify-center"><DiamondLoader label={t('match.loading')} /></div>
      )}
      {load.kind === 'error' && (
        <div className="notice mt-4 justify-between gap-3" role="alert">
          <span className="text-ink">{t(`match.err.${load.error}`)}</span>
          {load.error !== 'notFound' && <button type="button" onClick={() => setNonce((n) => n + 1)} className="btn btn-ghost btn-sm">{t('match.retry')}</button>}
        </div>
      )}

      {model && ctx && waiting && (
        <ParseWait since={parse.kind === 'polling' ? parse.since : null} onSkip={() => setSkipParse(true)} />
      )}

      {model && ctx && !waiting && (() => {
        const heroOfSlot = (slot: number) => heroById?.get(model.players[slot]?.heroId);
        const mySide = mePlayer ? (mePlayer.radiant ? 'radiant' as const : 'dire' as const) : null;
        const P = perspectiveOf(i18n, model, me);
        const [first, second] = P.order;
        const [score1, score2] = P.pair(model.radiantScore, model.direScore);
        const personal = reviewState?.kind === 'ready' && reviewState.review.kind === 'personal' ? reviewState.review : null;
        const toWho = () => document.getElementById('match-who')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const current = sections.find((s) => s.id === section) ?? null;
        /** The link to where the viewer is now: the tab, the section, the opened moment. */
        const viewUrl = nav.tab !== 'overview' ? shareLink(model.id, shareMe, i18n.lang, { ...nav, section }) : null;
        /** The moment opened in Analysis (from a card or a link). */
        const openedMoment = nav.tab === 'analysis' && nav.event ? summary?.events.find((e) => e.id === nav.event) ?? null : null;
        const tabCount: Record<Tab, number | null> = { overview: null, moments: summary?.feed.length || null, analysis: sections.length || null };
        return (
          <div className="mt-4">
            {/* the match: one card — the score, its state, share, whose eyes; the search folded in */}
            <section className="panel p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-[17px] font-bold leading-6 text-ink">{t('match.card', { id: model.id })}</h2>
                    <span className={`badge !text-[11px] ${model.parsed ? 'badge-pos' : ''}`}>
                      {model.parsed ? t('match.state.parsed') : parse.kind === 'polling' ? t('match.state.parsing') : t('match.state.basic')}
                    </span>
                  </div>
                  <div className="tnum mt-1 flex flex-wrap items-baseline gap-x-1.5 text-[13px] font-semibold text-ink sm:gap-x-2 sm:text-[16px]">
                    <span className={model.radiantWin === first ? 'text-pos' : 'text-muted'}>{P.label(first)}</span>
                    <span className="whitespace-nowrap font-display text-[17px] font-bold sm:text-[18px]">{score1} : {score2}</span>
                    <span className={model.radiantWin === second ? 'text-neg' : 'text-muted'}>{P.label(second)}</span>
                  </div>
                  <div className="mt-0.5 truncate text-[12px] text-muted"><b className="tnum font-semibold text-ink">{clock(model.duration)}</b> · {metaLine(ctx).replace(/^[^·]*·\s*/, '')}</div>
                </div>
                <ShareMenu compact all={slides} section={nav.tab === 'analysis' ? current?.blocks ?? null : null} matchId={model.id} shareUrl={shareUrl} viewUrl={viewUrl} viewIsMoment={!!nav.event && nav.tab === 'analysis'}
                  onShareMoment={nav.tab === 'analysis' && openedMoment ? () => setSharing({ k: openedMoment, surface: 'analysis' }) : undefined} />
              </div>

              {analysable(model.gameMode, model.lobbyType) && (
              <div id="match-who" className="mt-3 scroll-mt-28">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="label">{t('match.who')} <span className="hidden normal-case tracking-normal text-muted sm:inline">· {t('match.whoHint')}</span></h3>
                  <button type="button" role="radio" aria-checked={me == null} onClick={() => chooseMe(null)}
                    className={`btn btn-sm !min-h-[32px] ${me == null ? 'btn-accent' : 'btn-ghost'}`}>{t('match.everyone')}</button>
                </div>
                <div className="mt-1.5 flex items-center gap-[3px] sm:gap-1" role="radiogroup" aria-label={t('match.who')}>
                  {model.players.map((p) => {
                    const h: Hero | undefined = heroById?.get(p.heroId);
                    const name = h ? i18n.heroName(h) : `#${p.heroId}`;
                    return (
                      <button key={p.slot} type="button" role="radio" aria-checked={me === p.slot} onClick={() => chooseMe(p.slot)}
                        title={p.name ? `${name} · ${p.name}` : name} aria-label={name}
                        className={`aspect-square min-w-0 max-w-10 flex-1 overflow-hidden rounded-md border-b-2 ${P.ours(p.radiant) ? 'border-pos' : 'border-neg'} ${me === p.slot ? 'ring-2 ring-accent' : me == null ? '' : 'opacity-50 hover:opacity-100'} ${p.slot === 5 ? 'ml-2 sm:ml-3' : ''}`}>
                        {h && <HeroPortrait hero={h} fill />}
                      </button>
                    );
                  })}
                </div>
              </div>
              )}

              <button type="button" onClick={() => setSearchOpen((v) => !v)} aria-expanded={searchOpen}
                className="btn btn-ghost btn-sm mt-3 w-full">{searchOpen ? t('match.hideSearch') : <>{t('match.another')} <span aria-hidden="true">+</span></>}</button>
              {searchOpen && <div className="fade-up">{searchForm}</div>}
            </section>

            {!model.parsed && analysable(model.gameMode, model.lobbyType) && (
              <div className="notice mt-4 flex-col !items-start gap-2">
                <span className="text-ink">{t('match.unparsed')}</span>
                {parse.kind === 'polling' ? (
                  <span className="flex items-center gap-2 text-[13px] text-muted" aria-live="polite">
                    <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-accent" aria-hidden="true" />
                    {t('match.parsing', { n: parse.attempt })}
                  </span>
                ) : (
                  <button type="button" onClick={() => id && startParse(id)} className="btn btn-accent btn-sm">{t('match.requestParse')}</button>
                )}
                {parse.kind === 'timeout' && <span className="text-[13px] text-muted">{t('match.parseTimeout')}</span>}
                {parse.kind === 'failed' && <span className="text-[13px] text-neg">{t('match.parseFailed')}</span>}
                {parse.kind === 'unavailable' && <span className="text-[13px] text-neg" role="status">{t('match.parseUnavailable')}</span>}
              </div>
            )}

            {/* a custom game, bots, an event mode (the PvE event): not a match the analysis can read */}
            {!analysable(model.gameMode, model.lobbyType) && (
              <div className="notice mt-4 flex-col !items-start gap-1" role="status">
                <span className="font-semibold text-ink">{t('match.notPlayed.title')}</span>
                <span className="text-[13px] leading-[18px] text-muted">{t('match.notPlayed.text')}</span>
              </div>
            )}

            {/* the three views; on phones the Analysis categories ride along */}
            <div ref={barAnchor} />
            {analysable(model.gameMode, model.lobbyType) && (<>
            <div className="match-nav mt-3">
              <div className="seg w-full" role="tablist" aria-label={t('match.title')}>
                {TABS.map((tb) => (
                  <button key={tb} type="button" role="tab" aria-selected={nav.tab === tb} onClick={() => nav.tab !== tb && navigate({ tab: tb })}
                    className={`seg-btn ${nav.tab === tb ? 'is-active' : ''}`}>
                    {t(`tabs.${tb}` as StringKey)}{tabCount[tb] ? <span className="tnum ml-1 opacity-70">{tabCount[tb]}</span> : null}
                  </button>
                ))}
              </div>
              {nav.tab === 'analysis' && sections.length > 0 && (
                <div className="mt-2 md:hidden"><SectionChips sections={sections} current={section} onPick={(sc) => sc !== section && navigate({ section: sc })} /></div>
              )}
            </div>

            <div key={nav.tab} className="tab-in mt-4 grid grid-cols-[minmax(0,1fr)] gap-4">
              {nav.tab === 'overview' && summary && (
                <>
                  <MatchResult m={model} me={me} heroOf={heroOfSlot} turbo={ctx.turbo} />
                  <SummaryBlock overview={summary.overview} mySide={mySide} />
                  <section className="panel p-4 sm:p-6" aria-labelledby="yours-title">
                    <h2 id="yours-title" className="label mb-2">{t('summary.yours')}</h2>
                    {reviewState && mePlayer ? (
                      <MatchReviewCard embedded state={reviewState} hero={heroById?.get(mePlayer.heroId)} playerName={mePlayer.name}
                        verdict={personal ? performanceVerdict(personal) : undefined}
                        evidence={personal ? evidenceFor(personal, mePlayer.slot, summary.events) : undefined}
                        moments={summary.events} onOpenMoment={(k, rank) => openMoment(k, { surface: 'review', rank })}
                        feedbackKey={`${model.id}|${mePlayer.slot}`}
                        action={personal?.improve && mePlayer.accountId != null
                          ? <TrackFocusButton review={personal} accountId={mePlayer.accountId} gameMode={model.gameMode} matchId={model.id} heroById={heroById} />
                          : undefined} />
                    ) : (
                      <div className="rounded-[14px] border border-dashed border-line-2 p-4">
                        <div className="text-[14px] font-semibold text-ink">{t('summary.whoTitle')}</div>
                        <p className="mt-1 text-[13px] leading-[18px] text-muted">{t('summary.whoText')}</p>
                        <button type="button" onClick={toWho} className="btn btn-accent btn-sm mt-3">{t('summary.whoButton')}</button>
                      </div>
                    )}
                  </section>
                  <TopMoments m={model} moments={summary.moments} heroOf={heroOfSlot} mySide={mySide} me={mePlayer?.slot ?? null}
                    feedCount={summary.feed.length} onOpenMoment={(k, rank) => openMoment(k, { surface: 'summary', rank })}
                    onAll={() => navigate({ tab: 'moments' })} />
                  <MatchMapSection m={model} moments={summary.events} heroOf={heroOfSlot} me={mePlayer?.slot ?? null}
                    onOpenMoment={(k) => openMoment(k, { surface: 'map', rank: 0 })} />
                </>
              )}

              {nav.tab === 'moments' && summary && shared && (
                <SharedMoment found={shared} parsed={model.parsed || summary.events.length > 0} heroOf={heroOfSlot}
                  onOpen={(k) => openMoment(k, { surface: 'shared', rank: 1 })}
                  onShare={(k) => setSharing({ k, surface: 'shared' })}
                  onHide={() => navigate({ tab: 'moments' })}
                  onMatch={() => navigate({ tab: 'overview' }, 'top')} />
              )}
              {nav.tab === 'moments' && summary && (
                // unparsed: no events — said so instead of an empty feed
                model.parsed || summary.events.length > 0 ? (
                  <KeyMomentsFeed feed={summary.feed} events={summary.events} mine={mePlayer ? mineOf(summary.events, mePlayer.slot) : null} parsed={model.parsed}
                    heroOf={heroOfSlot} mySide={mySide} me={mePlayer?.slot ?? null} ui={feedUi} onUi={setFeedUi}
                    onOpen={(k, rank, filter) => openMoment(k, { surface: 'feed', rank, filter })} onPickMe={toWho}
                    onShare={(k) => setSharing({ k, surface: 'moments' })} highlight={shared && shared.status !== 'missing' ? shared.moment.id : null} />
                ) : <p className="notice">{t('summary.noMomentsData')}</p>
              )}

              {nav.tab === 'analysis' && (
                <MatchAnalysis sections={sections} current={section} onPick={(sc) => sc !== section && navigate({ section: sc })}
                  players={{
                    compare: cmpState != null,
                    onMode: (compare) => (compare ? openCompare() : navigate({ cmp: null })),
                    node: cmpState && analysis && summary ? (
                      <PlayerCompare m={model} me={me} heroOf={heroOfSlot} pos={analysis.pos.bySlot} posGuessed={analysis.pos.guessed} events={summary.events}
                        components={itemIx?.components} itemName={(k) => itemIx?.names.get(k) ?? k.replace(/_/g, ' ')}
                        state={cmpState} onChange={setCompare} onOpenMoment={(k) => openMoment(k)} />
                    ) : null,
                  }} />
              )}
            </div>
            </>)}
            {sharing && (
              <ShareMomentDialog key={sharing.k.id} moment={sharing.k} surface={sharing.surface} matchId={model.id}
                url={momentLink(window.location.origin, i18n.lang, model.id, sharing.k.id)}
                card={momentCard(sharing.k, model, i18n, heroOfSlot, ctx.card)}
                onClose={() => setSharing(null)} />
            )}
          </div>
        );
      })()}
    </div>
  );
}
