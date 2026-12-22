import { useMemo, useState } from 'react';
import { useI18n } from '../../i18n';
import type { StringKey } from '../../i18n/strings';
import type { MatchModel, MatchPlayer } from '../../match/model';
import type { KeyMoment } from '../../match/summary';
import {
  advantage, atPosition, checkpointsFor, GROUPS, insights, itemTimings, METRICS, momentsNear, opponentOf, readMetric,
  type Checkpoint, type Insight, type LeadMetric, type MetricDef, type MetricGroup, type Pos,
} from '../../match/analyze/compare';
import type { Hero } from '../../types';
import { HeroPortrait } from '../HeroPortrait';
import { perspectiveOf } from './side';
import { clock } from './momentText';
import { RecommendationFeedback } from '../RecommendationFeedback';

const CDN = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react';
/** The two players' colours: not team colours — allies can be compared too. */
const COLOR = { a: 'var(--color-accent)', b: 'var(--color-ally)' } as const;
const TEXT = { a: 'text-accent', b: 'text-ally' } as const;

export interface CompareState { a: number | null; b: number | null; at: Checkpoint }

/**
 * Player vs Player: two players of the match over the game. Display only —
 * every number comes from match/analyze/compare.ts, which never spreads a
 * final total over time; a value missing at a moment shows as "—" with why.
 */
export function PlayerCompare({ m, me = null, heroOf, pos, posGuessed, events, components, itemName, state, onChange, onOpenMoment }: {
  m: MatchModel;
  /** The chosen player: their team is green. */
  me?: number | null;
  heroOf: (slot: number) => Hero | undefined;
  pos: Map<number, Pos>;
  posGuessed: boolean;
  events: KeyMoment[];
  components: Map<string, string[]> | undefined;
  itemName: (key: string) => string;
  state: CompareState;
  onChange: (next: CompareState) => void;
  onOpenMoment: (k: KeyMoment) => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const pa = state.a != null ? m.players[state.a] : null;
  const pb = state.b != null ? m.players[state.b] : null;
  const P = perspectiveOf(i18n, m, me);
  const hero = (slot: number) => { const h = heroOf(slot); return h ? i18n.heroName(h) : `#${m.players[slot]?.heroId}`; };
  const pick = (which: 'a' | 'b', slot: number) => {
    const other = which === 'a' ? state.b : state.a;
    // picking the other one's player swaps them
    if (slot === other) onChange({ ...state, a: state.b, b: state.a });
    else onChange({ ...state, [which]: slot });
  };

  const quick: { key: string; label: string; pair: [number, number] }[] = [];
  if (!posGuessed) {
    if (state.a != null) { const o = opponentOf(m, state.a, pos); if (o != null) quick.push({ key: 'lane', label: t('pvp.q.opponent'), pair: [state.a, o] }); }
    for (const [p, key] of [[1, 'pvp.q.carry'], [2, 'pvp.q.mid'], [3, 'pvp.q.off']] as const) {
      const pair = atPosition(m, p, pos);
      if (pair) quick.push({ key, label: t(key), pair });
    }
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {/* who */}
      <section className="panel p-4 sm:p-5" aria-label={t('pvp.pick')}>
        {(['a', 'b'] as const).map((which) => (
          <div key={which} className={which === 'b' ? 'mt-3' : ''}>
            <div className={`label mb-1.5 ${which === 'a' ? '!text-accent' : '!text-ally'}`}>{t(which === 'a' ? 'pvp.first' : 'pvp.second')}</div>
            <div className="flex items-center gap-[3px] sm:gap-1" role="radiogroup" aria-label={t(which === 'a' ? 'pvp.first' : 'pvp.second')}>
              {m.players.map((p) => {
                const sel = (which === 'a' ? state.a : state.b) === p.slot;
                const h = heroOf(p.slot);
                return (
                  <button key={p.slot} type="button" role="radio" aria-checked={sel} aria-label={hero(p.slot)} title={p.name ? `${hero(p.slot)} · ${p.name}` : hero(p.slot)}
                    onClick={() => pick(which, p.slot)}
                    className={`aspect-square min-w-0 max-w-10 flex-1 overflow-hidden rounded-md border-b-2 ${P.ours(p.radiant) ? 'border-pos' : 'border-neg'} ${sel ? `ring-2 ${which === 'a' ? 'ring-accent' : 'ring-ally'}` : 'opacity-45 hover:opacity-100'} ${p.slot === 5 ? 'ml-2 sm:ml-3' : ''}`}>
                    {h && <HeroPortrait hero={h} fill />}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {quick.map((q) => (
            <button key={q.key} type="button" onClick={() => onChange({ ...state, a: q.pair[0], b: q.pair[1] })}
              className={`chip h-8 rounded-full border px-3 text-[12px] font-semibold ${state.a === q.pair[0] && state.b === q.pair[1] ? 'border-accent text-accent' : 'border-line-2 text-muted hover:text-ink'}`}>{q.label}</button>
          ))}
          {pa && pb && <button type="button" onClick={() => onChange({ ...state, a: state.b, b: state.a })} className="chip h-8 rounded-full border border-line-2 px-3 text-[12px] font-semibold text-muted hover:text-ink" aria-label={t('pvp.swap')}>⇄ {t('pvp.swap')}</button>}
        </div>
        {posGuessed && <p className="mt-2 text-[11px] leading-[14px] text-muted">{t('pvp.noPositions')}</p>}
      </section>

      {!pa || !pb ? (
        <p className="notice">{t(!pa && !pb ? 'pvp.pickBoth' : 'pvp.pickOther')}</p>
      ) : (
        <Comparison m={m} me={me} a={pa} b={pb} heroOf={heroOf} hero={hero} pos={pos} posGuessed={posGuessed} events={events} components={components}
          itemName={itemName} at={state.at} onAt={(at) => onChange({ ...state, at })} onOpenMoment={onOpenMoment} />
      )}
    </div>
  );
}

function Comparison({ m, me, a, b, heroOf, hero, pos, posGuessed, events, components, itemName, at, onAt, onOpenMoment }: {
  m: MatchModel; me: number | null; a: MatchPlayer; b: MatchPlayer;
  heroOf: (slot: number) => Hero | undefined; hero: (slot: number) => string;
  pos: Map<number, Pos>; posGuessed: boolean; events: KeyMoment[];
  components: Map<string, string[]> | undefined; itemName: (key: string) => string;
  at: Checkpoint; onAt: (at: Checkpoint) => void; onOpenMoment: (k: KeyMoment) => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const cps = checkpointsFor(m, a, b);
  const cp = cps.find((c) => c.cp === at)?.available ? at : 'end';
  const sameTeam = a.radiant === b.radiant;
  const P = perspectiveOf(i18n, m, me);
  const [lead, setLead] = useState<LeadMetric>('gold');
  const adv = useMemo(() => advantage(a, b, lead), [a, b, lead]);
  const found = useMemo(() => insights(m, a, b, events, components), [m, a, b, events, components]);
  const items = useMemo(() => itemTimings(a, b, components), [a, b, components]);
  const [open, setOpen] = useState<Record<string, boolean>>({ economy: true, combat: true, farming: false, survival: false, items: false });
  const name = { a: hero(a.slot), b: hero(b.slot) };
  const byId = new Map(events.map((e) => [e.id, e]));

  const card = (p: MatchPlayer, which: 'a' | 'b') => {
    const h = heroOf(p.slot);
    const ps = pos.get(p.slot);
    return (
      <div className={`panel-2 min-w-0 p-3 ${which === 'a' ? '!border-accent/60' : '!border-ally/60'}`}>
        <div className="flex items-center gap-2.5">
          <span className="h-10 w-10 flex-none overflow-hidden rounded-lg">{h && <HeroPortrait hero={h} fill />}</span>
          <div className="min-w-0">
            <div className={`truncate text-[14px] font-bold leading-5 ${TEXT[which]}`}>{name[which]}</div>
            {p.name && <div className="truncate text-[12px] leading-4 text-muted">{p.name}</div>}
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted">
          <span className={P.ours(p.radiant) ? 'text-pos' : 'text-neg'}>{P.label(p.radiant)}</span>
          {ps && <span>· {t('pvp.pos', { n: ps })}{posGuessed ? ' ≈' : ''}</span>}
        </div>
        <div className="tnum mt-1 text-[18px] font-bold leading-6 text-ink">{p.kills}/{p.deaths}/{p.assists}</div>
        <div className="text-[11px] leading-[14px] text-muted">{t('pvp.kdaEnd')}</div>
      </div>
    );
  };

  return (
    <>
      <section className="panel p-4 sm:p-5" aria-label={t('pvp.title')}>
        <div className="grid grid-cols-2 gap-2 sm:gap-3">{card(a, 'a')}{card(b, 'b')}</div>
        {sameTeam && <p className="mt-2 text-center"><span className="badge">{t('pvp.sameTeam')}</span></p>}

        {/* the moment every number below is read at */}
        <div className="mt-4">
          <div className="label mb-1.5">{t('pvp.moment')}</div>
          <div className="seg w-full" role="radiogroup" aria-label={t('pvp.moment')}>
            {cps.map((c) => (
              <button key={String(c.cp)} type="button" role="radio" aria-checked={cp === c.cp} disabled={!c.available} onClick={() => onAt(c.cp)}
                title={c.reason ? t(`pvp.off.${c.reason}` as StringKey) : undefined}
                className={`seg-btn ${cp === c.cp ? 'is-active' : ''}`}>
                {c.cp === 'end' ? t('pvp.end') : t('pvp.min', { n: c.cp })}
              </button>
            ))}
          </div>
          {cps.some((c) => !c.available) && (
            <p className="mt-1.5 text-[11px] leading-[14px] text-muted">{t(cps.some((c) => c.reason === 'noTimeline') ? 'pvp.off.noTimeline' : 'pvp.off.short')}</p>
          )}
        </div>
      </section>

      {/* who was ahead, over the whole game */}
      {adv ? (
        <section className="panel p-4 sm:p-5" aria-labelledby="pvp-lead">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="pvp-lead" className="label">{t('pvp.lead')}</h3>
            <div className="seg seg-sm" role="radiogroup" aria-label={t('pvp.lead')}>
              {(['gold', 'xp', 'lastHits'] as const).map((k) => (
                <button key={k} type="button" role="radio" aria-checked={lead === k} onClick={() => setLead(k)} className={`seg-btn ${lead === k ? 'is-active' : ''}`}>{t(`pvp.lead.${k}` as StringKey)}</button>
              ))}
            </div>
          </div>
          <LeadChart diff={adv.diff} marker={cp === 'end' ? adv.diff.length - 1 : cp} changes={adv.changes} names={name} unit={lead} />
          <ol className="mt-3 flex flex-wrap gap-1.5" aria-label={t('pvp.stretches')}>
            {adv.stretches.filter((s) => s.leader).map((s, k) => (
              <li key={k} className={`badge !h-auto !py-1 !text-[12px] ${s.leader === 'a' ? '!text-accent' : '!text-ally'}`}>
                {name[s.leader!]} · {s.from}′–{s.to === adv.diff.length - 1 ? t('pvp.toEnd') : `${s.to}′`}
              </li>
            ))}
          </ol>
          <p className="mt-2 text-[13px] leading-[18px] text-ink">
            {adv.changes.length === 0
              ? (adv.stretches.some((s) => s.leader) ? t('pvp.noChange', { name: name[adv.stretches.find((s) => s.leader)!.leader!] }) : t('pvp.level'))
              : t('pvp.changes', { n: adv.changes.length })}
          </p>
          {adv.changes.slice(0, 3).map((minute) => {
            const near = momentsNear(events, minute, [a.slot, b.slot]);
            if (!near.length) return null;
            return (
              <p key={minute} className="mt-1 flex flex-wrap items-center gap-1 text-[12px] leading-4 text-muted">
                <span>{t('pvp.near', { min: minute })}</span>
                {near.map((e) => <button key={e.id} type="button" onClick={() => onOpenMoment(e)} className="tnum rounded-md border border-line-2 px-1.5 py-0.5 text-[11px] font-semibold text-accent hover:border-accent">{clock(e.time)} · {t(`summary.kind.${e.kind}` as StringKey)}</button>)}
              </p>
            );
          })}
          <p className="mt-2 text-[11px] leading-[14px] text-muted">{t('pvp.leadNote')}</p>
        </section>
      ) : null}

      {found.length > 0 && (
        <section className="panel p-4 sm:p-5" aria-labelledby="pvp-ins">
          <h3 id="pvp-ins" className="label">{t('pvp.insights')}</h3>
          <ul className="mt-2 grid gap-2">
            {found.map((x, k) => <InsightRow key={k} x={x} names={name} itemName={itemName} moments={(x.momentIds ?? []).flatMap((id) => (byId.get(id) ? [byId.get(id)!] : []))} onOpenMoment={onOpenMoment} feedbackKey={`${m.id}|${a.slot}|${b.slot}|${k}`} />)}
          </ul>
        </section>
      )}

      {/* the numbers at the chosen moment, by topic */}
      <section className="panel p-2 sm:p-3" aria-label={t('pvp.metrics')}>
        {GROUPS.map((g) => (
          <Group key={g} title={t(`pvp.g.${g}` as StringKey)} open={!!open[g]} onToggle={() => setOpen((o) => ({ ...o, [g]: !o[g] }))}>
            <ul className="grid gap-1.5">
              {METRICS.filter((d) => d.group === g && (cp === 'end' || !d.endOnly)).map((d) => <MetricRow key={d.id} m={m} a={a} b={b} def={d} cp={cp} names={name} />)}
            </ul>
            {/* at a minute, the final-only numbers are one line, not a column of dashes */}
            {cp !== 'end' && METRICS.some((d) => d.group === g && d.endOnly) && (
              <p className="mt-2 px-1 text-[12px] leading-4 text-muted">
                {t('pvp.endOnlyList', { list: METRICS.filter((d) => d.group === g && d.endOnly).map((d) => t(`pvp.m.${d.id}` as StringKey).toLowerCase()).join(', ') })}{' '}
                <button type="button" onClick={() => onAt('end')} className="font-semibold text-accent hover:underline">{t('pvp.showEnd')}</button>
              </p>
            )}
          </Group>
        ))}
        <Group title={t('pvp.g.items')} open={!!open.items} onToggle={() => setOpen((o) => ({ ...o, items: !o.items }))}>
          {items ? <ItemRows items={items} until={cp === 'end' ? m.duration : cp * 60} names={name} itemName={itemName} /> : <p className="px-1 text-[13px] text-muted">{t('pvp.noItems')}</p>}
        </Group>
        <p className="px-2 pb-1 pt-2 text-[11px] leading-[14px] text-muted">{t('pvp.note')}</p>
      </section>
    </>
  );
}

function Group({ title, open, onToggle, children }: { title: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <div className="border-b border-line last:border-0">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center justify-between gap-2 px-2 py-2.5 text-left">
        <span className="label !text-ink">{title}</span>
        <span aria-hidden="true" className={`text-muted transition-transform ${open ? 'rotate-180' : ''}`}>▾</span>
      </button>
      {open && <div className="fade-up px-1 pb-3">{children}</div>}
    </div>
  );
}

function fmt(v: number, unit: MetricDef['unit'], lang: string): string {
  const loc = lang === 'ru' ? 'ru-RU' : 'en-US';
  if (unit === 'pct') return `${Math.round(v)}%`;
  if (unit === 'sec') return clock(v);
  if (unit === 'rate') return v.toLocaleString(loc, { maximumFractionDigits: v < 20 ? 1 : 0 });
  return Math.round(v).toLocaleString(loc);
}

function MetricRow({ m, a, b, def, cp, names }: { m: MatchModel; a: MatchPlayer; b: MatchPlayer; def: MetricDef; cp: Checkpoint; names: { a: string; b: string } }) {
  const { t, lang } = useI18n();
  const ra = readMetric(m, a, def.id, cp), rb = readMetric(m, b, def.id, cp);
  const va = ra.value, vb = rb.value;
  const why = def.endOnly && cp !== 'end' ? t('pvp.why.end') : t('pvp.why.none');
  const both = va != null && vb != null;
  const d = both ? va - vb : 0;
  const lead: 'a' | 'b' | null = both && Math.abs(d) > (def.unit === 'rate' ? 0.05 : 0.5) ? (d > 0 ? 'a' : 'b') : null;
  const share = both && va + vb > 0 ? va / (va + vb) : 0.5;
  // a series' last record can be a little before the end: say when
  const stamp = (r: typeof ra) => (cp === 'end' && r.value != null && Math.abs(r.at - m.duration) >= 30 ? t('pvp.at', { time: clock(r.at) }) : null);
  const cell = (r: typeof ra, which: 'a' | 'b') => (
    <div className={`min-w-0 ${which === 'b' ? 'text-right' : ''}`}>
      {r.value == null
        ? <span className="text-[13px] text-muted" title={why}>—</span>
        : <span className={`tnum text-[15px] font-bold ${TEXT[which]}`}>{fmt(r.value, def.unit, lang)}</span>}
      {stamp(r) && <span className="block text-[10px] leading-3 text-muted">{stamp(r)}</span>}
    </div>
  );
  return (
    <li className="rounded-xl border border-line bg-surface-2/40 px-3 py-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[12px] font-semibold text-muted">{t(`pvp.m.${def.id}` as StringKey)}{def.endOnly ? <span className="font-normal"> · {t('pvp.endOnly')}</span> : null}</span>
        {lead
          ? <span className={`tnum text-[12px] font-semibold ${TEXT[lead]}`}>{names[lead]} +{fmt(Math.abs(d), def.unit, lang)}</span>
          : both ? <span className="text-[12px] text-muted">{t('pvp.equal')}</span> : <span className="text-[11px] text-muted">{why}</span>}
      </div>
      <div className="mt-1 grid grid-cols-2 gap-2">{cell(ra, 'a')}{cell(rb, 'b')}</div>
      {both && (
        <div className="mt-1.5 flex h-1.5 gap-[2px] overflow-hidden rounded-full" aria-hidden="true">
          <i className="block h-full rounded-l-full" style={{ width: `${share * 100}%`, background: COLOR.a }} />
          <i className="block h-full flex-1 rounded-r-full" style={{ background: COLOR.b }} />
        </div>
      )}
    </li>
  );
}

function ItemRows({ items, until, names, itemName }: { items: { key: string; a: number | null; b: number | null }[]; until: number; names: { a: string; b: string }; itemName: (k: string) => string }) {
  const { t } = useI18n();
  const time = (v: number | null, which: 'a' | 'b') => (v == null
    ? <span className="text-muted">—</span>
    : <span className={`tnum font-semibold ${v > until ? 'text-muted' : TEXT[which]}`}>{clock(v)}</span>);
  return (
    <>
      <div className="mb-1 grid grid-cols-[minmax(0,1fr)_56px_56px] gap-2 px-2 text-[11px] font-semibold">
        <span className="text-muted">{t('pvp.item')}</span>
        <span className="truncate text-right text-accent">{names.a}</span>
        <span className="truncate text-right text-ally">{names.b}</span>
      </div>
      <ul className="grid gap-1">
        {items.map((x) => {
          const earlier = x.a != null && x.b != null && Math.abs(x.a - x.b) >= 30 ? (x.a < x.b ? 'a' : 'b') : null;
          const later = (x.a ?? Infinity) > until && (x.b ?? Infinity) > until;
          return (
            <li key={x.key} className={`grid grid-cols-[minmax(0,1fr)_56px_56px] items-center gap-2 rounded-lg px-2 py-1 text-[13px] ${later ? 'opacity-45' : ''}`}>
              <span className="flex min-w-0 items-center gap-2">
                <img src={`${CDN}/items/${x.key}.png`} alt="" loading="lazy" className="h-5 w-7 flex-none rounded-sm object-cover" />
                <span className="min-w-0 truncate text-ink">{itemName(x.key)}</span>
                {earlier && <span className={`hidden flex-none text-[11px] sm:inline ${TEXT[earlier]}`}>{t('pvp.sooner', { time: clock(Math.abs(x.a! - x.b!)) })}</span>}
              </span>
              <span className="text-right">{time(x.a, 'a')}</span>
              <span className="text-right">{time(x.b, 'b')}</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 px-2 text-[11px] leading-[14px] text-muted">{t('pvp.itemsNote')}</p>
    </>
  );
}

function InsightRow({ x, names, itemName, moments, onOpenMoment, feedbackKey }: { x: Insight; names: { a: string; b: string }; itemName: (k: string) => string; moments: KeyMoment[]; onOpenMoment: (k: KeyMoment) => void; feedbackKey: string }) {
  const { t, lang } = useI18n();
  const who = names[x.who];
  const other = names[x.who === 'a' ? 'b' : 'a'];
  const n = (v: number) => v.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US');
  const text = x.kind === 'earlyGold' ? t('pvp.i.earlyGold', { who, n: n(x.n!) })
    : x.kind === 'leadChange' ? t('pvp.i.leadChange', { who, other, min: x.minute! })
      : x.kind === 'item' ? t('pvp.i.item', { who, item: itemName(x.item!), a: clock(x.times![0]), b: clock(x.times![1]) })
        : x.kind === 'earlyFarm' ? t('pvp.i.earlyFarm', { who, n: x.n! })
          : t('pvp.i.kp', { who, a: x.pcts![0], b: x.pcts![1] });
  return (
    <li className={`rounded-xl border-l-2 bg-surface-2/40 px-3 py-2 ${x.who === 'a' ? 'border-accent' : 'border-ally'}`}>
      <div className="text-[13px] font-semibold leading-[18px] text-ink">{t(`pvp.i.${x.kind}.title` as StringKey)}</div>
      <p className="mt-0.5 text-[12px] leading-4 text-muted">{text}</p>
      {moments.length > 0 && (
        <p className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-muted">
          <span>{t('pvp.coincided')}</span>
          {moments.map((e) => <button key={e.id} type="button" onClick={() => onOpenMoment(e)} className="tnum rounded-md border border-line-2 px-1.5 py-0.5 font-semibold text-accent hover:border-accent">{clock(e.time)}</button>)}
        </p>
      )}
      <RecommendationFeedback type="player_insight" variant={x.kind} matchKey={feedbackKey} compact className="mt-1.5" />
    </li>
  );
}

/** a − b by minute: above the line the first player leads, below the second; a marker at the chosen moment. */
function LeadChart({ diff, marker, changes, names, unit }: { diff: number[]; marker: number; changes: number[]; names: { a: string; b: string }; unit: LeadMetric }) {
  const { t, lang } = useI18n();
  const [hover, setHover] = useState<number | null>(null);
  // a narrower drawing on phones: the chart keeps a readable height instead of shrinking with the width
  const [narrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < 640);
  const W = narrow ? 380 : 640, H = 170, PADL = 40, PADB = 20;
  const iw = W - PADL - 8, ih = H - PADB - 8;
  const max = Math.max(unit === 'lastHits' ? 10 : 1000, ...diff.map(Math.abs));
  const x = (i: number) => PADL + (i / Math.max(1, diff.length - 1)) * iw;
  const y = (v: number) => 8 + ih / 2 - (v / max) * (ih / 2);
  const line = diff.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const area = `${line}L${x(diff.length - 1)},${y(0)}L${x(0)},${y(0)}Z`;
  const short = (v: number) => (unit === 'lastHits' ? String(Math.round(Math.abs(v))) : `${(Math.abs(v) / 1000).toFixed(1).replace('.', lang === 'ru' ? ',' : '.')}k`);
  const id = `lc-${unit}`;
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round((((e.clientX - r.left) / r.width) * W - PADL) / iw * (diff.length - 1));
    setHover(Math.max(0, Math.min(diff.length - 1, i)));
  };
  const hv = hover != null ? diff[hover] : null;
  return (
    <div className="relative mt-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full touch-pan-y" onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={t('pvp.lead')}>
        <defs>
          <clipPath id={`${id}-top`}><rect x={PADL} y={0} width={iw} height={y(0)} /></clipPath>
          <clipPath id={`${id}-bot`}><rect x={PADL} y={y(0)} width={iw} height={H} /></clipPath>
        </defs>
        {[max, 0, -max].map((v) => (
          <g key={v}>
            <line x1={PADL} x2={W - 8} y1={y(v)} y2={y(v)} stroke="var(--color-line)" strokeWidth={v === 0 ? 1.5 : 1} strokeDasharray={v === 0 ? undefined : '3 4'} />
            <text x={PADL - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--color-muted)">{v === 0 ? '0' : `${v > 0 ? '+' : '−'}${short(v)}`}</text>
          </g>
        ))}
        {diff.map((_, i) => i > 0 && i % 10 === 0 && <text key={i} x={x(i)} y={H - 5} textAnchor="middle" fontSize="11" fill="var(--color-muted)">{i}′</text>)}
        <path d={area} fill={COLOR.a} fillOpacity="0.25" clipPath={`url(#${id}-top)`} />
        <path d={area} fill={COLOR.b} fillOpacity="0.25" clipPath={`url(#${id}-bot)`} />
        <path d={line} fill="none" stroke="var(--color-ink)" strokeWidth="2" strokeLinejoin="round" />
        {changes.map((c) => <circle key={c} cx={x(c)} cy={y(diff[c])} r="4.5" fill="var(--color-ink)" stroke="var(--color-surface)" strokeWidth="2"><title>{t('pvp.changeAt', { min: c })}</title></circle>)}
        <line x1={x(marker)} x2={x(marker)} y1={8} y2={H - PADB} stroke="var(--color-accent)" strokeWidth="2" strokeDasharray="4 3" pointerEvents="none" />
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={8} y2={H - PADB} stroke="var(--color-muted)" strokeWidth="1" pointerEvents="none" />}
      </svg>
      {hover != null && hv != null && (
        <div className="pointer-events-none absolute top-0 rounded-md border border-line bg-bg px-2 py-1 text-[12px] text-ink shadow-lg"
          style={{ left: `${(x(hover) / W) * 100}%`, transform: `translateX(${hover > diff.length / 2 ? '-105%' : '5%'})` }}>
          {hv === 0 ? t('pvp.tipLevel', { min: hover }) : t('pvp.tip', { min: hover, name: hv > 0 ? names.a : names.b, v: short(hv) })}
        </div>
      )}
      <div className="mt-1 flex justify-between text-[11px]">
        <span className="text-accent">▲ {t('pvp.ahead', { name: names.a })}</span>
        <span className="text-ally">▼ {t('pvp.ahead', { name: names.b })}</span>
      </div>
    </div>
  );
}

export type { MetricGroup };
