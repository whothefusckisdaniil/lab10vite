import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Hero } from '../types';
import { localPortraitUrl } from '../components/HeroPortrait';
import { langPath } from '../i18n';
import type { WrappedData } from './api';
import type { RecordKind, Slide } from './story';
import { WRAPPED_CONFIG } from './stats';
import { HeroRender } from './HeroRender';
import { celebrate } from './fx';
import { rankName, type Fmt } from './strings';
import { quip, type JokeFamily } from './jokes';
import { Badges, Clock, Damage, Economy, HeroFacts, Items, Kda, Marathon, Moments, Months, Pool, QuizHero, QuizMore, Squad, Typical } from './slides2';

/** A caption with a wink (jokes.ts); nothing when no joke fits. */
export function Quip({ c, family, value, delay = 0, vars, nums }: { c: SlideCtx; family: JokeFamily; value: number; delay?: number; vars?: Record<string, string>; nums?: Record<string, number> }) {
  const text = quip(c.fmt.lang, family, value, c.seed, { v: c.fmt.int(Math.round(value)), ...vars }, nums);
  return text ? <p className="wr-quip wr-a" style={d(delay)}>{text}</p> : null;
}

/** Everything a slide needs besides its own numbers. */
export interface SlideCtx {
  data: WrappedData;
  heroById: Map<number, Hero>;
  fmt: Fmt;
  /** "Skip animation" pressed, or reduced motion: numbers land at once. */
  instant: boolean;
  /** The mode this screen is about, when the story has a part per mode ("Turbo"); null for the whole year. */
  tag: string | null;
  /** Item id → its key (for the icon) and English name; null while loading or unknown. */
  item: (id: number) => { key: string; name: string } | null;
  /** The player's seed: which joke variant a screen shows. */
  seed: number;
  /** Sound effects volume, 0–1; 0 when the music is off. */
  sound: number;
}

export const d = (ms: number) => ({ '--d': ms }) as CSSProperties;

/* ───────────── pieces ───────────── */

export const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** A number that counts up once when its slide opens. */
/** The number spins in like a slot-machine reel when its slide opens: each digit rolls and stops, left to right. */
export function CountUp({ value, format, delay = 0, duration = 1400, instant, onLand }: {
  value: number; format: (n: number) => string; delay?: number; duration?: number; instant: boolean;
  /** Called once when the last reel stops (not when the number shows at once). */
  onLand?: () => void;
}) {
  const text = format(value);
  if (instant) return <>{text}</>;
  return <Reels text={text} delay={delay} duration={duration} onLand={onLand} />;
}

const DIGITS = '0123456789';

function Reels({ text, delay, duration, onLand }: { text: string; delay: number; duration: number; onLand?: () => void }) {
  const chars = [...text];
  const digitsTotal = chars.filter((ch) => DIGITS.includes(ch)).length;
  const step = Math.min(140, (duration * 0.5) / Math.max(1, digitsTotal));
  const base = duration * 0.55;
  const landAt = delay + base + step * Math.max(0, digitsTotal - 1);
  const land = useRef(onLand);
  land.current = onLand;
  useEffect(() => {
    const t = window.setTimeout(() => land.current?.(), landAt);
    return () => window.clearTimeout(t);
  }, [landAt]);
  let k = 0;
  return (
    <span className="wr-num" role="text" aria-label={text}>
      {chars.map((ch, i) => {
        const digit = DIGITS.indexOf(ch);
        if (digit < 0) return <span key={i} className="cell" aria-hidden="true">{ch}</span>;
        const n = k++;
        const turns = 1 + Math.min(n, 3);
        return (
          <span key={i} className="cell reel" aria-hidden="true">
            <span className="ghost">{ch}</span>
            <span className="strip" style={{ '--to': `calc(-1.05em * ${turns * 10 + digit})`, animationDuration: `${base + step * n}ms`, animationDelay: `${delay}ms` } as CSSProperties}>
              {DIGITS.repeat(turns + 1).split('').map((x, j) => <span key={j}>{x}</span>)}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/** A hero portrait from our own origin, the CDN copy if it is missing. */
export function HeroArt({ hero, size = '', delay = 0, alt = '' }: { hero: Hero | undefined; size?: '' | 'sm' | 'md'; delay?: number; alt?: string }) {
  if (!hero) return null;
  return (
    <div className={`wr-hero ${size} wr-pop`} style={d(delay)}>
      <img src={localPortraitUrl(hero)} alt={alt} decoding="async" onError={(e) => { if (e.currentTarget.src !== hero.img) e.currentTarget.src = hero.img; }} />
    </div>
  );
}

export function Backdrop({ hero }: { hero: Hero | undefined }) {
  if (!hero) return null;
  return <div className="wr-backdrop" style={{ backgroundImage: `url(${localPortraitUrl(hero)})` }} aria-hidden="true" />;
}

export const Kicker = ({ children, delay = 0, tag = null }: { children: ReactNode; delay?: number; tag?: string | null }) => (
  <div className="wr-kicker wr-a" style={d(delay)}>{tag ? <><span className="wr-tag">{tag}</span> · </> : null}{children}</div>
);

/* ───────────── slides ───────────── */

function Intro({ c, onGo, musicToggle }: { c: SlideCtx; onGo: () => void; musicToggle: ReactNode }) {
  const { data, fmt } = c;
  const s = data.stats;
  const name = data.player.name;
  return (
    <div className="wr-inner wr-center">
      {data.player.avatar && <img src={data.player.avatar} alt="" width={88} height={88} className="wr-pop" style={{ borderRadius: 24, boxShadow: '0 0 0 2px rgba(255,200,110,.7), 0 20px 60px -20px rgba(255,180,58,.8)', ...d(0) }} />}
      <Kicker delay={150}>{fmt.t('intro.kicker', { year: s.year ?? '' })}</Kicker>
      <h1 className="wr-title wr-a" style={d(300)}>{name ? fmt.t('intro.titleName', { name, year: s.year ?? '' }) : fmt.t('intro.title', { year: s.year ?? '' })}</h1>
      <div className="wr-actions wr-a" style={d(700)}>
        <button type="button" className="wr-btn gold" onClick={onGo} data-nav="ignore">{fmt.t('intro.go')} →</button>
        {musicToggle}
      </div>
    </div>
  );
}

function Grind({ s, c }: { s: Extract<Slide, { kind: 'grind' }>; c: SlideCtx }) {
  const { fmt, instant } = c;
  return (
    <div className="wr-inner wr-center">
      <Kicker tag={c.tag}>{fmt.t('grind.kicker')}</Kicker>
      <div className="wr-big wr-a" style={d(150)}><CountUp value={s.matches} format={(n) => fmt.int(Math.round(n))} instant={instant} /></div>
      <h2 className="wr-title wr-a" style={{ fontSize: 'clamp(20px,5vw,30px)', ...d(300) }}>{fmt.t('grind.unit', {}, { n: s.matches })}</h2>
      {s.hours != null && c.seed % 2 === 1
        ? <Quip c={c} family="hours" value={s.hours} delay={400} vars={{ v: fmt.int(Math.round(s.hours / 24)), f: fmt.int(Math.round(s.hours / 2)) }} nums={{ v: Math.round(s.hours / 24), f: Math.round(s.hours / 2) }} />
        : <Quip c={c} family="matches" value={s.matches} delay={400} />}
      <div className="wr-stats">
        <div className="wr-card wr-a" style={d(500)}><span className="wr-label">{fmt.t('grind.wins')}</span><span className="wr-mid wr-pos"><CountUp value={s.wins} format={(n) => fmt.int(Math.round(n))} delay={500} instant={instant} /></span></div>
        <div className="wr-card wr-a" style={d(600)}><span className="wr-label">{fmt.t('grind.losses')}</span><span className="wr-mid wr-neg"><CountUp value={s.losses} format={(n) => fmt.int(Math.round(n))} delay={600} instant={instant} /></span></div>
        <div className="wr-card hl wr-a" style={d(700)}><span className="wr-label">{fmt.t('grind.winrate')}</span><span className="wr-mid wr-gold">{s.winrate != null ? <><CountUp value={s.winrate} format={(n) => fmt.pct(n)} delay={700} instant={instant} />%</> : '—'}</span></div>
      </div>
      {s.hours != null && (
        <div className="wr-card wr-a" style={{ width: '100%', ...d(900) }}>
          <span className="wr-label">{fmt.t('grind.hours')}</span>
          <span className="wr-mid"><CountUp value={s.hours} format={(n) => fmt.t('grind.hoursValue', { h: fmt.int(Math.round(n)) })} delay={900} instant={instant} /></span>
          <span className="wr-note">{fmt.t('grind.hoursNote')}{s.avgMinutes != null ? ` · ${fmt.t('grind.avg', { m: fmt.int(Math.round(s.avgMinutes)) })}` : ''}</span>
        </div>
      )}
      <div className="wr-actions wr-a" style={d(1100)}>
        <span className="wr-chip"><b>{fmt.t('grind.days', { n: fmt.int(s.days) }, { n: s.days })}</b></span>
        {s.streak && <span className="wr-chip"><b>{fmt.t('grind.streak', { n: s.streak.length })}</b></span>}
        {s.split && <span className="wr-chip">{fmt.t('mode.normal')}: <b>{fmt.int(s.split.normal)}</b></span>}
        {s.split && <span className="wr-chip">{fmt.t('mode.turbo')}: <b>{fmt.int(s.split.turbo)}</b></span>}
      </div>
      {s.streak && <p className="wr-note wr-a" style={d(1200)}>{fmt.t('grind.streakNote')}</p>}
    </div>
  );
}

/** The opening of a mode's own part: its totals and its share of the year. */
function Section({ s, c }: { s: Extract<Slide, { kind: 'section' }>; c: SlideCtx }) {
  const { fmt, instant } = c;
  const turbo = s.mode === 'turbo';
  return (
    <div className="wr-inner wr-center">
      <Kicker>{fmt.t(turbo ? 'section.turbo.kicker' : 'section.normal.kicker')}</Kicker>
      <h2 className="wr-title wr-a" style={d(120)}>{fmt.t(turbo ? 'section.turbo.title' : 'section.normal.title')}</h2>
      <div className="wr-big wr-a" style={d(250)}><CountUp value={s.matches} format={(n) => fmt.int(Math.round(n))} delay={250} instant={instant} /></div>
      <p className="wr-sub wr-a" style={d(400)}>{fmt.t(turbo ? 'section.turbo.unit' : 'section.normal.unit', { share: fmt.pct(s.share, 0) }, { n: s.matches })}</p>
      <div className="wr-stats">
        <div className="wr-card wr-a" style={d(550)}><span className="wr-label">{fmt.t('grind.wins')}</span><span className="wr-mid wr-pos"><CountUp value={s.wins} format={(n) => fmt.int(Math.round(n))} delay={550} instant={instant} /></span></div>
        <div className="wr-card wr-a" style={d(650)}><span className="wr-label">{fmt.t('grind.losses')}</span><span className="wr-mid wr-neg"><CountUp value={s.losses} format={(n) => fmt.int(Math.round(n))} delay={650} instant={instant} /></span></div>
        <div className="wr-card hl wr-a" style={d(750)}><span className="wr-label">{fmt.t('grind.winrate')}</span><span className="wr-mid wr-gold">{s.winrate != null ? <><CountUp value={s.winrate} format={(n) => fmt.pct(n)} delay={750} instant={instant} />%</> : '—'}</span></div>
      </div>
      {s.hours != null && <p className="wr-note wr-a" style={d(900)}>{fmt.t('grind.hours')}: {fmt.t('grind.hoursValue', { h: fmt.int(Math.round(s.hours)) })}</p>}
    </div>
  );
}

function Main({ s, c }: { s: Extract<Slide, { kind: 'main' }>; c: SlideCtx }) {
  const { fmt, heroById, instant } = c;
  const hero = heroById.get(s.hero.heroId);
  const lead = s.hero.winrate != null
    ? fmt.t('main.lead', { n: fmt.int(s.hero.matches), share: fmt.pct(s.hero.share, 0), wr: fmt.pct(s.hero.winrate) }, { n: s.hero.matches })
    : fmt.t('main.leadNoWr', { n: fmt.int(s.hero.matches), share: fmt.pct(s.hero.share, 0) }, { n: s.hero.matches });
  return (
    <div className="wr-inner wr-center">
      <Backdrop hero={hero} />
      <Kicker tag={c.tag}>{fmt.t('main.kicker')}</Kicker>
      <HeroRender hero={hero} delay={150} alt={hero?.name} />
      <h2 className="wr-title wr-a" style={d(600)}>{hero?.name ?? `#${s.hero.heroId}`}</h2>
      <p className="wr-sub wr-a" style={d(750)}>{lead}</p>
      {s.top.length > 1 && (
        <>
          <div className="wr-label wr-a" style={{ alignSelf: 'flex-start', ...d(900) }}>{fmt.t('main.top')}</div>
          <ol className="wr-list">
            {s.top.map((h, i) => {
              const hh = heroById.get(h.heroId);
              return (
                <li key={h.heroId} className="wr-row wr-a" style={d(950 + i * 90)}>
                  <span className="n">{i + 1}</span>
                  {hh ? <img src={localPortraitUrl(hh)} alt="" /> : <span />}
                  <span style={{ minWidth: 0, textAlign: 'left' }}><div className="name">{hh?.name ?? `#${h.heroId}`}</div><div className="meta">{h.winrate != null ? `${fmt.pct(h.winrate)}%` : '—'}</div></span>
                  <span className="val">{fmt.int(h.matches)}</span>
                </li>
              );
            })}
          </ol>
        </>
      )}
      <p className="wr-note wr-a" style={d(1500)}>{fmt.t('main.unique', { n: fmt.int(s.unique) }, { n: s.unique })}</p>
      {c.tag == null && <Quip c={c} family="loyal" value={s.hero.share} delay={1600} />}
    </div>
  );
}

function Strength({ s, c }: { s: Extract<Slide, { kind: 'strength' }>; c: SlideCtx }) {
  const { fmt, heroById, instant } = c;
  const hero = heroById.get(s.hero.heroId);
  const title = Math.abs(s.diff) < 1 ? 'strength.flat' : s.diff > 0 ? 'strength.up' : 'strength.down';
  const scale = Math.max(s.personal, s.base, 1);
  return (
    <div className="wr-inner wr-center">
      <Backdrop hero={hero} />
      <Kicker tag={c.tag}>{fmt.t('strength.kicker')}</Kicker>
      <HeroArt hero={hero} size="md" delay={100} alt={hero?.name} />
      <h2 className="wr-title wr-a" style={d(300)}>{hero?.name}: {fmt.t(title).toLowerCase()}</h2>
      <div className="wr-big wr-a" style={{ fontSize: 'clamp(56px,16vw,120px)', ...d(450) }}>
        <CountUp value={s.diff} format={(n) => fmt.t('strength.diff', { d: fmt.signed(n) })} delay={450} instant={instant} />
      </div>
      <div className="wr-vs">
        <div className="line wr-a" style={d(700)}>
          <span className="wr-label" style={{ textAlign: 'left' }}>{fmt.t('strength.you', { n: fmt.int(s.hero.matches) }, { n: s.hero.matches })}</span>
          <span className="wr-mid wr-gold" style={{ fontSize: 22 }}>{fmt.pct(s.personal)}%</span>
          <div className="track"><div className="fill gold wr-growx" style={{ width: `${(100 * s.personal) / scale}%`, ...d(800) }} /></div>
        </div>
        <div className="line wr-a" style={d(900)}>
          <span className="wr-label" style={{ textAlign: 'left' }}>{fmt.t('strength.avg')}</span>
          <span className="wr-mid" style={{ fontSize: 22 }}>{fmt.pct(s.base)}%</span>
          <div className="track"><div className="fill wr-growx" style={{ width: `${(100 * s.base) / scale}%`, ...d(1000) }} /></div>
        </div>
      </div>
      <p className="wr-note wr-a" style={d(1300)}>{fmt.t('strength.note')}</p>
    </div>
  );
}

function Best({ s, c }: { s: Extract<Slide, { kind: 'best' }>; c: SlideCtx }) {
  const { fmt, heroById, instant } = c;
  const hero = heroById.get(s.hero.heroId);
  return (
    <div className="wr-inner wr-center">
      <Backdrop hero={hero} />
      <Kicker tag={c.tag}>{fmt.t('best.kicker')}</Kicker>
      <HeroRender hero={hero} delay={150} alt={hero?.name} />
      <h2 className="wr-title wr-a" style={d(600)}>{hero?.name ?? `#${s.hero.heroId}`}</h2>
      {s.hero.winrate != null && <div className="wr-big wr-a" style={{ fontSize: 'clamp(56px,16vw,120px)', ...d(750) }}><CountUp value={s.hero.winrate} format={(n) => `${fmt.pct(n)}%`} delay={750} instant={instant} /></div>}
      <p className="wr-sub wr-a" style={d(900)}>{fmt.t('best.lead', { wr: fmt.pct(s.hero.winrate ?? 0), n: fmt.int(s.hero.matches) }, { n: s.hero.matches })}</p>
      <p className="wr-note wr-a" style={d(1100)}>{fmt.t('best.note', { min: WRAPPED_CONFIG.bestHeroMinGames })}</p>
    </div>
  );
}

function Rhythm({ s, c }: { s: Extract<Slide, { kind: 'rhythm' }>; c: SlideCtx }) {
  const { fmt, data } = c;
  const max = Math.max(1, ...s.months.map((m) => m.matches));
  const hour = s.topHour ? Number(s.topHour.key) : null;
  const short = (key: string) => fmt.month(key).slice(0, 3);
  return (
    <div className="wr-inner wr-center">
      <Kicker tag={c.tag}>{fmt.t('rhythm.kicker')}</Kicker>
      {s.topMonth && <h2 className="wr-title wr-a" style={d(150)}>{fmt.t('rhythm.title', { month: fmt.month(s.topMonth.key) })}</h2>}
      {s.topMonth && <p className="wr-sub wr-a" style={d(300)}>{fmt.t('rhythm.matches', { n: fmt.int(s.topMonth.matches) }, { n: s.topMonth.matches })}</p>}
      <div className="wr-bars" role="img" aria-label={s.months.map((m) => `${fmt.month(m.key)}: ${m.matches}`).join(', ')}>
        {s.months.map((m, i) => {
          const top = s.topMonth?.key === m.key;
          return (
            <div key={m.key} className={`col${top ? ' top' : ''}`}>
              {top && <span className="peak wr-a" style={d(500 + i * 60 + 500)}>{fmt.int(m.matches)}</span>}
              <div className="bar wr-grow" style={{ height: `${Math.max(2, (100 * m.matches) / max)}%`, ...d(450 + i * 60) }} />
              <span className="lab">{short(m.key)}</span>
            </div>
          );
        })}
      </div>
      <div className="wr-stats">
        {s.topWeekday && <div className="wr-card wr-a" style={d(1200)}><span className="wr-label">{fmt.t('rhythm.weekday')}</span><span className="wr-mid" style={{ fontSize: 'clamp(14px, 10cqi, 22px)' }}>{fmt.weekday(Number(s.topWeekday.key))}</span></div>}
        {hour != null && <div className="wr-card wr-a" style={d(1300)}><span className="wr-label">{fmt.t('rhythm.hour')}</span><span className="wr-mid" style={{ fontSize: 'clamp(16px,4.4vw,22px)' }}>{`${String(hour).padStart(2, '0')}:00`}</span></div>}
        <div className="wr-card wr-a" style={d(1400)}><span className="wr-label">{fmt.t('rhythm.days')}</span><span className="wr-mid" style={{ fontSize: 'clamp(16px,4.4vw,22px)' }}>{fmt.int(s.days)}</span></div>
      </div>
      {s.busiestDay && s.busiestDay.matches > 1 && (
        <p className="wr-sub wr-a" style={{ fontSize: 14, ...d(1500) }}>
          {fmt.t('rhythm.busiest', { date: dayLabel(fmt, s.busiestDay.key), n: fmt.int(s.busiestDay.matches) }, { n: s.busiestDay.matches })}
        </p>
      )}
      <p className="wr-note wr-a" style={d(1600)}>{fmt.t('rhythm.tz', { tz: data.stats.timeZone })}</p>
    </div>
  );
}

/** "2026-03-14" → "14 March" in the UI language (the key is already local to the zone). */
function dayLabel(fmt: Fmt, key: string): string {
  const [y, m, day] = key.split('-').map(Number);
  return fmt.date(Date.UTC(y, m - 1, day, 12) / 1000, 'UTC');
}

const recordValue = (fmt: Fmt, kind: RecordKind, v: number) =>
  kind === 'kda' ? fmt.pct(v, 1) : kind === 'longest' ? fmt.t('rec.minutes', { v: fmt.int(Math.round(v / 60)) }) : fmt.int(v);

function Legendary({ s, c }: { s: Extract<Slide, { kind: 'legendary' }>; c: SlideCtx }) {
  const { fmt, heroById, data, instant } = c;
  const r = s.headline.record;
  const hero = r.heroId != null ? heroById.get(r.heroId) : undefined;
  const heroName = hero?.name ?? '—';
  const headValue = s.headline.kind === 'longest' ? Math.round(r.value / 60) : r.value;
  const titleKey = `legend.${s.headline.kind}` as const;
  const matchHref = `${langPath(fmt.lang)}?match=${r.matchId}`;
  return (
    <div className="wr-inner wr-center">
      <Backdrop hero={hero} />
      <Kicker tag={c.tag}>{fmt.t('legend.kicker')}</Kicker>
      <HeroArt hero={hero} size="md" delay={100} alt={heroName} />
      <div className="wr-big wr-a" style={d(300)}>
        <CountUp value={headValue} format={(n) => (s.headline.kind === 'kda' ? fmt.pct(n, 1) : fmt.int(Math.round(n)))} delay={300} duration={1800} instant={instant} onLand={() => celebrate(c.sound)} />
      </div>
      <h2 className="wr-title wr-a" style={{ fontSize: 'clamp(20px,5vw,30px)', ...d(500) }}>
        {fmt.t(titleKey, { hero: heroName }, { v: headValue })}
      </h2>
      <p className="wr-note wr-a" style={d(600)}>{fmt.date(r.start, data.stats.timeZone)}</p>
      {s.others.length > 0 && (
        <div className="wr-stats two">
          {s.others.map((o, i) => {
            const h = o.record.heroId != null ? heroById.get(o.record.heroId) : undefined;
            return (
              <div key={o.kind} className="wr-card wr-a" style={d(800 + i * 110)}>
                <span className="wr-label">{fmt.t(`rec.${o.kind}` as const)}</span>
                <span className="wr-mid" style={{ fontSize: 'clamp(20px,5.5vw,28px)' }}>{recordValue(fmt, o.kind, o.record.value)}</span>
                <span className="wr-note">{h?.name ?? ''}</span>
              </div>
            );
          })}
        </div>
      )}
      <a className="wr-btn sm wr-a" style={d(1300)} href={matchHref} target="_blank" rel="noopener" data-nav="ignore">{fmt.t('legend.open')} ↗</a>
    </div>
  );
}

export function PersonCard({ c, id, title, line, delay }: { c: SlideCtx; id: number; title: string; line: string; delay: number }) {
  const p = c.data.people[id];
  return (
    <div className="wr-card wr-a" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, ...d(delay) }}>
      {p?.avatar ? <img src={p.avatar} alt="" width={48} height={48} style={{ borderRadius: 12, flex: 'none' }} /> : <span style={{ width: 48, height: 48, borderRadius: 12, background: 'rgba(255,255,255,.08)', flex: 'none' }} />}
      <span style={{ minWidth: 0, textAlign: 'left' }}>
        <div className="wr-label">{title}</div>
        <div style={{ fontWeight: 700, fontSize: 17, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p?.name ?? c.fmt.t('rivals.noName')}</div>
        <div className="wr-note" style={{ color: 'var(--wr-muted)' }}>{line}</div>
      </span>
    </div>
  );
}

export function EnemyCard({ c, heroId, title, wr, n, delay }: { c: SlideCtx; heroId: number; title: string; wr: number; n: number; delay: number }) {
  const h = c.heroById.get(heroId);
  return (
    <div className="wr-card wr-a" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, ...d(delay) }}>
      {h ? <img src={localPortraitUrl(h)} alt="" width={48} height={48} style={{ width: 48, height: 48, borderRadius: 12, objectFit: 'cover', flex: 'none' }} /> : null}
      <span style={{ minWidth: 0, textAlign: 'left' }}>
        <div className="wr-label">{title}</div>
        <div style={{ fontWeight: 700, fontSize: 17 }}>{h?.name ?? `#${heroId}`}</div>
        <div className="wr-note" style={{ color: 'var(--wr-muted)' }}>{c.fmt.t('rivals.vsHero', { wr: c.fmt.pct(wr), n: c.fmt.int(n) }, { n })}</div>
      </span>
    </div>
  );
}

function Rivals({ s, c }: { s: Extract<Slide, { kind: 'rivals' }>; c: SlideCtx }) {
  const { fmt } = c;
  let i = 0;
  const next = () => 250 + 140 * i++;
  return (
    <div className="wr-inner">
      <div className="wr-center" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Kicker tag={c.tag}>{fmt.t('rivals.kicker')}</Kicker>
        <h2 className="wr-title wr-a" style={d(120)}>{fmt.t('rivals.title')}</h2>
      </div>
      {s.teammate && <PersonCard c={c} id={s.teammate.accountId} title={fmt.t('rivals.teammate')} line={fmt.t('rivals.with', { n: fmt.int(s.teammate.games), wr: fmt.pct(s.teammate.winrate) }, { n: s.teammate.games })} delay={next()} />}
      {s.bestTeammate && <PersonCard c={c} id={s.bestTeammate.accountId} title={fmt.t('rivals.best')} line={fmt.t('rivals.with', { n: fmt.int(s.bestTeammate.games), wr: fmt.pct(s.bestTeammate.winrate) }, { n: s.bestTeammate.games })} delay={next()} />}
      {s.rival && <PersonCard c={c} id={s.rival.accountId} title={fmt.t('rivals.rival')} line={fmt.t('rivals.against', { n: fmt.int(s.rival.games), wr: fmt.pct(s.rival.winrate) }, { n: s.rival.games })} delay={next()} />}
      {s.enemy && <EnemyCard c={c} heroId={s.enemy.heroId} title={fmt.t('rivals.enemy')} wr={s.enemy.winrate} n={s.enemy.games} delay={next()} />}
      {s.easy && s.easy.heroId !== s.enemy?.heroId && <EnemyCard c={c} heroId={s.easy.heroId} title={fmt.t('rivals.easy')} wr={s.easy.winrate} n={s.easy.games} delay={next()} />}
      {(s.teammate || s.rival) && <p className="wr-note wr-a" style={{ textAlign: 'center', ...d(next()) }}>{fmt.t('rivals.note')}</p>}
    </div>
  );
}

function RankMedal({ tier, label, fmt, delay, hl }: { tier: number; label: string; fmt: Fmt; delay: number; hl?: boolean }) {
  const medal = ['herald', 'guardian', 'crusader', 'archon', 'legend', 'ancient', 'divine', 'immortal'][Math.floor(tier / 10) - 1];
  return (
    <div className={`wr-card wr-a${hl ? ' hl' : ''}`} style={{ alignItems: 'center', textAlign: 'center', ...d(delay) }}>
      {medal && <img src={`${import.meta.env.BASE_URL}ranks/${medal}.webp`} alt="" width={56} height={56} style={{ width: 56, height: 56, objectFit: 'contain' }} />}
      <span style={{ fontWeight: 700, fontSize: 14 }}>{rankName(fmt, tier) ?? '—'}</span>
      <span className="wr-label" style={{ fontSize: 10 }}>{label}</span>
    </div>
  );
}

function Evolution({ s, c }: { s: Extract<Slide, { kind: 'evolution' }>; c: SlideCtx }) {
  const { fmt, instant } = c;
  const title = s.change == null ? 'evo.rankTitle' : Math.abs(s.change) < 1 ? 'evo.flat' : s.change > 0 ? 'evo.up' : 'evo.down';
  const a = s.first.winrate ?? 0, b = s.second.winrate ?? 0;
  const scale = Math.max(a, b, 1);
  return (
    <div className="wr-inner wr-center">
      <Kicker tag={c.tag}>{fmt.t('evo.kicker')}</Kicker>
      <h2 className="wr-title wr-a" style={d(150)}>{fmt.t(title)}</h2>
      {s.change != null && (
        <>
          <div className="wr-big wr-a" style={{ fontSize: 'clamp(52px,15vw,110px)', ...d(300) }}>
            <CountUp value={s.change} format={(n) => fmt.t('evo.change', { d: fmt.signed(n) })} delay={300} instant={instant} />
          </div>
          <div className="wr-vs">
            {[
              { k: 'evo.first' as const, v: a, n: s.first.wins + s.first.losses, gold: false },
              { k: 'evo.second' as const, v: b, n: s.second.wins + s.second.losses, gold: true },
            ].map((x, i) => (
              <div key={x.k} className="line wr-a" style={d(600 + i * 150)}>
                <span className="wr-label" style={{ textAlign: 'left' }}>{fmt.t(x.k)} · {fmt.int(x.n)}</span>
                <span className={`wr-mid${x.gold ? ' wr-gold' : ''}`} style={{ fontSize: 22 }}>{fmt.pct(x.v)}%</span>
                <div className="track"><div className={`fill${x.gold ? ' gold' : ''} wr-growx`} style={{ width: `${(100 * x.v) / scale}%`, ...d(700 + i * 150) }} /></div>
              </div>
            ))}
          </div>
        </>
      )}
      {s.rank && (
        <div className="wr-stats">
          <RankMedal tier={s.rank.first} label={fmt.t('evo.rankStart')} fmt={fmt} delay={1000} />
          <RankMedal tier={s.rank.peak} label={fmt.t('evo.rankPeak')} fmt={fmt} delay={1120} hl />
          <RankMedal tier={s.rank.last} label={fmt.t('evo.rankEnd')} fmt={fmt} delay={1240} />
        </div>
      )}
    </div>
  );
}

export function archetypeWhy(c: SlideCtx, id: string, value: number): string {
  const main = c.data.stats.heroes.main;
  const hero = main ? c.heroById.get(main.heroId)?.name ?? '' : '';
  return c.fmt.t(`arch.${id}.why` as 'arch.loyalist.why', { v: c.fmt.int(value), hero });
}

function Legacy({ s, c, poster, actions }: { s: Extract<Slide, { kind: 'legacy' }>; c: SlideCtx; poster: string | null; actions: ReactNode }) {
  const { fmt, data } = c;
  const main = data.stats.heroes.main;
  const hero = main ? c.heroById.get(main.heroId) : undefined;
  return (
    <div className="wr-inner wr-center">
      <Backdrop hero={hero} />
      <Kicker tag={c.tag}>{fmt.t('legacy.kicker', { year: data.stats.year ?? '' })}</Kicker>
      <div className="wr-badge wr-pop" style={d(150)}>
        <div className="wr-label" style={{ color: 'var(--wr-gold)' }}>{data.player.name ?? ''}</div>
        <div className="wr-title" style={{ marginTop: 6 }}>{fmt.t(`arch.${s.archetype.id}` as 'arch.loyalist')}</div>
        <p className="wr-sub" style={{ marginTop: 8 }}>{archetypeWhy(c, s.archetype.id, s.archetype.value)}</p>
      </div>
      {poster && <div className="wr-poster wr-a" style={d(600)}><img src={poster} alt="" /></div>}
      <div className="wr-a" style={{ width: '100%', ...d(800) }}>{actions}</div>
      <p className="wr-note wr-a" style={d(1000)}>{fmt.t('note.source')}</p>
    </div>
  );
}

/** One slide by kind. */
export function SlideView({ slide, c, onGo, musicToggle, poster, legacyActions }: {
  slide: Slide; c: SlideCtx; onGo: () => void; musicToggle: ReactNode; poster: string | null; legacyActions: ReactNode;
}) {
  switch (slide.kind) {
    case 'intro': return <Intro c={c} onGo={onGo} musicToggle={musicToggle} />;
    case 'section': return <Section s={slide} c={c} />;
    case 'quizMore': return <QuizMore s={slide} c={c} />;
    case 'quizHero': return <QuizHero s={slide} c={c} />;
    case 'kda': return <Kda s={slide} c={c} />;
    case 'damage': return <Damage s={slide} c={c} />;
    case 'economy': return <Economy s={slide} c={c} />;
    case 'pool': return <Pool s={slide} c={c} />;
    case 'months': return <Months s={slide} c={c} />;
    case 'heroFacts': return <HeroFacts s={slide} c={c} />;
    case 'items': return <Items s={slide} c={c} />;
    case 'clock': return <Clock s={slide} c={c} />;
    case 'marathon': return <Marathon s={slide} c={c} />;
    case 'moments': return <Moments s={slide} c={c} />;
    case 'squad': return <Squad s={slide} c={c} />;
    case 'typical': return <Typical s={slide} c={c} />;
    case 'badges': return <Badges s={slide} c={c} />;
    case 'grind': return <Grind s={slide} c={c} />;
    case 'main': return <Main s={slide} c={c} />;
    case 'strength': return <Strength s={slide} c={c} />;
    case 'best': return <Best s={slide} c={c} />;
    case 'rhythm': return <Rhythm s={slide} c={c} />;
    case 'legendary': return <Legendary s={slide} c={c} />;
    case 'rivals': return <Rivals s={slide} c={c} />;
    case 'evolution': return <Evolution s={slide} c={c} />;
    case 'legacy': return <Legacy s={slide} c={c} poster={poster} actions={legacyActions} />;
  }
}
