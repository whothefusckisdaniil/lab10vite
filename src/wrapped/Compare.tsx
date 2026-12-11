import { useEffect, useRef, useState } from 'react';
import type { Hero } from '../types';
import { trackEvent } from '../analytics';
import { searchPlayers, type SearchHit } from '../player/api';
import { parsePlayerInput } from '../player/parseId';
import { loadWrappedYear, type WrappedData } from './api';
import { buildStory, type Story } from './story';
import { compareYears, duelCandidates, type CompareId, type Duel } from './duel';
import { CountUp, d, HeroArt } from './slides';
import { celebrate } from './fx';
import { renderDuelCard } from './slideCard';
import type { Fmt, WrappedKey } from './strings';

/**
 * "Compare with a friend": pick someone (a teammate of the year, your own
 * year when this one is someone else's, or any player), load their year the
 * usual way, then the duel — row by row, a score, a card to share.
 */

type State =
  | { kind: 'pick' }
  | { kind: 'loading'; name: string | null; share: number; queue: number | null }
  | { kind: 'error'; message: WrappedKey }
  | { kind: 'duel'; other: Story; duel: Duel };

export function formatRow(fmt: Fmt, id: CompareId, v: number | null): string {
  if (v == null) return '—';
  switch (id) {
    case 'winrate': return `${fmt.pct(v)}%`;
    case 'kda': return fmt.pct(v, 2);
    case 'hours': case 'gpm': case 'heroDamage': return fmt.int(Math.round(v));
    default: return fmt.int(v);
  }
}

export function Compare({ fmt, story, heroById, meId, sound, link, onClose }: {
  fmt: Fmt; story: Story; heroById: Map<number, Hero>; meId: number | null; sound: number; link: string; onClose: () => void;
}) {
  const a = story.sources.all;
  const [state, setState] = useState<State>({ kind: 'pick' });
  const [text, setText] = useState('');
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = useRef<AbortController | null>(null);
  useEffect(() => () => run.current?.abort(), []);

  const pick = async (id: number, name: string | null) => {
    if (id === a.player.accountId) { setNote(fmt.t('cmp.same')); return; }
    run.current?.abort();
    const ctl = new AbortController();
    run.current = ctl;
    setState({ kind: 'loading', name, share: 0, queue: null });
    try {
      const year = await loadWrappedYear({
        accountId: id, year: a.stats.year ?? new Date().getFullYear(), timeZone: a.stats.timeZone, signal: ctl.signal,
        onHistory: (e) => setState((s) => (s.kind === 'loading' ? (e.kind === 'queue' ? { ...s, queue: e.position } : { ...s, queue: null, share: e.share }) : s)),
      });
      if (ctl.signal.aborted) return;
      if (year.all.player.hidden) { setState({ kind: 'error', message: 'cmp.hidden' }); return; }
      if (!year.all.stats.totals.matches) { setState({ kind: 'error', message: 'cmp.empty' }); return; }
      const other = buildStory(year, heroById);
      const duel = compareYears(a, story.badges, year.all, other.badges);
      setState({ kind: 'duel', other, duel });
      trackEvent('wrapped_compared', { result: duel.winner === 'tie' ? 'draw' : duel.winner === 'a' ? 'win' : 'loss' });
    } catch {
      if (!ctl.signal.aborted) setState({ kind: 'error', message: 'cmp.failed' });
    }
  };

  const search = async () => {
    setNote(null);
    setHits(null);
    const p = parsePlayerInput(text);
    if (p.kind === 'id') { void pick(p.id, null); return; }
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

  const people = duelCandidates(a);
  const offerMe = meId != null && meId !== a.player.accountId;

  return (
    <div className="wr-cmp" role="dialog" aria-modal="true" aria-label={fmt.t('cmp.kicker')} data-nav="ignore">
      <div className="wr-bar">
        <span className="wr-kicker">{fmt.t('cmp.kicker')}</span>
        <button type="button" className="wr-icon" onClick={onClose} aria-label={fmt.t('cmp.close')} title={fmt.t('cmp.close')}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
      <div className="wr-cmp-body">
        {state.kind === 'pick' && (
          <div className="wr-cmp-pick">
            <h2 className="wr-title wr-a">{fmt.t('cmp.pick')}</h2>
            {offerMe && (
              <button type="button" className="wr-hit wr-a gold" onClick={() => void pick(meId!, null)}>
                <span className="ph">★</span><span style={{ flex: 1, textAlign: 'left' }}>{fmt.t('cmp.me')}</span>
              </button>
            )}
            {people.length > 0 && <div className="wr-label wr-a">{fmt.t('cmp.people')}</div>}
            {people.map((p) => (
              <button key={p.accountId} type="button" className="wr-hit wr-a" onClick={() => void pick(p.accountId, p.name)}>
                {p.avatar ? <img src={p.avatar} alt="" /> : <span className="ph" />}
                <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                  <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name ?? fmt.t('rivals.noName')}</div>
                  <div className="wr-note">{fmt.t(`cmp.why.${p.why}`)}</div>
                </span>
              </button>
            ))}
            <form className="wr-a" style={{ display: 'flex', flexDirection: 'column', gap: 8 }} onSubmit={(e) => { e.preventDefault(); void search(); }}>
              <label className="wr-label" htmlFor="wr-cmp-player">{fmt.t('cmp.search')}</label>
              <div className="wr-field">
                <input id="wr-cmp-player" className="wr-input" value={text} onChange={(e) => setText(e.target.value)} placeholder={fmt.t('entry.placeholder')} autoComplete="off" spellCheck={false} inputMode="search" />
                <button type="submit" className="wr-btn gold" disabled={!text.trim() || busy}>{busy ? fmt.t('entry.searching') : fmt.t('entry.go')}</button>
              </div>
              {note && <p className="wr-note" role="status">{note}</p>}
              {hits?.map((h) => (
                <button key={h.id} type="button" className="wr-hit" onClick={() => void pick(h.id, h.name)}>
                  {h.avatar ? <img src={h.avatar} alt="" /> : <span className="ph" />}
                  <span style={{ minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'left' }}>{h.name}</span>
                </button>
              ))}
            </form>
          </div>
        )}

        {state.kind === 'loading' && (
          <div className="wr-cmp-wait wr-center">
            <div className="wr-title">{state.name ?? fmt.t('cmp.anon')}</div>
            <p className="wr-sub">{state.queue != null ? fmt.t('cmp.queue', { n: state.queue }) : fmt.t('cmp.loading')}</p>
            <div className="wr-load-bar"><span style={{ width: `${Math.round(8 + 88 * state.share)}%` }} /></div>
          </div>
        )}

        {state.kind === 'error' && (
          <div className="wr-cmp-wait wr-center">
            <p className="wr-sub">{fmt.t(state.message)}</p>
            <button type="button" className="wr-btn gold" onClick={() => setState({ kind: 'pick' })}>{fmt.t('cmp.other')}</button>
          </div>
        )}

        {state.kind === 'duel' && (
          <DuelView fmt={fmt} a={a} aHero={story.mainHero} b={state.other.sources.all} bHero={state.other.mainHero} duel={state.duel} sound={sound} link={link}
            onOther={() => setState({ kind: 'pick' })} />
        )}
      </div>
    </div>
  );
}

const nameOf = (fmt: Fmt, d: WrappedData) => d.player.name || fmt.t('cmp.anon');

function DuelView({ fmt, a, aHero, b, bHero, duel, sound, link, onOther }: {
  fmt: Fmt; a: WrappedData; aHero: Hero | null; b: WrappedData; bHero: Hero | null; duel: Duel; sound: number; link: string; onOther: () => void;
}) {
  const [sharing, setSharing] = useState<'busy' | 'saved' | 'failed' | null>(null);
  const winnerName = duel.winner === 'a' ? nameOf(fmt, a) : nameOf(fmt, b);
  const verdict = duel.winner === 'tie'
    ? fmt.t('cmp.draw', { a: duel.score.a, b: duel.score.b })
    : fmt.t('cmp.win', { name: winnerName, a: Math.max(duel.score.a, duel.score.b), b: Math.min(duel.score.a, duel.score.b) });

  const share = async () => {
    setSharing('busy');
    try {
      const blob = await renderDuelCard({
        fmt, year: a.stats.year ?? new Date().getFullYear(), duel,
        a: { name: nameOf(fmt, a), hero: aHero }, b: { name: nameOf(fmt, b), hero: bHero }, verdict,
        rows: duel.rows.map((r) => ({ label: fmt.t(`cmp.row.${r.id}`), a: formatRow(fmt, r.id, r.a), b: formatRow(fmt, r.id, r.b), better: r.better })),
      });
      const file = new File([blob], `lastpick-duel-${a.stats.year ?? ''}.png`, { type: 'image/png' });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
        await nav.share({ files: [file], text: verdict, url: link });
        setSharing(null);
      } else {
        const el = document.createElement('a');
        el.href = URL.createObjectURL(blob);
        el.download = file.name;
        document.body.appendChild(el);
        el.click();
        el.remove();
        window.setTimeout(() => URL.revokeObjectURL(el.href), 4000);
        await navigator.clipboard?.writeText(link).catch(() => undefined);
        setSharing('saved');
      }
      trackEvent('wrapped_shared', { kind: 'slide', format: 'story' });
    } catch (e) {
      setSharing((e as DOMException)?.name === 'AbortError' ? null : 'failed');
    }
  };

  return (
    <div className="wr-duel">
      <div className="wr-duel-head">
        <div className="side wr-pop" style={d(100)}>
          <HeroArt hero={aHero ?? undefined} size="md" alt={aHero?.name} />
          <div className="nm">{nameOf(fmt, a)}</div>
          <div className="wr-note">{aHero?.name ?? ''}</div>
        </div>
        <div className="vs wr-pop" style={d(300)}>{fmt.t('cmp.vs')}</div>
        <div className="side wr-pop" style={d(200)}>
          <HeroArt hero={bHero ?? undefined} size="md" alt={bHero?.name} />
          <div className="nm">{nameOf(fmt, b)}</div>
          <div className="wr-note">{bHero?.name ?? ''}</div>
        </div>
      </div>
      <div className="wr-big wr-duel-score">
        <CountUp value={duel.score.a} format={(n) => fmt.int(Math.round(n))} delay={500} duration={1200} instant={false} />
        <span className="colon">:</span>
        <CountUp value={duel.score.b} format={(n) => fmt.int(Math.round(n))} delay={500} duration={1500} instant={false} onLand={() => celebrate(sound)} />
      </div>
      <p className="wr-sub wr-a" style={d(1900)}>{verdict}</p>
      <div className="wr-duel-rows">
        {duel.rows.map((r, i) => (
          <div key={r.id} className={`row wr-a ${r.better ?? 'none'}`} style={d(600 + i * 90)}>
            <span className="v a">{formatRow(fmt, r.id, r.a)}</span>
            <span className="lb">{fmt.t(`cmp.row.${r.id}`)}</span>
            <span className="v b">{formatRow(fmt, r.id, r.b)}</span>
          </div>
        ))}
      </div>
      <p className="wr-note">{fmt.t('cmp.note')}</p>
      <div className="wr-actions">
        <button type="button" className="wr-btn gold" onClick={() => void share()} disabled={sharing === 'busy'}>{sharing === 'busy' ? fmt.t('legacy.working') : fmt.t('cmp.share')}</button>
        <button type="button" className="wr-btn" onClick={onOther}>{fmt.t('cmp.other')}</button>
      </div>
      {sharing === 'saved' || sharing === 'failed' ? <p className="wr-note" role="status" style={{ color: 'var(--wr-gold)' }}>{fmt.t(sharing === 'saved' ? 'share.saved' : 'legacy.failed')}</p> : null}
    </div>
  );
}
