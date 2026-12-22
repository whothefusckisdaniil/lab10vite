import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../../../i18n';
import type { StringKey } from '../../../i18n/strings';
import { trackEvent } from '../../../analytics';
import type { MatchModel } from '../../../match/model';
import type { KeyMoment } from '../../../match/summary';
import type { Hero } from '../../../types';
import {
  DEFAULT_LAYERS, MAP_LAYERS, RECENT, TRAIL_GAP, TRAIL_RECENT, heroTrack, laningHeat, trailAt, mapData, mapView, momentOf, nextStop, prevStop, stops, timelineMarks, visionShare, wardRadius,
  type MapBuilding, type MapEvent, type MapKill, type TrackPoint, type MapLayer, type MapMode, type MapPoint, type TimelineMark,
} from '../../../match/map';
import { HeroPortrait, localPortraitUrl } from '../../HeroPortrait';
import { perspective, perspectiveOf, type Persp } from '../side';
import { clock } from '../momentText';
import { MapBackdrop } from './MapBase';
import { CONTROL_WINDOW, controlGrid, controlHeat, controlShare, observerCells, type ControlGrid } from '../../../match/map/control';

type Side = 'both' | 'radiant' | 'dire';
const S = 100;
/** Game seconds per real second at 1×. */
const RATE = 20;
const SPEEDS = [1, 2, 4] as const;
const MAX_ZOOM = 5;

/** Whose eyes: a chosen player's team green (else Radiant), for every part of the map. */
const PerspCtx = createContext<Persp | null>(null);
function usePersp(): Persp {
  const i18n = useI18n();
  return useContext(PerspCtx) ?? perspective(i18n, null);
}
const sideColor = (P: Persp, radiant: boolean) => (P.ours(radiant) ? 'var(--color-pos)' : 'var(--color-neg)');
const px = (p: MapPoint) => ({ x: p.x * S, y: (1 - p.y) * S });

/**
 * Interactive Match Map: the match's events on a schematic map, with a
 * timeline to scrub or play. Loaded on demand (MatchMapSection).
 */
export default function MatchMap({ m, moments, heroOf, me, onOpenMoment }: {
  m: MatchModel;
  moments: KeyMoment[];
  heroOf: (slot: number) => Hero | undefined;
  me: number | null;
  onOpenMoment: (k: KeyMoment) => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const d = useMemo(() => mapData(m), [m]);
  const [layers, setLayers] = useState<Set<MapLayer>>(() => new Set(DEFAULT_LAYERS));
  const [side, setSide] = useState<Side>('both');
  const [mode, setMode] = useState<MapMode>('time');
  // a player or a side: picking one clears the other
  const [player, setPlayer] = useState<number | null>(null);
  // the chosen hero's trail: on by default once a hero is picked
  const [showTrack, setShowTrack] = useState(true);
  const marks = useMemo(() => timelineMarks(d, layers, side, player), [d, layers, side, player]);
  const stopList = useMemo(() => stops(marks), [marks]);
  const [time, setTime] = useState(() => stops(timelineMarks(d, new Set(MAP_LAYERS), 'both'))[0] ?? 0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [sel, setSel] = useState<string | null>(null);
  const track = useMemo(() => (player == null ? [] : heroTrack(d, player)), [d, player]);
  const heat = useMemo(() => (player == null ? [] : laningHeat(m.players[player]?.lanePos)), [m, player]);
  const trail = trailAt(track, time, mode);
  const tracking = player != null && showTrack;
  // map control: observer vision seconds per cell — the last 5 minutes by time, the whole match otherwise
  const obsCells = useMemo(() => observerCells(d), [d]);
  const ctlOn = layers.has('control');
  const ctlFrom = mode === 'history' ? d.from : Math.max(d.from, Math.floor(time) - CONTROL_WINDOW);
  const ctlTo = mode === 'history' ? d.to : Math.floor(time);
  const control = useMemo(() => (ctlOn ? controlGrid(d, ctlFrom, ctlTo, obsCells) : null), [ctlOn, d, ctlFrom, ctlTo, obsCells]);
  const view = useMemo(() => mapView(d, time, mode, layers, side, player), [d, time, mode, layers, side, player]);

  const byId = useMemo(() => {
    const all: MapEvent[] = [...d.kills, ...d.fights, ...d.wards, ...d.buildings, ...d.roshans];
    return new Map(all.map((e) => [e.id, e]));
  }, [d]);
  const selected = sel ? byId.get(sel) ?? null : null;

  // playback: the timeline runs RATE × speed game seconds a second, and stops at the end
  const endRef = useRef(d.to);
  endRef.current = d.to;
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let raf = requestAnimationFrame(function step(now) {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      setTime((x) => Math.min(endRef.current, x + dt * RATE * speed));
      raf = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(raf);
  }, [playing, speed]);
  useEffect(() => { if (playing && time >= d.to) setPlaying(false); }, [playing, time, d.to]);

  const goTo = (x: number) => { setMode('time'); setTime(Math.max(d.from, Math.min(d.to, x))); };
  const open = (e: MapEvent, from: 'map' | 'timeline') => {
    setSel(e.id);
    trackEvent('match_map_event_opened', { kind: e.kind, from });
    if (from === 'timeline' && e.time != null) { setPlaying(false); goTo(e.kind === 'fight' ? e.peak : e.time); }
  };
  const pick = (slot: number | null) => {
    setPlayer(slot);
    setSel(null);
    if (slot != null) { setSide('both'); trackEvent('match_map_player_picked', { own: slot === me }); }
  };
  const toggle = (l: MapLayer) => setLayers((s) => { const n = new Set(s); if (n.has(l)) n.delete(l); else n.add(l); return n; });
  const P = useMemo(() => perspectiveOf(i18n, m, me), [i18n, m, me]);
  const team = P.label;
  const heroLabel = (slot: number) => { const h = heroOf(slot); return h ? i18n.heroName(h) : `#${m.players[slot]?.heroId ?? '?'}`; };

  return (
    <PerspCtx.Provider value={P}>
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('mm.layers')}>
          {MAP_LAYERS.map((l) => (
            <button key={l} type="button" aria-pressed={layers.has(l)} onClick={() => toggle(l)}
              className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-lg border px-2 text-[12px] font-semibold sm:min-h-[32px] sm:px-2.5 transition-colors ${layers.has(l) ? 'border-accent/70 bg-accent/10 text-ink' : 'border-line-2 text-muted hover:text-ink'}`}>
              <LayerGlyph l={l} />{t(`mm.layer.${l}` as StringKey)}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="seg seg-sm" role="radiogroup" aria-label={t('mm.side')}>
          {(['both' as const, ...P.order.map((r) => (r ? 'radiant' as const : 'dire' as const))]).map((x) => (
            <button key={x} type="button" role="radio" aria-checked={side === x && player == null} onClick={() => { setSide(x); setPlayer(null); }} className={`seg-btn ${side === x && player == null ? 'is-active' : ''}`}>
              {x === 'both' ? t('mm.side.both') : team(x === 'radiant')}
            </button>
          ))}
        </div>
        <div className="seg seg-sm" role="radiogroup" aria-label={t('mm.mode')}>
          {(['time', 'history'] as const).map((x) => (
            <button key={x} type="button" role="radio" aria-checked={mode === x} onClick={() => { setMode(x); if (x === 'history') setPlaying(false); }} className={`seg-btn ${mode === x ? 'is-active' : ''}`}>
              {t(`mm.mode.${x}`)}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={t('mm.player')}>
        <span className="mr-0.5 text-[12px] font-semibold text-muted">{t('mm.player')}</span>
        <button type="button" role="radio" aria-checked={player == null} onClick={() => pick(null)}
          className={`min-h-[32px] rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${player == null ? 'border-accent bg-accent/10 text-ink' : 'border-line-2 text-muted hover:text-ink'}`}>{t('mm.player.all')}</button>
        {P.order.map((radiant) => (
          <span key={String(radiant)} className="flex gap-1">
            {m.players.filter((p) => p.radiant === radiant).map((p) => {
              const h = heroOf(p.slot);
              const on = player === p.slot;
              return (
                <button key={p.slot} type="button" role="radio" aria-checked={on} onClick={() => pick(on ? null : p.slot)}
                  aria-label={t('mm.player.pick', { hero: heroLabel(p.slot) })} title={`${heroLabel(p.slot)}${me === p.slot ? ` · ${t('match.you')}` : ''}`}
                  className={`relative h-8 w-8 overflow-hidden rounded-lg border-2 transition-[opacity,border-color] ${on ? 'border-accent' : P.ours(radiant) ? 'border-pos/40' : 'border-neg/40'} ${player != null && !on ? 'opacity-45 hover:opacity-100' : ''}`}>
                  {h ? <HeroPortrait hero={h} fill /> : <span className="text-[10px] text-muted">#{p.heroId}</span>}
                  {me === p.slot && <span className="absolute bottom-0 right-0 h-2 w-2 rounded-full border border-bg bg-accent" aria-hidden="true" />}
                </button>
              );
            })}
          </span>
        ))}
        {player != null && (
          <button type="button" aria-pressed={showTrack} onClick={() => setShowTrack((x) => !x)}
            className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${showTrack ? 'border-accent/70 bg-accent/10 text-ink' : 'border-line-2 text-muted hover:text-ink'}`}>
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M1.5 10 4.5 6 7.5 7.5 10.5 2" fill="none" stroke="var(--color-accent)" strokeWidth="1.4" strokeDasharray="2 1.3" strokeLinecap="round" /><circle cx="10.5" cy="2" r="1.4" fill="var(--color-accent)" /></svg>
            {t('mm.track')}
          </button>
        )}
      </div>

      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_260px]">
        <div className="min-w-0">
          <ZoomableMap label={t('mm.map', { t: clock(mode === 'history' ? d.to : time) })} zoomIn={t('mm.zoomIn')} zoomOut={t('mm.zoomOut')} reset={t('mm.reset')}
            overlay={mode === 'time' && layers.has('kills') ? (
              <KillFeed kills={marks.filter((x): x is MapKill => x.kind === 'kill' && x.time <= time && x.time > time - Math.max(RECENT, 3 * RATE * (playing ? speed : 1)))}
                heroOf={heroOf} heroLabel={heroLabel} onOpen={(x) => open(x, 'map')} sel={sel} />
            ) : null}>
            {(k) => (
              <>
                <MapBackdrop patchId={m.patchId} size={S} />
                {control && <ControlLayer g={control} history={mode === 'history'} />}
                {layers.has('vision') && view.wards.map((w) => {
                  const p = px(w.at);
                  const on = sel === w.id;
                  // observers: what they see; sentries: their true sight (dashed). Faint when the whole match is shown at once
                  return w.kind === 'obs'
                    ? <circle key={`v-${w.id}`} cx={p.x} cy={p.y} r={wardRadius('obs') * S} fill={sideColor(P, w.radiant)} fillOpacity={on ? 0.2 : mode === 'history' ? 0.035 : 0.09}
                        stroke={sideColor(P, w.radiant)} strokeOpacity={on ? 0.9 : mode === 'history' ? 0.12 : 0.35} strokeWidth={0.25 / Math.sqrt(k)} pointerEvents="none" />
                    : <circle key={`v-${w.id}`} cx={p.x} cy={p.y} r={wardRadius('sen') * S} fill="var(--color-ally)" fillOpacity={on ? 0.1 : 0}
                        stroke="var(--color-ally)" strokeOpacity={on ? 0.9 : mode === 'history' ? 0.15 : 0.45} strokeWidth={0.25 / Math.sqrt(k)} strokeDasharray={`${0.9 / k} ${0.7 / k}`} pointerEvents="none" />;
                })}
                {tracking && (mode === 'history' || time <= 600) && heat.map((c, i) => (
                  // where the hero spent the laning stage (one cell = 128 game units)
                  <rect key={`h-${i}`} x={c.x * S - S / 256} y={(1 - c.y) * S - S / 256} width={S / 128} height={S / 128} fill="var(--color-accent)" fillOpacity={0.12 + 0.55 * c.w} pointerEvents="none" />
                ))}
                {view.buildings.map((b) => <BuildingMark key={b.id} b={b} k={k} now={mode === 'history' ? d.to : time} history={mode === 'history'} selected={sel === b.id}
                  title={`${buildingName(b, t)} · ${team(b.radiant)}${b.time != null ? ` · ${clock(b.time)}` : ''}`} onOpen={() => open(b, 'map')} />)}
                {view.wards.map((w) => {
                  const p = px(w.at);
                  const r = 1.5 / Math.sqrt(k);
                  return (
                    <g key={w.id} className="cursor-pointer" onClick={() => open(w, 'map')} opacity={mode === 'history' && w.killedBy != null ? 0.55 : 1}>
                      <title>{`${t(w.kind === 'obs' ? 'mm.k.obs' : 'mm.k.sen')} · ${heroLabel(w.slot)} · ${clock(w.time)}`}</title>
                      <circle cx={p.x} cy={p.y} r={r * 1.9} fill="transparent" />
                      <path d={`M${p.x - r * 1.25},${p.y}Q${p.x},${p.y - r * 1.15} ${p.x + r * 1.25},${p.y}Q${p.x},${p.y + r * 1.15} ${p.x - r * 1.25},${p.y}Z`}
                        fill={w.kind === 'obs' ? sideColor(P, w.radiant) : 'var(--color-bg-2)'} stroke={sel === w.id ? 'var(--color-accent)' : sideColor(P, w.radiant)} strokeWidth={0.32 / Math.sqrt(k)} />
                      <circle cx={p.x} cy={p.y} r={r * 0.42} fill={w.kind === 'obs' ? 'var(--color-bg)' : 'var(--color-ally)'} />
                      {me === w.slot && <circle cx={p.x} cy={p.y} r={r * 1.7} fill="none" stroke="var(--color-accent)" strokeWidth={0.25 / Math.sqrt(k)} />}
                    </g>
                  );
                })}
                {view.fights.map((f) => {
                  const color = f.winner ? sideColor(P, f.winner === 'radiant') : 'var(--color-muted)';
                  const a = f.winner === 'dire' ? f.radiantDeaths : f.direDeaths;
                  const b = f.winner === 'dire' ? f.direDeaths : f.radiantDeaths;
                  // one circle per place the fight ran in; the score on the biggest, a join line between them
                  const centres = f.areas.map((ar) => px(ar.at));
                  return (
                    <g key={f.id} className="cursor-pointer" onClick={() => open(f, 'map')}>
                      <title>{`${t('mm.k.fight')} · ${clock(f.time)} · ${a}:${b}`}</title>
                      {centres.slice(1).map((c, i) => (
                        <line key={`j-${i}`} x1={centres[0].x} y1={centres[0].y} x2={c.x} y2={c.y} stroke={color} strokeOpacity="0.35" strokeWidth={0.3 / Math.sqrt(k)} strokeDasharray={`${0.6 / k} ${1.2 / k}`} pointerEvents="none" />
                      ))}
                      {f.areas.map((ar, i) => (
                        <circle key={i} cx={centres[i].x} cy={centres[i].y} r={ar.r * S} fill={color} fillOpacity="0.08" stroke={sel === f.id ? 'var(--color-accent)' : color} strokeWidth={0.45 / Math.sqrt(k)} strokeDasharray={`${1.4 / k} ${1 / k}`} />
                      ))}
                      <g transform={`translate(${centres[0].x},${centres[0].y - f.areas[0].r * S}) scale(${1 / Math.sqrt(k)})`}>
                        <rect x="-4" y="-2.3" width="8" height="4.6" rx="2.3" fill="var(--color-bg)" stroke={color} strokeWidth="0.35" />
                        <text x="0" y="1.15" textAnchor="middle" fontSize="3.1" fontWeight="700" fill="var(--color-ink)">{a}:{b}</text>
                      </g>
                    </g>
                  );
                })}
                {view.kills.map((x) => {
                  const p = px(x.at!);
                  const h = heroOf(x.slot);
                  const r = 2.3 / Math.sqrt(k);
                  const age = mode === 'history' ? 0 : Math.max(0, time - x.time) / RECENT;
                  return (
                    <g key={x.id} className="cursor-pointer" onClick={() => open(x, 'map')} opacity={1 - age * 0.55}>
                      <title>{`${x.killers.length ? t('mm.kill.feed', { killer: x.killers.map(heroLabel).join(' + '), hero: heroLabel(x.slot) }) : t('mm.kill.title', { hero: heroLabel(x.slot) })} · ${clock(x.time)}`}</title>
                      {/* appears with a short burst (once, when it comes onto the map) */}
                      {mode === 'time' && <circle className="mm-burst" cx={p.x} cy={p.y} r={r * 1.4} fill="none" stroke="var(--color-neg)" strokeWidth={0.5 / Math.sqrt(k)} />}
                      <g className={mode === 'time' ? 'mm-pop' : undefined}>
                      <circle cx={p.x} cy={p.y} r={r + 0.5 / Math.sqrt(k)} fill={sel === x.id ? 'var(--color-accent)' : sideColor(P, x.radiant)} />
                      {h ? <image href={localPortraitUrl(h)} x={p.x - r} y={p.y - r} width={r * 2} height={r * 2} preserveAspectRatio="xMidYMid slice" clipPath="url(#mm-round)" />
                        : <circle cx={p.x} cy={p.y} r={r} fill="var(--color-surface-2)" />}
                      <g transform={`translate(${p.x + r * 0.8},${p.y + r * 0.8}) scale(${1 / Math.sqrt(k)})`}>
                        <circle r="1.25" fill="var(--color-neg)" stroke="var(--color-bg)" strokeWidth="0.3" />
                        <path d="M-0.55,-0.55L0.55,0.55M0.55,-0.55L-0.55,0.55" stroke="var(--color-bg)" strokeWidth="0.38" strokeLinecap="round" />
                      </g>
                      </g>
                    </g>
                  );
                })}
                {tracking && <Trail points={trail.points} last={trail.last} lines={trail.lines} now={time} k={k} t={t} />}
                <defs><clipPath id="mm-round" clipPathUnits="objectBoundingBox"><circle cx="0.5" cy="0.5" r="0.5" /></clipPath></defs>
              </>
            )}
          </ZoomableMap>
          <div className="mx-auto mt-2 grid w-full gap-2" style={{ maxWidth: 'min(620px, max(300px, calc(100svh - 330px)))' }}>
          <Timeline d={d} marks={marks} time={time} mode={mode} sel={sel} team={team}
            onScrub={(x) => { setPlaying(false); goTo(x); }} onOpen={(e) => open(e, 'timeline')} />
          <div className="flex flex-wrap items-center gap-2">
            <IconButton label={t('mm.prev')} disabled={prevStop(stopList, time) == null} onClick={() => { const x = prevStop(stopList, time); if (x != null) { setPlaying(false); goTo(x); } }}>
              <path d="M6 5v14M19 5 9 12l10 7z" />
            </IconButton>
            <IconButton label={playing ? t('mm.pause') : t('mm.play')} accent onClick={() => {
              if (playing) { setPlaying(false); return; }
              if (mode === 'history') setMode('time');
              if (time >= d.to) setTime(d.from);
              setPlaying(true);
            }}>
              {playing ? <path d="M8 5v14M16 5v14" /> : <path d="M7 4.5v15l12-7.5z" />}
            </IconButton>
            <IconButton label={t('mm.next')} disabled={nextStop(stopList, time) == null} onClick={() => { const x = nextStop(stopList, time); if (x != null) { setPlaying(false); goTo(x); } }}>
              <path d="M18 5v14M5 5l10 7-10 7z" />
            </IconButton>
            <button type="button" onClick={() => setSpeed((s) => SPEEDS[(SPEEDS.indexOf(s) + 1) % SPEEDS.length])} aria-label={`${t('mm.speed')}: ${speed}×`}
              className="tnum min-h-[36px] min-w-[44px] rounded-lg border border-line-2 px-2 text-[13px] font-semibold text-ink hover:border-accent">{speed}×</button>
            <span className="tnum ml-auto text-[13px] text-muted" aria-live="off"><span className="font-semibold text-ink">{clock(mode === 'history' ? d.to : time)}</span> / {clock(d.to)}</span>
          </div>
          {layers.has('vision') && <VisionStrip d={d} time={time} mode={mode} team={team} />}
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted" aria-hidden="true">
            <span className="text-pos">■ {team(P.order[0])}</span><span className="text-neg">■ {team(P.order[1])}</span>
            <span>{t('mm.legend.dead')}</span><span>⊠ {t('mm.legend.fallen')}</span>
            {layers.has('vision') && <span>◯ {t('mm.legend.vision')}</span>}
            {ctlOn && <span>▦ {t(P.mine != null ? 'mm.legend.control.us' : 'mm.legend.control')}</span>}
          </div>
          {view.kills.length + view.fights.length + view.wards.length === 0 && !layers.has('buildings') && (
            <p className="mt-2 text-[12px] text-muted">{t('mm.empty')}</p>
          )}
          </div>
        </div>
        <div className="min-w-0">
          {selected
            ? <EventCard e={selected} d={d} m={m} now={mode === 'history' ? d.to : time} moment={momentOf(selected, moments, d)} heroOf={heroOf} heroLabel={heroLabel} team={team}
                onClose={() => setSel(null)} onJump={(x) => { setPlaying(false); goTo(x); }} onOpenMoment={onOpenMoment} />
            : player != null
              ? <PlayerPanel d={d} m={m} slot={player} hero={heroOf(player)} name={heroLabel(player)} time={mode === 'history' ? d.to : time}
                  track={showTrack ? { points: track.length, last: trail.last, heat: heat.length > 0, all: mode === 'history' } : null} />
              : <StatusPanel d={d} time={mode === 'history' ? d.to : time} team={team} heroLabel={heroLabel} control={control ? { g: control, history: mode === 'history' } : null} />}
        </div>
      </div>

      <p className="text-[11px] leading-[15px] text-muted">{t('mm.note')}</p>
    </div>
    </PerspCtx.Provider>
  );
}

function IconButton({ label, onClick, disabled = false, accent = false, children }: { label: string; onClick: () => void; disabled?: boolean; accent?: boolean; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label}
      className={`grid h-9 w-9 place-items-center rounded-lg border transition-colors disabled:opacity-40 ${accent ? 'border-accent bg-accent text-bg hover:brightness-110' : 'border-line-2 text-ink hover:border-accent'}`}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill={accent ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
    </button>
  );
}

function LayerGlyph({ l }: { l: MapLayer }) {
  const common = { width: 12, height: 12, viewBox: '0 0 12 12', 'aria-hidden': true } as const;
  switch (l) {
    case 'kills': return <svg {...common}><circle cx="6" cy="6" r="4.5" fill="var(--color-neg)" /><path d="M4.2 4.2l3.6 3.6M7.8 4.2 4.2 7.8" stroke="var(--color-bg)" strokeWidth="1.3" strokeLinecap="round" /></svg>;
    case 'fights': return <svg {...common}><circle cx="6" cy="6" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.2" strokeDasharray="2 1.4" /></svg>;
    case 'obs': return <svg {...common}><path d="M1 6Q6 1.5 11 6Q6 10.5 1 6Z" fill="currentColor" /><circle cx="6" cy="6" r="1.4" fill="var(--color-bg)" /></svg>;
    case 'control': return <svg {...common}><rect x="1" y="1" width="5" height="5" fill="var(--color-pos)" fillOpacity="0.7" /><rect x="6" y="6" width="5" height="5" fill="var(--color-neg)" fillOpacity="0.7" /><rect x="6" y="1" width="5" height="5" fill="var(--color-pos)" fillOpacity="0.3" /><rect x="1" y="6" width="5" height="5" fill="var(--color-neg)" fillOpacity="0.3" /></svg>;
    case 'vision': return <svg {...common}><circle cx="6" cy="6" r="4.6" fill="var(--color-pos)" fillOpacity="0.25" stroke="var(--color-pos)" strokeWidth="1" /><circle cx="6" cy="6" r="1.3" fill="currentColor" /></svg>;
    case 'sen': return <svg {...common}><path d="M1 6Q6 1.5 11 6Q6 10.5 1 6Z" fill="none" stroke="currentColor" strokeWidth="1.1" /><circle cx="6" cy="6" r="1.4" fill="var(--color-ally)" /></svg>;
    case 'buildings': return <svg {...common}><rect x="3" y="3" width="6" height="6" rx="1" fill="currentColor" /></svg>;
    case 'roshan': return <svg {...common}><path d="M6 1.5 10.5 6 6 10.5 1.5 6Z" fill="none" stroke="var(--color-accent)" strokeWidth="1.3" /></svg>;
  }
}

function buildingName(b: MapBuilding, t: ReturnType<typeof useI18n>['t']): string {
  const lane = (n: string) => t(`mm.lane.${n.split('_').pop()}` as StringKey);
  if (b.type === 'ancient') return t('mm.b.fort');
  if (b.name === 'tower4') return t('mm.b.tower4');
  if (b.type === 'tower') return t('mm.b.tower', { tier: b.name.slice(5, 6), lane: lane(b.name) });
  return t(b.name.startsWith('melee') ? 'mm.b.melee' : 'mm.b.range', { lane: lane(b.name) });
}

function BuildingMark({ b, k, now, history, selected, title, onOpen }: { b: MapBuilding; k: number; now: number; history: boolean; selected: boolean; title: string; onOpen: () => void }) {
  const P = usePersp();
  const p = px(b.at!);
  const fallen = b.time != null;
  const fresh = fallen && !history && now - b.time! <= RECENT;
  const z = 1 / Math.sqrt(k);
  const [w, h] = b.type === 'ancient' ? [3.4, 3.4] : b.type === 'tower' ? [1.9, 1.9] : [2.2, 1.3];
  const color = sideColor(P, b.radiant);
  return (
    <g className="cursor-pointer" onClick={onOpen} transform={`translate(${p.x},${p.y}) scale(${z})`}>
      <title>{title}</title>
      <circle r="2.6" fill="transparent" />
      {fresh && <circle r="3.2" fill="none" stroke="var(--color-accent)" strokeWidth="0.45" />}
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx="0.35" transform={b.type === 'ancient' ? 'rotate(45)' : undefined}
        fill={fallen ? 'var(--color-bg-2)' : color} fillOpacity={fallen ? 1 : 0.8}
        stroke={selected ? 'var(--color-accent)' : fallen ? 'var(--color-muted)' : 'var(--color-bg)'} strokeWidth={selected ? 0.5 : 0.3} />
      {fallen && <path d={`M${-w / 2.6},${-h / 2.6}L${w / 2.6},${h / 2.6}M${w / 2.6},${-h / 2.6}L${-w / 2.6},${h / 2.6}`} stroke="var(--color-muted)" strokeWidth="0.3" />}
    </g>
  );
}

/** The map with wheel / pinch zoom, drag to pan when zoomed, and buttons for both. Children get the zoom. */
function ZoomableMap({ label, zoomIn, zoomOut, reset, overlay, children }: { label: string; zoomIn: string; zoomOut: string; reset: string; overlay?: ReactNode; children: (k: number) => ReactNode }) {
  const [v, setV] = useState({ k: 1, x: 0, y: 0 });
  const ref = useRef<SVGSVGElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(0);
  const pinch = useRef<{ dist: number } | null>(null);

  const clamp = (k: number, x: number, y: number) => {
    const kk = Math.max(1, Math.min(MAX_ZOOM, k));
    const w = S / kk;
    return { k: kk, x: Math.max(0, Math.min(S - w, x)), y: Math.max(0, Math.min(S - w, y)) };
  };
  /** Zoom by `f` keeping the map point under (cx, cy) (screen px) in place. */
  const zoomAt = useCallback((f: number, cx?: number, cy?: number) => {
    setV((o) => {
      const r = ref.current?.getBoundingClientRect();
      const w = S / o.k;
      const fx = r && cx != null ? (cx - r.left) / r.width : 0.5;
      const fy = r && cy != null ? (cy - r.top) / r.height : 0.5;
      const k = Math.max(1, Math.min(MAX_ZOOM, o.k * f));
      const w2 = S / k;
      return clamp(k, o.x + fx * w - fx * w2, o.y + fy * w - fy * w2);
    });
  }, []);

  // the wheel zooms the map (a passive listener cannot stop the page from scrolling)
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  const down = (e: React.PointerEvent) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved.current = 0;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y) };
    }
  };
  const move = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const now = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, now);
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.current.dist > 0) zoomAt(dist / pinch.current.dist, (a.x + b.x) / 2, (a.y + b.y) / 2);
      pinch.current.dist = dist;
      moved.current += 10;
      return;
    }
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const dx = now.x - prev.x, dy = now.y - prev.y;
    moved.current += Math.abs(dx) + Math.abs(dy);
    if (moved.current > 4 && e.pointerType === 'mouse' && !ref.current?.hasPointerCapture(e.pointerId)) ref.current?.setPointerCapture(e.pointerId);
    setV((o) => (o.k === 1 ? o : clamp(o.k, o.x - (dx / r.width) * (S / o.k), o.y - (dy / r.height) * (S / o.k))));
  };
  const up = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };

  const w = S / v.k;
  return (
    <div className="relative mx-auto w-full" style={{ maxWidth: 'min(620px, max(300px, calc(100svh - 330px)))' }}>
      <svg ref={ref} viewBox={`${v.x} ${v.y} ${w} ${w}`} className="block aspect-square w-full select-none rounded-[14px] border border-line"
        style={{ touchAction: v.k > 1 ? 'none' : 'pan-y', cursor: v.k > 1 ? 'grab' : undefined }} role="img" aria-label={label}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up}
        onClickCapture={(e) => { if (moved.current > 6) { e.stopPropagation(); moved.current = 0; } }}>
        {children(v.k)}
      </svg>
      {overlay}
      <div className="absolute right-2 top-2 grid gap-1">
        <MapButton label={zoomIn} onClick={() => zoomAt(1.6)} disabled={v.k >= MAX_ZOOM}><path d="M12 6v12M6 12h12" /></MapButton>
        <MapButton label={zoomOut} onClick={() => zoomAt(1 / 1.6)} disabled={v.k <= 1}><path d="M6 12h12" /></MapButton>
        {v.k > 1 && <MapButton label={reset} onClick={() => setV({ k: 1, x: 0, y: 0 })}><path d="M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4" /></MapButton>}
      </div>
    </div>
  );
}

function MapButton({ label, onClick, disabled = false, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label}
      className="grid h-8 w-8 place-items-center rounded-lg border border-line-2 bg-bg/85 text-ink backdrop-blur transition-colors hover:border-accent disabled:opacity-40">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
    </button>
  );
}

function Timeline({ d, marks, time, mode, sel, team, onScrub, onOpen }: {
  d: ReturnType<typeof mapData>;
  marks: TimelineMark[];
  time: number;
  mode: MapMode;
  sel: string | null;
  team: (radiant: boolean) => string;
  onScrub: (t: number) => void;
  onOpen: (e: MapEvent) => void;
}) {
  const { t } = useI18n();
  const P = usePersp();
  const span = Math.max(1, d.to - d.from);
  const pct = (x: number) => `${((x - d.from) / span) * 100}%`;
  const fights = marks.filter((x) => x.kind === 'fight');
  const kills = marks.filter((x) => x.kind === 'kill');
  const objs = marks.filter((x) => x.kind === 'building' || x.kind === 'roshan');
  const minutes = Array.from({ length: Math.floor(d.to / 600) }, (_, i) => (i + 1) * 600);
  return (
    <div>
      <div className="relative h-[46px] rounded-lg border border-line bg-bg-2">
        {minutes.map((x) => (
          <div key={x} className="pointer-events-none absolute bottom-0 top-0 border-l border-line/70" style={{ left: pct(x) }}>
            <span className="tnum absolute -top-0.5 left-1 text-[9px] text-muted/80">{x / 60}′</span>
          </div>
        ))}
        {fights.map((f) => (
          <button key={f.id} type="button" onClick={() => onOpen(f)} aria-label={`${t('mm.k.fight')} ${clock(f.time)}`} title={`${t('mm.k.fight')} · ${clock(f.time)}`}
            className={`absolute top-[11px] h-[10px] rounded-sm ${sel === f.id ? 'ring-2 ring-accent' : ''}`}
            style={{ left: pct(f.time), width: `max(6px, ${((f.end - f.time) / span) * 100}%)`, background: f.winner ? sideColor(P, f.winner === 'radiant') : 'var(--color-muted)', opacity: 0.75 }} />
        ))}
        {kills.map((x) => (
          <span key={x.id} aria-hidden="true" className="pointer-events-none absolute h-[5px] w-[5px] -translate-x-1/2 rounded-full"
            style={{ left: pct(x.time), top: P.ours(x.radiant) ? 25 : 31, background: sideColor(P, x.radiant), opacity: x.at ? 0.95 : 0.45 }} />
        ))}
        {objs.map((o) => {
          const label = o.kind === 'roshan' ? `${t('mm.k.roshan')} · ${team(o.radiant)} · ${clock(o.time)}` : `${t('mm.k.building')} · ${team(o.radiant)} · ${clock(o.time ?? 0)}`;
          return (
            <button key={o.id} type="button" onClick={() => onOpen(o)} aria-label={label} title={label}
              className="absolute bottom-[1px] grid h-[11px] w-[11px] -translate-x-1/2 place-items-center" style={{ left: pct(o.time ?? 0) }}>
              {o.kind === 'roshan'
                ? <span className={`block h-[8px] w-[8px] rotate-45 border-[1.5px] ${sel === o.id ? 'border-ink' : 'border-accent'}`} style={{ background: sideColor(P, o.radiant) }} />
                // a building: the colour of the side that lost it
                : <span className={`block h-[6px] w-[6px] rounded-[1px] ${sel === o.id ? 'ring-2 ring-accent' : ''}`} style={{ background: sideColor(P, o.radiant) }} />}
            </button>
          );
        })}
        {mode === 'time' && <div className="pointer-events-none absolute bottom-0 top-0 w-[2px] -translate-x-1/2 bg-accent" style={{ left: pct(time) }} />}
      </div>
      <input type="range" className="mm-range mt-1 w-full" min={d.from} max={d.to} step={1} value={Math.round(mode === 'history' ? d.to : time)}
        aria-label={t('mm.time')} aria-valuetext={clock(time)} onChange={(e) => onScrub(Number(e.target.value))} />
    </div>
  );
}

/**
 * How much of the map each side's observers saw over the match (every 30 s):
 * Radiant up, Dire down, one scale for both (up to the match's peak). The cursor is the map's time.
 */
function VisionStrip({ d, time, mode, team }: { d: ReturnType<typeof mapData>; time: number; mode: MapMode; team: (radiant: boolean) => string }) {
  const { t } = useI18n();
  const P = usePersp();
  // the good side up
  const [up, down] = P.order.map((r) => (r ? 'r' as const : 'd' as const));
  const STEP = 30;
  const series = useMemo(() => {
    const ts: number[] = [];
    for (let x = Math.max(0, d.from); x <= d.to; x += STEP) ts.push(x);
    return ts.map((x) => ({ t: x, r: visionShare(d, x, true, 40), d: visionShare(d, x, false, 40) }));
  }, [d]);
  const span = Math.max(1, d.to - d.from);
  const X = (x: number) => ((x - d.from) / span) * 1000;
  const MAX = Math.max(0.05, ...series.map((p) => Math.max(p.r, p.d)));
  const H = 18;
  const area = (k: 'r' | 'd') => {
    const s = k === up ? -1 : 1;
    const pts = series.map((p) => `${X(p.t).toFixed(1)},${(H + s * Math.min(1, p[k] / MAX) * H).toFixed(1)}`);
    return series.length ? `M${X(series[0].t).toFixed(1)},${H}L${pts.join('L')}L${X(series[series.length - 1].t).toFixed(1)},${H}Z` : '';
  };
  const peak = (k: 'r' | 'd') => Math.round(Math.max(0, ...series.map((p) => p[k])) * 100);
  return (
    <div>
      <div className="mb-0.5 flex items-baseline justify-between gap-2 text-[10px] leading-3 text-muted">
        <span>{t('mm.vision.strip')}</span>
        <span className="tnum"><span className="text-pos">{P.say('mm.vision.peak', P.order[0], { n: peak(up) })}</span> · <span className="text-neg">{P.say('mm.vision.peak', P.order[1], { n: peak(down) })}</span></span>
      </div>
      <svg viewBox={`0 0 1000 ${H * 2}`} preserveAspectRatio="none" className="block h-[30px] w-full rounded-md border border-line bg-bg-2" role="img"
        aria-label={P.mine != null ? t('mm.vision.stripLabel.us', { a: peak(up), b: peak(down) }) : t('mm.vision.stripLabel', { a: peak('r'), b: peak('d') })}>
        <path d={area(up)} fill="var(--color-pos)" fillOpacity="0.45" />
        <path d={area(down)} fill="var(--color-neg)" fillOpacity="0.45" />
        <line x1="0" x2="1000" y1={H} y2={H} stroke="var(--color-line-2)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        {mode === 'time' && <line x1={X(time)} x2={X(time)} y1="0" y2={H * 2} stroke="var(--color-accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
      </svg>
    </div>
  );
}

function StatusPanel({ d, time, team, heroLabel, control }: {
  d: ReturnType<typeof mapData>; time: number; team: (radiant: boolean) => string; heroLabel: (slot: number) => string;
  /** The control grid, when that layer is on. */
  control: { g: ControlGrid; history: boolean } | null;
}) {
  const { t } = useI18n();
  const P = usePersp();
  const [first, second] = P.order;
  // kills of a side = deaths of the other
  const kills = (radiant: boolean) => d.kills.filter((k) => k.time <= time && k.radiant !== radiant).length;
  const lost = (radiant: boolean) => d.buildings.filter((b) => b.time != null && b.time <= time && b.radiant !== radiant).length;
  const wards = (radiant: boolean) => d.wards.filter((w) => w.radiant === radiant && w.time <= time && w.end > time).length;
  const rosh = [...d.roshans].reverse().find((r) => r.time <= time);
  const share = (radiant: boolean) => `${Math.round(visionShare(d, time, radiant) * 100)}%`;
  const Row = ({ label, a, b }: { label: string; a: number | string; b: number | string }) => (
    <div className="flex items-center justify-between gap-2 text-[13px]">
      <span className="text-muted">{label}</span>
      <span className="tnum font-semibold"><span className="text-pos">{a}</span><span className="text-muted"> : </span><span className="text-neg">{b}</span></span>
    </div>
  );
  return (
    <div className="panel-2 grid gap-2 p-3">
      <div className="label">{t('mm.at', { t: clock(time) })}</div>
      <div className="flex justify-between text-[11px] font-semibold"><span className="text-pos">{team(first)}</span><span className="text-neg">{team(second)}</span></div>
      <Row label={t('mm.st.kills')} a={kills(first)} b={kills(second)} />
      <Row label={t('mm.st.buildings')} a={lost(first)} b={lost(second)} />
      <Row label={t('mm.st.wards')} a={wards(first)} b={wards(second)} />
      <Row label={t('mm.st.vision')} a={share(first)} b={share(second)} />
      <div className="flex items-center justify-between gap-2 text-[13px]">
        <span className="text-muted">{t('mm.st.rosh')}</span>
        <span className="text-right text-ink">{rosh ? `${team(rosh.radiant)} · ${clock(rosh.time)}${rosh.by != null ? ` · ${heroLabel(rosh.by)}` : ''}` : <span className="text-muted">{t('mm.st.roshNone')}</span>}</span>
      </div>
      {control && <ControlRows g={control.g} history={control.history} Row={Row} />}
      <p className="mt-1 text-[11px] leading-[15px] text-muted">{t('mm.hint')}</p>
    </div>
  );
}

/** Each side's lead in vision over its own half and the enemy's. */
function ControlRows({ g, history, Row }: { g: ControlGrid; history: boolean; Row: (p: { label: string; a: number | string; b: number | string }) => ReactNode }) {
  const { t } = useI18n();
  const P = usePersp();
  const s = controlShare(g);
  const [a, b] = P.pair(s.radiant, s.dire);
  const pc = (x: number) => `${Math.round(x * 100)}%`;
  return (
    <div className="mt-1 grid gap-1.5 border-t border-line pt-2">
      <div className="label">{t(history ? 'mm.ctl.titleAll' : 'mm.ctl.title')}</div>
      <Row label={t('mm.ctl.own')} a={pc(a.own)} b={pc(b.own)} />
      <Row label={t('mm.ctl.enemy')} a={pc(a.enemy)} b={pc(b.enemy)} />
      <p className="text-[11px] leading-[15px] text-muted">{t('mm.ctl.note')}</p>
    </div>
  );
}

/**
 * The control heatmap: one image (a cell's colour, smoothed and blurred)
 * stretched over the map — not thousands of shapes.
 */
function ControlLayer({ g, history }: { g: ControlGrid; history: boolean }) {
  const P = usePersp();
  const radiantGood = P.ours(true);
  const href = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const n = Math.round(Math.sqrt(g.radiant.length));
    const canvas = document.createElement('canvas');
    canvas.width = n; canvas.height = n;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const css = getComputedStyle(document.documentElement);
    const rgb = (v: string, fb: [number, number, number]): [number, number, number] => {
      const m = /^#?([0-9a-f]{6})$/i.exec(css.getPropertyValue(v).trim());
      return m ? [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)] : fb;
    };
    const pos = rgb('--color-pos', [61, 220, 151]), neg = rgb('--color-neg', [255, 92, 92]);
    // a full lead: the whole window by time; over the whole match, half the biggest lead
    let maxLead = 0;
    for (let c = 0; c < g.radiant.length; c++) maxLead = Math.max(maxLead, Math.abs(g.radiant[c] - g.dire[c]));
    const heat = controlHeat(g, history ? maxLead / 2 : CONTROL_WINDOW / 2);
    const img = ctx.createImageData(n, n);
    heat.forEach((h, c) => {
      const col = (h.side === 'radiant') === radiantGood ? pos : neg;
      img.data.set([col[0], col[1], col[2], Math.round(h.w * 150)], c * 4);
    });
    ctx.putImageData(img, 0, 0);
    // a pixel per cell is blocky when stretched: draw it 6× bigger, smoothed and softly blurred
    const big = document.createElement('canvas');
    big.width = n * 6; big.height = n * 6;
    const bx = big.getContext('2d');
    if (!bx) return canvas.toDataURL();
    bx.imageSmoothingEnabled = true;
    bx.imageSmoothingQuality = 'high';
    if ('filter' in bx) bx.filter = 'blur(4px)';
    bx.drawImage(canvas, 0, 0, big.width, big.height);
    return big.toDataURL();
  }, [g, history, radiantGood]);
  if (!href) return null;
  return <image href={href} x="0" y="0" width={S} height={S} preserveAspectRatio="none" pointerEvents="none" style={{ imageRendering: 'auto' }} />;
}

/**
 * Who killed whom, as in the game's kill feed: the latest deaths in the map's
 * top-left corner (killer ⚔ victim), each sliding in once. A death the replay
 * places nowhere is here too. Rows stay ~3 s of real time at any speed.
 */
function KillFeed({ kills, heroOf, heroLabel, onOpen, sel }: { kills: MapKill[]; heroOf: (slot: number) => Hero | undefined; heroLabel: (slot: number) => string; onOpen: (k: MapKill) => void; sel: string | null }) {
  const { t } = useI18n();
  const P = usePersp();
  const rows = [...kills].sort((a, b) => b.time - a.time).slice(0, 5);
  if (!rows.length) return null;
  const Face = ({ slot, dead = false }: { slot: number; dead?: boolean }) => {
    const h = heroOf(slot);
    return (
      <span className={`relative block h-[17px] w-[30px] overflow-hidden rounded-[4px] border sm:h-[22px] sm:w-[38px] sm:rounded-[5px] ${P.ours(slot < 5) ? 'border-pos/70' : 'border-neg/70'}`}>
        {h ? <HeroPortrait hero={h} fill /> : null}
        {dead && <span className="absolute inset-0 bg-neg/30 mix-blend-multiply" aria-hidden="true" />}
      </span>
    );
  };
  return (
    <ol className="pointer-events-none absolute left-2 top-2 grid max-w-[calc(100%-56px)] gap-1" aria-label={t('mm.feed')}>
      {rows.map((x, i) => (
        // phones: the 3 latest, so the feed does not cover the map
        <li key={x.id} className={`mm-feed-row pointer-events-auto ${i >= 3 ? 'hidden sm:block' : ''}`}>
          <button type="button" onClick={() => onOpen(x)} title={x.killers.length ? t('mm.kill.feed', { killer: x.killers.map(heroLabel).join(' + '), hero: heroLabel(x.slot) }) : t('mm.kill.title', { hero: heroLabel(x.slot) })}
            className={`flex items-center gap-1 rounded-md border bg-bg/85 px-1 py-0.5 backdrop-blur sm:gap-1.5 sm:rounded-lg sm:px-1.5 sm:py-1 ${sel === x.id ? 'border-accent' : 'border-line-2'}`}>
            {x.killers.length ? x.killers.slice(0, 2).map((s) => <Face key={s} slot={s} />) : <span className="grid h-[17px] w-[17px] place-items-center text-[12px] text-muted sm:h-[22px] sm:w-[22px]">?</span>}
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--color-neg)" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 4l10 10M14 14l2 2M16 16l2 4 2-2-4-2M20 4 10 14M10 14l-2 2M8 16l-2 4-2-2 4-2" /></svg>
            <Face slot={x.slot} dead />
            <span className="tnum hidden pl-0.5 text-[10px] text-muted sm:inline">{clock(x.time)}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/**
 * The chosen hero's known places: a dot per point (exact for a death, a dashed
 * ring of how far they may have stood otherwise), joined by a dashed line only
 * when two points are close in time. The last one known by now is ringed.
 */
function Trail({ points, last, lines, now, k, t }: { points: TrackPoint[]; last: TrackPoint | null; lines: boolean; now: number; k: number; t: ReturnType<typeof useI18n>['t'] }) {
  const z = 1 / Math.sqrt(k);
  const segs = lines ? points.slice(1).flatMap((p, i) => (p.time - points[i].time <= TRAIL_GAP ? [[points[i], p] as const] : [])) : [];
  // by time, older points fade
  const fade = (p: TrackPoint) => (!lines || p === last ? 1 : Math.max(0.35, 1 - (now - p.time) / TRAIL_RECENT));
  return (
    <g pointerEvents="none">
      {segs.map(([a, b], i) => {
        const A = px(a.at), B = px(b.at);
        return <line key={`s-${i}`} x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke="var(--color-accent)" strokeOpacity="0.8" strokeWidth={0.45 * z} strokeDasharray={`${1.2 / k} ${0.9 / k}`} strokeLinecap="round" />;
      })}
      {points.map((p, i) => {
        const P = px(p.at);
        const isLast = last === p;
        return (
          <g key={`p-${i}`} opacity={fade(p)}>
            <title>{`${clock(p.time)} · ${t(`mm.track.kind.${p.kind}` as StringKey)}`}</title>
            {p.near > 0 && <circle cx={P.x} cy={P.y} r={p.near * S} fill="none" stroke="var(--color-accent)" strokeOpacity="0.35" strokeWidth={0.2 * z} strokeDasharray={`${0.6 / k} ${0.6 / k}`} />}
            <circle cx={P.x} cy={P.y} r={(isLast ? 1.1 : 0.75) * z} fill={p.kind === 'death' ? 'var(--color-neg)' : 'var(--color-accent)'} stroke="var(--color-bg)" strokeWidth={0.25 * z} />
            {isLast && <circle cx={P.x} cy={P.y} r={2.1 * z} fill="none" stroke="var(--color-accent)" strokeWidth={0.4 * z} />}
          </g>
        );
      })}
    </g>
  );
}

/** The chosen player by this time: their kills and deaths, wards placed and enemy wards destroyed. */
function PlayerPanel({ d, m, slot, hero, name, time, track }: {
  d: ReturnType<typeof mapData>; m: MatchModel; slot: number; hero: Hero | undefined; name: string; time: number;
  /** The trail's summary, when it is shown. */
  track: { points: number; last: TrackPoint | null; heat: boolean; all: boolean } | null;
}) {
  const { t } = useI18n();
  const P = usePersp();
  const p = m.players[slot];
  const upTo = (list: number[] | null | undefined) => (list ?? []).filter((x) => x <= time).length;
  const rows: [string, number][] = [
    [t('mm.st.kills'), upTo(p?.killTimes)],
    [t('mm.st.deaths'), upTo(p?.deathTimes)],
    [t('mm.st.placed'), d.wards.filter((w) => w.slot === slot && w.time <= time).length],
    [t('mm.st.dewarded'), d.wards.filter((w) => w.killedBy === slot && w.end <= time).length],
  ];
  return (
    <div className="panel-2 grid gap-2 p-3">
      <div className="label">{t('mm.at', { t: clock(time) })}</div>
      <div className="flex items-center gap-2">
        {hero && <span className={`overflow-hidden rounded-md border-2 ${P.ours(p?.radiant ?? true) ? 'border-pos/60' : 'border-neg/60'}`}><HeroPortrait hero={hero} size={30} /></span>}
        <span className="min-w-0 truncate text-[14px] font-semibold text-ink">{name}</span>
      </div>
      {rows.map(([label, v]) => (
        <div key={label} className="flex items-center justify-between gap-2 text-[13px]">
          <span className="text-muted">{label}</span><span className="tnum font-semibold text-ink">{v}</span>
        </div>
      ))}
      {track && (
        <div className="mt-1 grid gap-1 border-t border-line pt-2 text-[12px] leading-4">
          <div className="label">{t('mm.track')}</div>
          <span className="text-ink">{track.all ? t('mm.track.all')
            : track.last ? t('mm.track.last', { what: t(`mm.track.kind.${track.last.kind}` as StringKey), at: clock(track.last.time), ago: clock(time - track.last.time) })
              : t('mm.track.none')}</span>
          <span className="text-muted">{t('mm.track.count', { n: track.points })}{track.heat ? ` · ${t('mm.track.heat')}` : ''}</span>
        </div>
      )}
      <p className="mt-1 text-[11px] leading-[15px] text-muted">{track ? t('mm.track.note') : t('mm.player.hint')}</p>
    </div>
  );
}

function EventCard({ e, d, m, now, moment, heroOf, heroLabel, team, onClose, onJump, onOpenMoment }: {
  e: MapEvent;
  /** The map's time (the end of the match in the whole-match view). */
  now: number;
  d: ReturnType<typeof mapData>;
  m: MatchModel;
  moment: KeyMoment | null;
  heroOf: (slot: number) => Hero | undefined;
  heroLabel: (slot: number) => string;
  team: (radiant: boolean) => string;
  onClose: () => void;
  onJump: (t: number) => void;
  onOpenMoment: (k: KeyMoment) => void;
}) {
  const { t } = useI18n();
  const P = usePersp();
  const Faces = ({ slots }: { slots: number[] }) => (
    <div className="flex flex-wrap gap-1">
      {slots.map((s) => { const h = heroOf(s); return h ? <span key={s} className={`overflow-hidden rounded-md border-2 ${P.ours(m.players[s]?.radiant ?? true) ? 'border-pos/60' : 'border-neg/60'}`} title={heroLabel(s)}><HeroPortrait hero={h} size={30} /></span> : null; })}
    </div>
  );
  let kind = '', title = '', lines: ReactNode[] = [];
  const time = e.time;
  // a fight: to its last death, when all of it is on the map
  const jump = e.kind === 'fight' ? e.peak : time;
  switch (e.kind) {
    case 'fight': {
      kind = t('mm.k.fight');
      const a = e.winner === 'dire' ? e.radiantDeaths : e.direDeaths;
      const b = e.winner === 'dire' ? e.direDeaths : e.radiantDeaths;
      title = e.winner ? P.say('mm.fight.win', e.winner === 'radiant', { a, b }) : t('mm.fight.even', { a, b });
      lines = [
        <span key="w" className="tnum">{clock(e.time)}–{clock(e.end)}</span>,
        e.dead.length ? <div key="d"><div className="label mb-1">{t('mm.fight.dead')}</div><Faces slots={e.dead} /></div> : null,
        <span key="n" className="text-[11px]">{e.areas.length > 1 ? t('mm.fight.areas', { n: e.areas.length }) : e.at ? t('mm.fight.area') : t('mm.fight.noPlace')}</span>,
      ];
      break;
    }
    case 'kill': {
      kind = t('mm.k.kill');
      title = t('mm.kill.title', { hero: heroLabel(e.slot) });
      const f = e.fight != null ? d.fights[e.fight] : null;
      lines = [
        <Faces key="v" slots={[e.slot]} />,
        e.killers.length ? <div key="k"><div className="label mb-1">{t('mm.kill.byLabel')}</div><Faces slots={e.killers} /></div> : <span key="k" className="text-[11px]">{t('mm.kill.noKiller')}</span>,
        f ? <span key="f">{t('mm.kill.inFight', { t: clock(f.time) })}</span> : null,
        !e.at ? <span key="p" className="text-[11px]">{t('mm.kill.noPlace')}</span> : null,
      ];
      break;
    }
    case 'obs': case 'sen': {
      kind = t(e.kind === 'obs' ? 'mm.k.obs' : 'mm.k.sen');
      title = `${heroLabel(e.slot)} · ${team(e.radiant)}`;
      lines = [
        <Faces key="h" slots={[e.slot]} />,
        <span key="p">{t('mm.ward.placed', { t: clock(e.time) })} · {t('mm.ward.lived', { t: clock(e.end - e.time) })}</span>,
        now >= e.time && now < e.end ? <span key="l" className="text-ink">{t('mm.ward.left', { at: clock(now), t: clock(e.end - now) })}</span> : null,
        <span key="r" className="text-[11px]">{t(e.kind === 'obs' ? 'mm.ward.range' : 'mm.ward.trueSight', { r: e.kind === 'obs' ? 1600 : 1050 })}</span>,
        e.killedBy != null ? <span key="k">{t('mm.ward.killed', { hero: heroLabel(e.killedBy) })}</span> : null,
      ];
      break;
    }
    case 'building': {
      kind = t('mm.k.building');
      title = `${buildingName(e, t)} · ${team(e.radiant)}`;
      lines = [
        <span key="f">{e.time != null ? t('mm.b.fell', { t: clock(e.time) }) : t('mm.b.stood')}</span>,
        e.by != null ? <span key="b">{t('mm.b.by', { hero: heroLabel(e.by) })}</span> : null,
      ];
      break;
    }
    case 'roshan': {
      kind = t('mm.k.roshan');
      title = P.say('mm.rosh.took', e.radiant);
      lines = [
        e.by != null ? <span key="a">{t('mm.rosh.aegis', { hero: heroLabel(e.by) })}</span> : null,
        <span key="w" className="text-[11px]">{t('mm.rosh.where')}</span>,
      ];
      break;
    }
  }
  return (
    <div className="panel-2 grid gap-2 p-3" role="region" aria-label={kind}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="label">{kind}{time != null ? ` · ${clock(time)}` : ''}</div>
          <div className="mt-0.5 text-[14px] font-semibold leading-5 text-ink">{title}</div>
        </div>
        <button type="button" onClick={onClose} aria-label={t('mm.close')} className="grid h-7 w-7 flex-none place-items-center rounded-md text-muted hover:text-ink">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>
      <div className="grid gap-1.5 text-[12px] leading-4 text-muted">{lines.filter(Boolean)}</div>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {moment && <button type="button" onClick={() => onOpenMoment(moment)} className="btn btn-accent btn-sm">{t('mm.open')}</button>}
        {jump != null && <button type="button" onClick={() => onJump(jump)} className="btn btn-ghost btn-sm">{t('mm.jump', { t: clock(jump) })}</button>}
      </div>
    </div>
  );
}
