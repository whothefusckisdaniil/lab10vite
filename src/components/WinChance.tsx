import { useState } from 'react';
import type { Hero } from '../types';
import type { PairEdge, WinChance as WinChanceData } from '../scoring/winChance';
import { WIN_SLOPE } from '../scoring/winChance';
import { useI18n } from '../i18n';
import { scoreTone } from './CandidateCard';
import { HeroPortrait } from './HeroPortrait';
import { SnowCap, Sparks, useSparkBurst } from '../season/NewYear';

/** Edge points → approximate points of win chance (slope of the logistic at 50%). */
const toChance = (edge: number) => edge * WIN_SLOPE * 25;
const signed = (v: number) => `${v > 0.05 ? '+' : v < -0.05 ? '−' : ''}${Math.abs(v).toFixed(1)}%`;
const tone = (v: number) => (v > 0.05 ? 'text-pos' : v < -0.05 ? 'text-neg' : 'text-muted');

type Part = 'heroes' | 'counters' | 'synergy';
const SHOWN_PAIRS = 4;

/**
 * Full 5 v 5 draft: "Your team 57% — 43% Enemy" with what drives it. Each of
 * the three parts opens its breakdown — the heroes, the 25 matchups, the
 * teammate pairs — and the breakdown adds up to the number on the tile.
 */
/** `festive`: the New Year look — snow on the card's edge, sparks when the chance goes over 60%. */
export function WinChance({ data, heroById, festive = false }: { data: WinChanceData | null; heroById: Map<number, Hero>; festive?: boolean }) {
  const i18n = useI18n();
  const { t } = i18n;
  const [open, setOpen] = useState<Part | null>(null);
  const burst = useSparkBurst(festive, data ? Math.round(data.chance * 100) : null);
  // the tables are still loading: the same card with placeholders, so nothing below moves when the numbers come
  if (!data) return <WinChanceLoading />;
  const you = Math.round(data.chance * 100);
  const name = (id: number) => { const h = heroById.get(id); return h ? i18n.heroName(h) : `#${id}`; };
  const parts: [Part, string, number][] = [
    ['heroes', t('win.heroes'), toChance(data.heroes)],
    ['counters', t('win.counters'), toChance(data.counters)],
    ['synergy', t('win.synergy'), toChance(data.synergy)],
  ];
  return (
    <section className="panel fade-up relative mb-5 p-4" aria-labelledby="win-title">
      {festive && <SnowCap />}
      {festive && burst > 0 && <Sparks key={burst} />}
      <h2 id="win-title" className="label">{t('win.title')}</h2>
      <div className="mt-2 flex items-end justify-between gap-3">
        <div>
          <div className="text-[11px] leading-[14px] text-ally">{t('win.you')}</div>
          <div className="tnum font-display text-[32px] font-bold leading-[38px] text-ally">{you}%</div>
        </div>
        <div className="text-right">
          <div className="text-[11px] leading-[14px] text-neg">{t('win.enemy')}</div>
          <div className="tnum font-display text-[32px] font-bold leading-[38px] text-neg">{100 - you}%</div>
        </div>
      </div>
      <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`${you}% — ${100 - you}%`}>
        <i className="block h-full bg-ally transition-[width] duration-500" style={{ width: `${you}%` }} />
        <i className="block h-full flex-1 bg-neg" />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {parts.map(([id, label, v]) => (
          <button key={id} type="button" onClick={() => setOpen((o) => (o === id ? null : id))}
            aria-expanded={open === id} aria-controls="win-detail"
            className={`panel-2 group px-2 py-2 text-center transition-colors hover:border-line-2 ${open === id ? '!border-accent' : ''}`}>
            <span className="block text-[11px] leading-[14px] text-muted">{label}</span>
            <span className={`tnum mt-0.5 block text-[15px] font-semibold ${scoreTone(v / 100)}`}>{signed(v)}</span>
            <span className={`mt-0.5 block text-[10px] leading-3 text-muted transition-colors group-hover:text-ink ${open === id ? '!text-accent' : ''}`}>
              {t(open === id ? 'win.d.hide' : 'win.d.more')} <span aria-hidden="true" className={`inline-block transition-transform ${open === id ? 'rotate-180' : ''}`}>▾</span>
            </span>
          </button>
        ))}
      </div>

      {open && (
        <div id="win-detail" role="region" aria-label={parts.find((p) => p[0] === open)![1]} className="fade-up @container mt-3 rounded-[14px] border border-line bg-surface-2/40 p-3">
          {open === 'heroes' && <HeroesDetail data={data} heroById={heroById} name={name} />}
          {open === 'counters' && <CountersDetail data={data} heroById={heroById} name={name} />}
          {open === 'synergy' && <SynergyDetail data={data} heroById={heroById} name={name} />}
          <p className="mt-3 text-[11px] leading-[14px] text-muted">{t('win.d.unit')}</p>
        </div>
      )}

      {(data.bestCounter || data.worstCounter) && (
        <div className="mt-3 space-y-0.5 text-[13px] leading-[18px] text-muted">
          {data.bestCounter && <p>{t('win.best', { a: name(data.bestCounter.a), b: name(data.bestCounter.b) })} <span className="tnum font-semibold text-pos">{signed(toChance(data.bestCounter.delta))}</span></p>}
          {data.worstCounter && <p>{t('win.worst', { a: name(data.worstCounter.a), b: name(data.worstCounter.b) })} <span className="tnum font-semibold text-neg">{signed(toChance(data.worstCounter.delta))}</span></p>}
        </div>
      )}
      <p className="mt-3 text-[11px] leading-[14px] text-muted">{t('win.note')}</p>
    </section>
  );
}

type DetailProps = { data: WinChanceData; heroById: Map<number, Hero>; name: (id: number) => string };

function Face({ id, heroById, size = 24 }: { id: number; heroById: Map<number, Hero>; size?: number }) {
  const h = heroById.get(id);
  return <span className="block flex-none overflow-hidden rounded" style={{ width: size, height: size }}>{h && <HeroPortrait hero={h} fill square={`${size}px`} />}</span>;
}

function Total({ label, v }: { label: string; v: number }) {
  return (
    <div className="mt-2 flex items-baseline justify-between border-t border-line pt-2 text-[13px]">
      <span className="font-semibold text-ink">{label}</span>
      <span className={`tnum font-bold ${tone(v)}`}>{signed(v)}</span>
    </div>
  );
}

/** Each hero against an average one (50%): yours add, the enemy's subtract. */
function HeroesDetail({ data, heroById, name }: DetailProps) {
  const { t } = useI18n();
  const side = (ours: boolean) => {
    const list = data.heroEdges.filter((h) => h.ours === ours).sort((a, b) => toChance(b.edge) - toChance(a.edge));
    return (
      <div className="min-w-0">
        <h3 className={`label mb-1.5 ${ours ? '!text-ally' : '!text-neg'}`}>{t(ours ? 'win.you' : 'win.enemy')}</h3>
        <ul className="grid gap-1">
          {list.map((h) => (
            <li key={h.id} className="flex items-center gap-2 text-[13px]">
              <Face id={h.id} heroById={heroById} />
              <span className="min-w-0 flex-1 truncate text-ink">{name(h.id)}</span>
              <span className="tnum text-[11px] text-muted">{t('win.d.wr', { v: h.winrate.toFixed(1) })}</span>
              <span className={`tnum w-12 text-right font-semibold ${tone(toChance(h.edge))}`}>{signed(toChance(h.edge))}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  };
  return (
    <>
      <p className="mb-2.5 text-[12px] leading-4 text-muted">{t('win.d.heroesLead')}</p>
      <div className="grid gap-3 @lg:grid-cols-2 @lg:gap-5">{side(true)}{side(false)}</div>
      <Total label={t('win.d.total')} v={toChance(data.heroes)} />
    </>
  );
}

/** The 25 matchups: rows are your heroes, columns the enemies. */
function CountersDetail({ data, heroById, name }: DetailProps) {
  const { t, lang } = useI18n();
  const team = [...new Set(data.heroEdges.filter((h) => h.ours).map((h) => h.id))];
  const enemies = [...new Set(data.heroEdges.filter((h) => !h.ours).map((h) => h.id))];
  const cell = new Map(data.pairs.map((p) => [`${p.a}:${p.b}`, p]));
  const max = Math.max(0.5, ...data.pairs.map((p) => Math.abs(toChance(p.delta))));
  const rowSum = (a: number) => enemies.reduce((s, b) => s + (cell.get(`${a}:${b}`)?.delta ?? 0), 0);
  const fmt = (v: number) => `${v > 0.05 ? '+' : v < -0.05 ? '−' : ''}${Math.abs(v).toFixed(1)}`;
  const games = (n: number) => n.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US');
  // tap (or hover) a cell: what it is and how many matches stand behind it
  const [sel, setSel] = useState<string | null>(data.pairs[0] ? `${data.pairs[0].a}:${data.pairs[0].b}` : null);
  const picked = sel ? cell.get(sel) : undefined;
  return (
    <>
      <p className="mb-2.5 text-[12px] leading-4 text-muted">{t('win.d.countersLead')}</p>
      <table className="tnum w-full table-fixed border-separate border-spacing-[3px] text-[11px] sm:text-[12px]">
        <thead>
          <tr>
            <th className="w-7 sm:w-8" aria-label={t('win.you')} />
            {enemies.map((b) => <th key={b} title={name(b)} className="pb-0.5"><span className="mx-auto block w-fit"><Face id={b} heroById={heroById} size={26} /></span></th>)}
            <th className="w-10 text-right font-semibold text-muted sm:w-12">Σ</th>
          </tr>
        </thead>
        <tbody>
          {team.map((a) => (
            <tr key={a}>
              <th title={name(a)} className="font-normal"><Face id={a} heroById={heroById} size={26} /></th>
              {enemies.map((b) => {
                const p = cell.get(`${a}:${b}`);
                if (!p) return <td key={b} className="rounded-md bg-surface/60 py-1.5 text-center text-muted" title={t('win.d.noData')}>—</td>;
                const v = toChance(p.delta);
                const k = Math.min(1, Math.abs(v) / max);
                const key = `${a}:${b}`;
                return (
                  <td key={b} title={`${t('win.d.vs', { a: name(a), b: name(b) })}: ${signed(v)} · ${t('win.d.games', { n: games(p.games) })}`}
                    onClick={() => setSel(key)} onMouseEnter={() => setSel(key)}
                    className={`cursor-pointer rounded-md py-1.5 text-center font-semibold ${Math.abs(v) <= 0.05 ? 'text-muted' : 'text-ink'} ${sel === key ? 'outline outline-2 outline-accent' : ''}`}
                    style={{ background: Math.abs(v) <= 0.05 ? 'var(--color-surface)' : `color-mix(in srgb, var(--color-${v > 0 ? 'pos' : 'neg'}) ${Math.round(12 + k * 48)}%, var(--color-surface))` }}>
                    {fmt(v)}
                  </td>
                );
              })}
              <td className={`pr-0.5 text-right font-semibold ${tone(toChance(rowSum(a)))}`}>{fmt(toChance(rowSum(a)))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {picked && (
        <p className="mt-1.5 min-h-[18px] text-[12px] leading-[18px] text-muted" aria-live="polite">
          <b className="font-semibold text-ink">{t('win.d.vs', { a: name(picked.a), b: name(picked.b) })}</b>: <span className={`tnum font-semibold ${tone(toChance(picked.delta))}`}>{signed(toChance(picked.delta))}</span> · {t('win.d.games', { n: games(picked.games) })}
        </p>
      )}
      <Total label={t('win.d.total')} v={toChance(data.counters)} />
    </>
  );
}

/** Teammate pairs on each side: yours add, the enemy's subtract. */
function SynergyDetail({ data, heroById, name }: DetailProps) {
  const { t } = useI18n();
  const [all, setAll] = useState(false);
  const sum = (l: PairEdge[]) => l.reduce((s, p) => s + p.delta, 0);
  const side = (ours: boolean) => {
    const list = ours ? data.synergyPairs.ours : data.synergyPairs.theirs;
    // the strongest either way first; the enemy's shown as what it does to you
    const sorted = [...list].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
    const shown = all ? sorted : sorted.slice(0, SHOWN_PAIRS);
    return (
      <div className="min-w-0">
        <h3 className={`label mb-1.5 ${ours ? '!text-ally' : '!text-neg'}`}>{t(ours ? 'win.d.ourPairs' : 'win.d.theirPairs')}</h3>
        {shown.length === 0 ? <p className="text-[12px] text-muted">{t('win.d.noData')}</p> : (
          <ul className="grid gap-1">
            {shown.map((p) => {
              const v = toChance(ours ? p.delta : -p.delta);
              return (
                <li key={`${p.a}-${p.b}`} className="flex items-center gap-2 text-[13px]">
                  <span className="flex flex-none -space-x-1"><Face id={p.a} heroById={heroById} /><Face id={p.b} heroById={heroById} /></span>
                  <span className="min-w-0 flex-1 truncate text-ink">{t('win.d.pair', { a: name(p.a), b: name(p.b) })}</span>
                  <span className={`tnum w-12 text-right font-semibold ${tone(v)}`}>{signed(v)}</span>
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-1.5 flex justify-between text-[12px] text-muted">
          <span>{t('win.d.sideSum')}</span>
          <span className={`tnum font-semibold ${tone(toChance(ours ? sum(list) : -sum(list)))}`}>{signed(toChance(ours ? sum(list) : -sum(list)))}</span>
        </div>
      </div>
    );
  };
  const more = Math.max(data.synergyPairs.ours.length, data.synergyPairs.theirs.length) > SHOWN_PAIRS;
  return (
    <>
      <p className="mb-2.5 text-[12px] leading-4 text-muted">{t('win.d.synergyLead')}</p>
      <div className="grid gap-3 @lg:grid-cols-2 @lg:gap-5">{side(true)}{side(false)}</div>
      {more && <button type="button" onClick={() => setAll((v) => !v)} className="btn btn-ghost btn-sm mt-2 w-full">{all ? t('win.d.less') : t('win.d.all', { n: data.synergyPairs.ours.length + data.synergyPairs.theirs.length })}</button>}
      <Total label={t('win.d.total')} v={toChance(data.synergy)} />
    </>
  );
}

/** The card's exact shape while the rank and synergy tables load (no layout shift when it fills in). */
function WinChanceLoading() {
  const { t } = useI18n();
  const dash = <span className="inline-block h-[30px] w-16 rounded-md bg-surface-2 align-middle" />;
  return (
    <section className="panel mb-5 p-4" aria-labelledby="win-title" aria-busy="true">
      <h2 id="win-title" className="label">{t('win.title')}</h2>
      <div className="mt-2 flex items-end justify-between gap-3">
        <div>
          <div className="text-[11px] leading-[14px] text-ally">{t('win.you')}</div>
          <div className="font-display text-[32px] font-bold leading-[38px]">{dash}</div>
        </div>
        <div className="text-right">
          <div className="text-[11px] leading-[14px] text-neg">{t('win.enemy')}</div>
          <div className="font-display text-[32px] font-bold leading-[38px]">{dash}</div>
        </div>
      </div>
      <div className="skeleton mt-2 h-2 rounded-full" />
      <div className="mt-3 grid grid-cols-3 gap-2">
        {(['win.heroes', 'win.counters', 'win.synergy'] as const).map((k) => (
          <div key={k} className="panel-2 px-2 py-2 text-center">
            <span className="block text-[11px] leading-[14px] text-muted">{t(k)}</span>
            <span className="mt-0.5 block text-[15px] font-semibold leading-[22px] text-muted">…</span>
            <span className="mt-0.5 block text-[10px] leading-3 text-muted">&nbsp;</span>
          </div>
        ))}
      </div>
      <div className="mt-3 space-y-0.5 text-[13px] leading-[18px] text-muted">
        <p>{t('win.best', { a: '…', b: '…' })}</p>
        <p>{t('win.worst', { a: '…', b: '…' })}</p>
      </div>
      <p className="mt-3 text-[11px] leading-[14px] text-muted">{t('win.note')}</p>
    </section>
  );
}
