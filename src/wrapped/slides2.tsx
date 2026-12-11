import { useState, type CSSProperties } from 'react';
import { localPortraitUrl } from '../components/HeroPortrait';
import type { Slide } from './story';
import { dealOrder, type Badge, type BadgeId } from './story';
import type { Moment, Sum } from './extras';
import { CountUp, d, EnemyCard, Kicker, PersonCard, Quip, reducedMotion, type SlideCtx } from './slides';
import { playFlip } from './sfx';
import { shakeScreen } from './fx';
import type { WrappedKey } from './strings';

/**
 * The extra screens of the year (sums, quizzes, heroes, items, clock,
 * moments, squad, typical match, badges). Same pieces as slides.tsx.
 */

type S<K extends Slide['kind']> = { s: Extract<Slide, { kind: K }>; c: SlideCtx };

const ITEM_CDN = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/items';

function ItemIcon({ c, id, size = 44 }: { c: SlideCtx; id: number; size?: number }) {
  const it = c.item(id);
  if (!it) return <span className="wr-item ph" style={{ width: size * 1.36, height: size }} />;
  return <img className="wr-item" src={`${ITEM_CDN}/${it.key}.png`} alt="" width={Math.round(size * 1.36)} height={size} loading="lazy" />;
}
const itemName = (c: SlideCtx, id: number) => c.item(id)?.name ?? `#${id}`;

function HeroMini({ c, id, size = 40 }: { c: SlideCtx; id: number; size?: number }) {
  const h = c.heroById.get(id);
  if (!h) return <span className="wr-mini ph" style={{ width: size, height: size }} />;
  return <img className="wr-mini" src={localPortraitUrl(h)} alt="" width={size} height={size} style={{ width: size, height: size }} loading="lazy" onError={(e) => { if (e.currentTarget.src !== h.img) e.currentTarget.src = h.img; }} />;
}
const heroName = (c: SlideCtx, id: number | null) => (id != null ? c.heroById.get(id)?.name ?? `#${id}` : '—');

function ByN({ c, sum, total, delay }: { c: SlideCtx; sum: { n: number }; total: number; delay: number }) {
  if (sum.n >= total) return null;
  return <p className="wr-note wr-a" style={d(delay)}>{c.fmt.t('note.byN', { n: c.fmt.int(sum.n) }, { n: sum.n })}</p>;
}

function Stat({ label, children, delay, hl, wide }: { label: string; children: React.ReactNode; delay: number; hl?: boolean; wide?: boolean }) {
  return (
    <div className={`wr-card wr-a${hl ? ' hl' : ''}`} style={{ ...(wide ? { gridColumn: '1 / -1' } : null), ...d(delay) }}>
      <span className="wr-label">{label}</span>
      <span className="wr-mid">{children}</span>
    </div>
  );
}

/* ───────────── quizzes ───────────── */

/** "Guess!" — big enough that nobody takes the quiz for one more stat. */
function GuessTag({ c }: { c: SlideCtx }) {
  return <div className="wr-guess wr-pop" style={d(0)}><span aria-hidden="true">🎯</span>{c.fmt.t('quiz.kicker')}</div>;
}

export function QuizMore({ s, c }: S<'quizMore'>) {
  const { fmt } = c;
  const [pick, setPick] = useState<'more' | 'less' | null>(null);
  const right = s.value > s.guess ? 'more' : 'less';
  const show = (n: number) => (s.metric === 'heroDamage' ? fmt.compact(n) : fmt.int(n));
  return (
    <div className="wr-inner wr-center">
      <GuessTag c={c} />
      <h2 className="wr-title wr-a" style={d(150)}>{fmt.t(`quiz.more.${s.metric}` as WrappedKey, { g: show(s.guess) })}</h2>
      <div className="wr-actions wr-a" style={d(350)} data-nav="ignore">
        {(['more', 'less'] as const).map((k) => (
          <button
            key={k} type="button" disabled={pick != null}
            className={`wr-btn wr-quizbtn${pick == null ? (k === 'more' ? ' gold' : '') : k === right ? ' ok' : pick === k ? ' bad' : ''}`}
            onClick={() => setPick(k)}
          >
            {k === 'more' ? '▲' : '▼'} {fmt.t(k === 'more' ? 'quiz.more' : 'quiz.less')}
          </button>
        ))}
      </div>
      {pick ? (
        <div className="wr-pop" style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center' }}>
          <div className={`wr-verdict ${pick === right ? 'ok' : 'bad'}`}>{fmt.t(pick === right ? 'quiz.right' : 'quiz.wrong')}</div>
          <p className="wr-sub">{fmt.t('quiz.answer', { v: show(s.value) })}</p>
        </div>
      ) : (
        <p className="wr-note wr-a" style={d(600)}>{fmt.t('quiz.hint')}</p>
      )}
    </div>
  );
}

export function QuizHero({ s, c }: S<'quizHero'>) {
  const { fmt, heroById } = c;
  const [pick, setPick] = useState<number | null>(null);
  const answer = heroById.get(s.answer);
  return (
    <div className="wr-inner wr-center">
      <GuessTag c={c} />
      <h2 className="wr-title wr-a" style={d(150)}>{fmt.t('quiz.hero')}</h2>
      <div className="wr-quizgrid" data-nav="ignore">
        {s.options.map((id, i) => {
          const h = heroById.get(id);
          const state = pick == null ? '' : id === s.answer ? ' ok' : id === pick ? ' bad' : ' dim';
          return (
            <button key={id} type="button" className={`wr-quizhero wr-a${state}`} style={d(300 + i * 90)} disabled={pick != null} onClick={() => setPick(id)}>
              {h && <img src={localPortraitUrl(h)} alt="" />}
              <span>{h?.name ?? `#${id}`}</span>
            </button>
          );
        })}
      </div>
      {pick != null ? (
        <div className={`wr-verdict wr-pop ${pick === s.answer ? 'ok' : 'bad'}`}>
          {fmt.t(pick === s.answer ? 'quiz.heroRight' : 'quiz.heroWrong', { hero: answer?.name ?? '' })}
        </div>
      ) : (
        <p className="wr-note wr-a" style={d(700)}>{fmt.t('quiz.hint')}</p>
      )}
    </div>
  );
}

/* ───────────── sums ───────────── */

export function Kda({ s, c }: S<'kda'>) {
  const { fmt, instant } = c;
  const total = c.data.stats.totals.matches;
  const card = (label: string, sum: Sum, cls: string, delay: number) => (
    <div className="wr-card wr-a" style={d(delay)}>
      <span className="wr-label">{label}</span>
      <span className={`wr-mid ${cls}`}><CountUp value={sum.total} format={(n) => fmt.int(Math.round(n))} delay={delay} instant={instant} /></span>
    </div>
  );
  return (
    <div className="wr-inner wr-center">
      <Kicker>{fmt.t('kda.kicker')}</Kicker>
      <h2 className="wr-title wr-a" style={d(120)}>{fmt.t('kda.title')}</h2>
      <div className="wr-stats">
        {card(fmt.t('kda.kills'), s.kills, 'wr-pos', 300)}
        {card(fmt.t('kda.deaths'), s.deaths, 'wr-neg', 420)}
        {card(fmt.t('kda.assists'), s.assists, 'wr-gold', 540)}
      </div>
      {s.deathless >= 20
        ? <Quip c={c} family="deathless" value={s.deathless} delay={750} />
        : s.deaths.total > s.kills.total
          ? <Quip c={c} family="deaths" value={s.deaths.total} delay={750} />
          : <Quip c={c} family="kills" value={s.kills.total} delay={750} />}
      {s.deathlessN > 0 && (
        <div className="wr-actions wr-a" style={d(1100)}>
          <span className="wr-chip"><b>{fmt.t('kda.deathless', { n: fmt.int(s.deathless) }, { n: s.deathless })}</b></span>
        </div>
      )}
      {s.worst && s.worst.deaths != null && (
        <p className="wr-sub wr-a" style={{ fontSize: 14, ...d(1350) }}>{fmt.t('kda.worst', { d: fmt.int(s.worst.deaths), hero: heroName(c, s.worst.heroId) }, { d: s.worst.deaths })}</p>
      )}
      <ByN c={c} sum={s.kills} total={total} delay={1450} />
    </div>
  );
}

export function Damage({ s, c }: S<'damage'>) {
  const { fmt, instant } = c;
  const moon = s.heroDamage.total / 384400;
  // one caption per screen: mostly the Moon; a big healer or pusher sometimes hears about that instead
  const side = s.healing.n > 0 && s.healing.total >= 200000 && c.seed % 3 === 0 ? 'healing'
    : s.towerDamage.n > 0 && s.towerDamage.total >= 300000 && c.seed % 3 === 1 ? 'towerDamage' : null;
  return (
    <div className="wr-inner wr-center">
      <Kicker>{fmt.t('damage.kicker')}</Kicker>
      <div className="wr-big wr-a" style={{ fontSize: 'clamp(40px,12vw,104px)', ...d(150) }}>
        <CountUp value={s.heroDamage.total} format={(n) => fmt.int(Math.round(n))} delay={150} duration={1800} instant={instant} />
      </div>
      <h2 className="wr-title wr-a" style={{ fontSize: 'clamp(20px,5vw,30px)', ...d(300) }}>{fmt.t('damage.title')}</h2>
      {!side && <Quip c={c} family="heroDamage" value={moon} delay={600} vars={{ v: fmt.pct(moon, moon < 10 ? 1 : 0) }} nums={{ v: moon < 10 ? Math.round(moon * 10) / 10 : Math.round(moon) }} />}
      <div className="wr-stats two">
        {s.towerDamage.n > 0 && <Stat label={fmt.t('damage.towers')} delay={800}>{fmt.int(Math.round(s.towerDamage.total))}</Stat>}
        {s.healing.n > 0 && <Stat label={fmt.t('damage.healing')} delay={900}>{fmt.int(Math.round(s.healing.total))}</Stat>}
      </div>
      {side && <Quip c={c} family={side} value={side === 'healing' ? s.healing.total : s.towerDamage.total} delay={1050} />}
      <ByN c={c} sum={s.heroDamage} total={c.data.stats.totals.matches} delay={1300} />
    </div>
  );
}

export function Economy({ s, c }: S<'economy'>) {
  const { fmt, instant } = c;
  // one caption: about the gold, or (under the cards) about creeps when that is the bigger story
  const side = s.denies.n > 0 && s.denies.total >= 5000 && c.seed % 2 === 0 ? 'denies'
    : s.lastHits.n > 0 && (s.gold.n === 0 || (s.lastHits.total >= 50000 && c.seed % 3 === 1)) ? 'lastHits' : null;
  return (
    <div className="wr-inner wr-center">
      <Kicker>{fmt.t('eco.kicker')}</Kicker>
      {s.gold.n > 0 && (
        <>
          <div className="wr-big wr-a" style={{ fontSize: 'clamp(40px,12vw,104px)', ...d(150) }}>
            <CountUp value={s.gold.total} format={(n) => fmt.int(Math.round(n))} delay={150} duration={1800} instant={instant} />
          </div>
          <h2 className="wr-title wr-a" style={{ fontSize: 'clamp(20px,5vw,30px)', ...d(300) }}>{fmt.t('eco.title')}</h2>
          <p className="wr-note wr-a" style={d(400)}>{fmt.t('eco.approx')}</p>
          {!side && <Quip c={c} family="gold" value={s.gold.total} delay={600} />}
        </>
      )}
      <div className="wr-stats">
        {s.xp.n > 0 && <Stat label={fmt.t('eco.xp')} delay={800}>{fmt.compact(s.xp.total)}</Stat>}
        {s.lastHits.n > 0 && <Stat label={fmt.t('eco.lastHits')} delay={900}>{fmt.int(s.lastHits.total)}</Stat>}
        {s.denies.n > 0 && <Stat label={fmt.t('eco.denies')} delay={1000}>{fmt.int(s.denies.total)}</Stat>}
      </div>
      {side && <Quip c={c} family={side} value={side === 'denies' ? s.denies.total : s.lastHits.total} delay={1100} />}
      <ByN c={c} sum={s.gold.n ? s.gold : s.lastHits} total={c.data.stats.totals.matches} delay={1400} />
    </div>
  );
}

/* ───────────── heroes ───────────── */

const ATTR_COLORS = { str: '#e5533d', agi: '#3fbf6a', int: '#3c8ce7', all: '#e9b949' } as const;

export function Pool({ s, c }: S<'pool'>) {
  const { fmt } = c;
  const max = Math.max(1, s.all[0]?.matches ?? 1);
  const shown = s.all.slice(0, 60);
  const attrTotal = Math.max(1, s.attrs.str + s.attrs.agi + s.attrs.int + s.attrs.all);
  const atk = Math.max(1, s.melee + s.ranged);
  return (
    <div className="wr-inner wr-center">
      <Kicker>{fmt.t('pool.kicker')}</Kicker>
      <h2 className="wr-title wr-a" style={d(120)}>{fmt.t('pool.title', { n: fmt.int(s.unique) }, { n: s.unique })}</h2>
      <Quip c={c} family="pool" value={s.unique} delay={220} />
      <div className="wr-pool">
        {shown.map((h, i) => {
          const hero = c.heroById.get(h.heroId);
          const k = h.matches / max;
          return (
            <span key={h.heroId} className={`wr-pooltile wr-pop${i < 3 ? ' top' : ''}`} title={`${hero?.name ?? ''}: ${h.matches}`} style={{ opacity: 0.35 + 0.65 * Math.sqrt(k), ...d(200 + Math.min(i, 40) * 25) }}>
              {hero && <img src={localPortraitUrl(hero)} alt="" loading="lazy" />}
            </span>
          );
        })}
        {s.all.length > shown.length && <span className="wr-pooltile more">+{s.all.length - shown.length}</span>}
      </div>
      <p className="wr-note wr-a" style={d(1200)}>{fmt.t('pool.legend')}</p>
      <div className="wr-split wr-a" style={d(1300)} role="img" aria-label={(['str', 'agi', 'int', 'all'] as const).map((a) => `${fmt.t(`pool.attr.${a}` as WrappedKey)} ${Math.round((100 * s.attrs[a]) / attrTotal)}%`).join(', ')}>
        {(['str', 'agi', 'int', 'all'] as const).map((a) => s.attrs[a] > 0 && <span key={a} style={{ flexGrow: s.attrs[a], background: ATTR_COLORS[a] }} />)}
      </div>
      <div className="wr-legend wr-a" style={d(1350)}>
        {(['str', 'agi', 'int', 'all'] as const).filter((a) => s.attrs[a] > 0).map((a) => (
          <span key={a}><i style={{ background: ATTR_COLORS[a] }} />{fmt.t(`pool.attr.${a}` as WrappedKey)} {Math.round((100 * s.attrs[a]) / attrTotal)}%</span>
        ))}
      </div>
      <div className="wr-actions wr-a" style={d(1450)}>
        <span className="wr-chip">{fmt.t('pool.melee')}: <b>{Math.round((100 * s.melee) / atk)}%</b></span>
        <span className="wr-chip">{fmt.t('pool.ranged')}: <b>{Math.round((100 * s.ranged) / atk)}%</b></span>
        {s.once > 0 && <span className="wr-chip"><b>{fmt.t('pool.once', { n: fmt.int(s.once) }, { n: s.once })}</b></span>}
      </div>
    </div>
  );
}

export function Months({ s, c }: S<'months'>) {
  const { fmt } = c;
  return (
    <div className="wr-inner wr-center">
      <Kicker>{fmt.t('months.kicker')}</Kicker>
      <h2 className="wr-title wr-a" style={d(120)}>{fmt.t('months.title')}</h2>
      <div className="wr-months">
        {s.months.map((m, i) => (
          <div key={m.key} className="wr-month wr-pop" style={d(250 + i * 110)}>
            <span className="wr-label">{fmt.month(m.key).slice(0, 3)}</span>
            <HeroMini c={c} id={m.heroId} size={52} />
            <span className="nm">{heroName(c, m.heroId)}</span>
            <span className="wr-note">{fmt.int(m.matches)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HeroFacts({ s, c }: S<'heroFacts'>) {
  const { fmt } = c;
  const tz = c.data.stats.timeZone;
  return (
    <div className="wr-inner">
      <div className="wr-center" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Kicker>{fmt.t('facts.kicker')}</Kicker>
      </div>
      {s.curse && (
        <div className="wr-card wr-a wr-row2" style={d(200)}>
          <HeroMini c={c} id={s.curse.heroId} size={56} />
          <span style={{ minWidth: 0 }}>
            <div className="wr-label">{fmt.t('facts.curse')}</div>
            <div className="nm">{heroName(c, s.curse.heroId)}</div>
            <div className="wr-note">{fmt.t('best.lead', { wr: fmt.pct(s.curse.winrate), n: fmt.int(s.curse.matches) }, { n: s.curse.matches })}</div>
          </span>
        </div>
      )}
      {s.curse && <Quip c={c} family="curse" value={s.curse.winrate} delay={350} />}
      {s.discovery && (
        <div className="wr-card wr-a wr-row2" style={d(500)}>
          <HeroMini c={c} id={s.discovery.heroId} size={56} />
          <span style={{ minWidth: 0 }}>
            <div className="wr-label">{fmt.t('facts.discovery')}</div>
            <div className="nm">{heroName(c, s.discovery.heroId)}</div>
            <div className="wr-note">{fmt.t('facts.discoveryLine', { date: fmt.date(s.discovery.first, tz), n: fmt.int(s.discovery.matches) }, { n: s.discovery.matches })}</div>
          </span>
        </div>
      )}
      {s.once.length >= 3 && (
        <div className="wr-card wr-a" style={d(750)}>
          <span className="wr-label">{fmt.t('facts.once')}</span>
          <div className="wr-minis">
            {s.once.slice(0, 12).map((id) => <HeroMini key={id} c={c} id={id} size={36} />)}
            {s.once.length > 12 && <span className="wr-note">+{s.once.length - 12}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────────── items ───────────── */

export function Items({ s, c }: S<'items'>) {
  const { fmt } = c;
  const fav = s.favourite;
  const rapier = s.rare.find((r) => r.key === 'rapier');
  const line = (it: { matches: number; winrate: number | null }) => fmt.t('items.wrLine', { wr: fmt.pct(it.winrate ?? 0), n: fmt.int(it.matches) }, { n: it.matches });
  return (
    <div className="wr-inner wr-center">
      <Kicker>{fmt.t('items.kicker')}</Kicker>
      <div className="wr-pop" style={d(150)}><ItemIcon c={c} id={fav.itemId} size={84} /></div>
      <div className="wr-label wr-a" style={d(300)}>{fmt.t('items.favourite')}</div>
      <h2 className="wr-title wr-a" style={d(350)}>{itemName(c, fav.itemId)}</h2>
      <p className="wr-sub wr-a" style={{ fontSize: 15, ...d(450) }}>{fmt.t('items.favLine', { n: fmt.int(fav.matches), wr: fmt.pct(fav.winrate ?? 0) }, { n: fav.matches })}</p>
      {!rapier && <Quip c={c} family="item" value={fav.matches} delay={550} />}
      <div className="wr-stats two wr-pair" style={{ width: '100%' }}>
        {s.winner && (
          <div className="wr-card hl wr-a wr-row2" style={d(700)}>
            <ItemIcon c={c} id={s.winner.itemId} size={34} />
            <span style={{ minWidth: 0 }}><div className="wr-label">{fmt.t('items.winner')}</div><div className="nm">{itemName(c, s.winner.itemId)}</div><div className="wr-note">{line(s.winner)}</div></span>
          </div>
        )}
        {s.trap && (
          <div className="wr-card wr-a wr-row2" style={d(800)}>
            <ItemIcon c={c} id={s.trap.itemId} size={34} />
            <span style={{ minWidth: 0 }}><div className="wr-label">{fmt.t('items.trap')}</div><div className="nm">{itemName(c, s.trap.itemId)}</div><div className="wr-note">{line(s.trap)}</div></span>
          </div>
        )}
      </div>
      {s.rare.length > 0 && (
        <>
          <div className="wr-label wr-a" style={d(1000)}>{fmt.t('items.rare')}</div>
          <div className="wr-actions wr-a" style={d(1050)}>
            {s.rare.map((r) => (
              <span key={r.itemId} className="wr-chip"><ItemIcon c={c} id={r.itemId} size={18} /> {itemName(c, r.itemId)} <b>{fmt.t('items.times', { n: fmt.int(r.matches) })}</b></span>
            ))}
          </div>
          {rapier && <Quip c={c} family="rapier" value={rapier.matches} delay={1150} />}
        </>
      )}
      {s.neutral && (
        <div className="wr-chip wr-a" style={d(1250)}><ItemIcon c={c} id={s.neutral.itemId} size={18} /> {fmt.t('items.neutral')}: <b>{itemName(c, s.neutral.itemId)}</b> {fmt.t('items.times', { n: fmt.int(s.neutral.matches) })}</div>
      )}
      <p className="wr-note wr-a" style={d(1350)}>{fmt.t('items.note')}</p>
    </div>
  );
}

/* ───────────── clock, marathon, moments ───────────── */

export function Clock({ s, c }: S<'clock'>) {
  const { fmt } = c;
  const tz = c.data.stats.timeZone;
  const max = Math.max(1, ...s.heatmap.flat());
  const latest = s.latest;
  return (
    <div className="wr-inner wr-center">
      <Kicker>{fmt.t('clock.kicker')}</Kicker>
      <h2 className="wr-title wr-a" style={d(120)}>{fmt.t('clock.title')}</h2>
      <div className="wr-heat wr-a" style={d(250)} role="img" aria-label={fmt.t('clock.title')}>
        {s.heatmap.map((row, w) => (
          <div key={w} className="r">
            <span className="wd">{fmt.weekdayShort(w)}</span>
            {row.map((v, h) => <i key={h} style={{ opacity: v ? 0.18 + 0.82 * (v / max) : 0.06 }} title={`${fmt.weekday(w)} ${String(h).padStart(2, '0')}:00 — ${v}`} />)}
          </div>
        ))}
        <div className="r hrs"><span className="wd" />{Array.from({ length: 24 }, (_, h) => <b key={h}>{h % 6 === 0 ? String(h).padStart(2, '0') : ''}</b>)}</div>
      </div>
      <p className="wr-note wr-a" style={d(400)}>{fmt.t('clock.legend')}</p>
      <div className="wr-stats two" style={{ width: '100%' }}>
        {latest && <Stat label={fmt.t('clock.latest')} delay={600} hl={latest.night}>{fmt.time(latest.start, tz)}</Stat>}
        {s.dayStreak && <Stat label={fmt.t('clock.streak')} delay={700}>{fmt.int(s.dayStreak.days)}</Stat>}
      </div>
      {s.dayStreak && s.dayStreak.days >= 30
        ? <Quip c={c} family="dayStreak" value={s.dayStreak.days} delay={850} />
        : latest && <Quip c={c} family={latest.night ? 'night' : 'evening'} value={0} delay={850} vars={{ v: fmt.time(latest.start, tz) }} />}
    </div>
  );
}

export function Marathon({ s, c }: S<'marathon'>) {
  const { fmt, instant } = c;
  const m = s.marathon;
  const tz = c.data.stats.timeZone;
  const mins = Math.round(m.seconds / 60);
  return (
    <div className="wr-inner wr-center">
      <Kicker>{fmt.t('mara.kicker')}</Kicker>
      <div className="wr-big wr-a" style={d(150)}><CountUp value={m.matches} format={(n) => fmt.int(Math.round(n))} delay={150} instant={instant} /></div>
      <h2 className="wr-title wr-a" style={{ fontSize: 'clamp(20px,5vw,30px)', ...d(300) }}>{fmt.t('mara.title', {}, { n: m.matches })}</h2>
      <p className="wr-sub wr-a" style={d(450)}>
        {fmt.t('mara.line', { date: fmt.date(m.start, tz), from: fmt.time(m.start, tz), to: fmt.time(m.end, tz), h: fmt.int(Math.floor(mins / 60)), m: fmt.int(mins % 60), w: fmt.int(m.wins) }, { w: m.wins })}
      </p>
      <Quip c={c} family="marathon" value={m.matches} delay={650} />
      <p className="wr-note wr-a" style={d(800)}>{fmt.t('mara.note')}</p>
    </div>
  );
}

function MomentCard({ c, title, m, extra, delay }: { c: SlideCtx; title: string; m: Moment; extra?: string; delay: number }) {
  const { fmt } = c;
  const tz = c.data.stats.timeZone;
  const bits = [fmt.date(m.start, tz), heroName(c, m.heroId)];
  if (m.win != null) bits.push(fmt.t(m.win ? 'mom.win' : 'mom.loss'));
  if (m.kills != null && m.deaths != null && m.assists != null) bits.push(`${m.kills}/${m.deaths}/${m.assists}`);
  return (
    <div className="wr-card wr-a wr-row2" style={d(delay)}>
      <HeroMini c={c} id={m.heroId ?? 0} size={48} />
      <span style={{ minWidth: 0 }}>
        <div className="wr-label">{title}</div>
        {extra && <div className="nm">{extra}</div>}
        <div className="wr-note">{bits.join(' · ')}</div>
      </span>
    </div>
  );
}

export function Moments({ s, c }: S<'moments'>) {
  const { fmt } = c;
  const tz = c.data.stats.timeZone;
  const ongoing = c.data.stats.completeness.periodOngoing;
  const fastMin = s.fastestWin?.duration != null ? Math.round(s.fastestWin.duration / 60) : null;
  return (
    <div className="wr-inner">
      <div className="wr-center" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Kicker>{fmt.t('mom.kicker')}</Kicker>
        <h2 className="wr-title wr-a" style={d(120)}>{fmt.t('mom.title')}</h2>
      </div>
      {s.fastestWin && <MomentCard c={c} title={fmt.t('mom.fastest')} m={s.fastestWin} extra={fastMin != null ? fmt.t('rec.minutes', { v: fmt.int(fastMin) }) : undefined} delay={250} />}
      {fastMin != null && !(s.longestBreak && s.longestBreak.days >= 60) && <Quip c={c} family="fastest" value={-fastMin} delay={350} vars={{ v: fmt.int(fastMin) }} />}
      {s.longestBreak && (
        <div className="wr-card wr-a" style={d(500)}>
          <span className="wr-label">{fmt.t('mom.break')}</span>
          <span className="nm">{fmt.t('mom.breakLine', { n: fmt.int(s.longestBreak.days), date: fmt.date(s.longestBreak.to, tz) }, { n: s.longestBreak.days })}</span>
        </div>
      )}
      {s.longestBreak && (fastMin == null || s.longestBreak.days >= 60) && <Quip c={c} family="break" value={s.longestBreak.days} delay={600} />}
      {s.first && <MomentCard c={c} title={fmt.t('mom.first')} m={s.first} delay={750} />}
      {s.last && s.last.matchId !== s.first?.matchId && <MomentCard c={c} title={fmt.t(ongoing ? 'mom.lastSoFar' : 'mom.last')} m={s.last} delay={850} />}
    </div>
  );
}

/* ───────────── squad, typical ───────────── */

export function Squad({ s, c }: S<'squad'>) {
  const { fmt } = c;
  const p = s.party;
  const wr = (b: { games: number; wins: number }) => (b.games ? (100 * b.wins) / b.games : 0);
  const scale = Math.max(1, wr(p.solo), wr(p.party));
  const total = c.data.stats.totals.matches;
  return (
    <div className="wr-inner">
      <div className="wr-center" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Kicker>{fmt.t('squad.kicker')}</Kicker>
        <h2 className="wr-title wr-a" style={d(120)}>{fmt.t('squad.title')}</h2>
      </div>
      {p.n >= 10 && (
        <div className="wr-vs">
          {([['squad.solo', p.solo, false], ['squad.party', p.party, true]] as const).map(([k, b, gold], i) => b.games > 0 && (
            <div key={k} className="line wr-a" style={d(300 + i * 150)}>
              <span className="wr-label" style={{ textAlign: 'left' }}>{fmt.t(k)} · {fmt.t('squad.line', { n: fmt.int(b.games), wr: fmt.pct(wr(b)) }, { n: b.games })}</span>
              <span className={`wr-mid${gold ? ' wr-gold' : ''}`} style={{ fontSize: 22 }}>{fmt.pct(wr(b))}%</span>
              <div className="track"><div className={`fill${gold ? ' gold' : ''} wr-growx`} style={{ width: `${(100 * wr(b)) / scale}%`, ...d(400 + i * 150) }} /></div>
            </div>
          ))}
        </div>
      )}
      {p.n >= 10 && <Quip c={c} family={p.solo.games >= p.party.games ? 'solo' : 'party'} value={0} delay={700} />}
      {p.n >= 10 && p.n < total && <p className="wr-note wr-a" style={{ textAlign: 'center', ...d(750) }}>{fmt.t('squad.partyNote', { n: fmt.int(p.n) }, { n: p.n })}</p>}
      {s.carry && <PersonCard c={c} id={s.carry.accountId} title={fmt.t('squad.carry')} line={fmt.t('rivals.with', { n: fmt.int(s.carry.games), wr: fmt.pct(s.carry.winrate) }, { n: s.carry.games })} delay={900} />}
      {s.met && (
        <EnemyCard c={c} heroId={s.met.heroId} title={fmt.t('squad.met')} wr={s.met.winrate} n={s.met.games} delay={1050} />
      )}
    </div>
  );
}

export function Typical({ s, c }: S<'typical'>) {
  const { fmt } = c;
  const p = s.parsed;
  const one = (v: number | null) => (v == null ? '—' : fmt.pct(v, 1));
  const lanes = ([1, 2, 3, 4] as const).filter((l) => p.lanes[l] > 0);
  return (
    <div className="wr-inner wr-center">
      <Kicker>{fmt.t('typ.kicker')}</Kicker>
      <h2 className="wr-title wr-a" style={d(120)}>{fmt.t('typ.title')}</h2>
      <div className="wr-stats two" style={{ width: '100%' }}>
        {s.kills != null && <Stat label={fmt.t('typ.kda')} delay={250} hl wide>{`${one(s.kills)} / ${one(s.deaths)} / ${one(s.assists)}`}</Stat>}
        {s.gpm != null && <Stat label={fmt.t('typ.gpm')} delay={350}>{fmt.int(Math.round(s.gpm))}</Stat>}
        {s.xpm != null && <Stat label={fmt.t('typ.xpm')} delay={400}>{fmt.int(Math.round(s.xpm))}</Stat>}
        {s.lastHits != null && <Stat label={fmt.t('typ.lh')} delay={450}>{fmt.int(Math.round(s.lastHits))}</Stat>}
        {s.heroDamage != null && <Stat label={fmt.t('typ.dmg')} delay={500}>{fmt.int(Math.round(s.heroDamage))}</Stat>}
        {s.minutes != null && <Stat label={fmt.t('typ.min')} delay={550}>{fmt.t('rec.minutes', { v: fmt.int(Math.round(s.minutes)) })}</Stat>}
        {s.apm != null && <Stat label={fmt.t('typ.apm')} delay={600}>{fmt.int(Math.round(s.apm))}</Stat>}
      </div>
      {p.n > 0 && (
        <>
          <div className="wr-label wr-a" style={d(750)}>{fmt.t('typ.parsed', { n: fmt.int(p.n) }, { n: p.n })}</div>
          <div className="wr-actions wr-a" style={d(800)}>
            {p.towers.n > 0 && <span className="wr-chip">{fmt.t('typ.towers')}: <b>{fmt.int(p.towers.total)}</b></span>}
            {p.couriers.n > 0 && <span className="wr-chip">{fmt.t('typ.couriers')}: <b>{fmt.int(p.couriers.total)}</b></span>}
            {p.neutrals.n > 0 && <span className="wr-chip">{fmt.t('typ.neutrals')}: <b>{fmt.int(p.neutrals.total)}</b></span>}
            {p.stuns.n > 0 && <span className="wr-chip">{fmt.t('typ.stuns')}: <b>{fmt.int(Math.round(p.stuns.total))}</b></span>}
            {p.laneEfficiency.value != null && <span className="wr-chip">{fmt.t('typ.eff')}: <b>{fmt.int(Math.round(p.laneEfficiency.value))}%</b></span>}
          </div>
          {lanes.length > 0 && (
            <div className="wr-actions wr-a" style={d(900)}>
              <span className="wr-label" style={{ width: '100%' }}>{fmt.t('typ.lanes')}</span>
              {lanes.map((l) => <span key={l} className="wr-chip">{fmt.t(`lane.${l}` as WrappedKey)} <b>{Math.round((100 * p.lanes[l]) / Math.max(1, p.lanesN))}%</b></span>)}
            </div>
          )}
        </>
      )}
      <Quip c={c} family="winrate" value={c.data.stats.totals.winrate ?? 50} delay={1050} />
    </div>
  );
}

/* ───────────── badges ───────────── */

const BADGE_ICON: Record<BadgeId, string> = {
  noDaysOff: '📅', marathon: '🏃', everyDay: '📆', nightShift: '🌙', earlyBird: '🌅', weekend: '🎉', comeback: '🔁',
  winner: '🏆', onFire: '🔥', unbroken: '🪨', climber: '🧗', loyalist: '💛', explorer: '🧭',
  butcher: '🔪', kdaKing: '💎', bigHitter: '🥊', goldRush: '💰', deathless: '🛡️', farmer: '🌾', denier: '🙅', medic: '💉', demolisher: '🏰',
  speedrun: '⚡', endless: '⏳', rapier: '⚔️', aegis: '🔰', teamPlayer: '🤝', loneWolf: '🐺', turbo: '🚀', fastHands: '⌨️', courierHunter: '🐴',
};

/** The badge's picture (public/wrapped/badges), its emoji if the file is missing. */
function BadgeArt({ id }: { id: BadgeId }) {
  const [broken, setBroken] = useState(false);
  if (broken) return <span className="ic" aria-hidden="true">{BADGE_ICON[id]}</span>;
  return <img className="art" src={`/wrapped/badges/${id}.webp`} alt="" width={72} height={72} loading="lazy" decoding="async" onError={() => setBroken(true)} />;
}

/** Cards the player has turned, per player and part, so going back to the slide keeps them open. */
const turned = new Map<string, Set<BadgeId>>();

/** Gold (and the rarest card) bursts into sparks; a fixed fan of vectors, so every burst looks the same. */
export function Sparks({ n, reach = 1 }: { n: number; reach?: number }) {
  return (
    <span className="wr-sparks" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2 + (i % 2) * 0.2;
        const r = (70 + ((i * 37) % 60)) * reach;
        return <i key={i} style={{ '--dx': `${Math.cos(a) * r}px`, '--dy': `${Math.sin(a) * r}px`, '--s': `${0.6 + ((i * 13) % 7) / 10}` } as CSSProperties} />;
      })}
    </span>
  );
}

export function Badges({ s, c }: S<'badges'>) {
  const { fmt } = c;
  const [all, setAll] = useState(false);
  const deck = dealOrder(s.badges);
  const rarest = deck.length ? deck[deck.length - 1] : null;
  const rest = deck.slice(0, -1);
  const locked = s.badges.filter((b) => !b.earned);
  const key = `${c.data.player.accountId}:${c.tag ?? ''}`;
  const [open, setOpen] = useState<Set<BadgeId>>(() => new Set(turned.get(key) ?? []));
  const [charging, setCharging] = useState<BadgeId | null>(null);
  const [flash, setFlash] = useState(0);
  const [stagger, setStagger] = useState<Partial<Record<BadgeId, number>>>({});
  const save = (next: Set<BadgeId>) => { turned.set(key, next); setOpen(next); };

  const flip = (b: Badge) => {
    if (open.has(b.id) || charging) return;
    const last = b.id === rarest?.id;
    if (b.tier < 3 || reducedMotion()) {
      playFlip(b.tier, c.sound, last);
      save(new Set(open).add(b.id));
      if (b.tier === 3) setFlash((f) => f + 1);
      return;
    }
    // gold: the card shakes and glows, then turns with a flash
    setCharging(b.id);
    window.setTimeout(() => {
      setCharging(null);
      playFlip(3, c.sound, last);
      setFlash((f) => f + 1);
      shakeScreen(last ? 1.3 : 0.8);
      setOpen((cur) => { const next = new Set(cur).add(b.id); turned.set(key, next); return next; });
    }, last ? 650 : 420);
  };
  const openRest = () => {
    const shut = rest.filter((b) => !open.has(b.id));
    if (!shut.length) return;
    setStagger(Object.fromEntries(shut.map((b, i) => [b.id, i * 90])));
    playFlip(Math.max(...shut.map((b) => b.tier)), c.sound * 0.7);
    save(new Set([...open, ...shut.map((b) => b.id)]));
  };

  const face = (b: Badge) => (
    <>
      <BadgeArt id={b.id} />
      <span className="tier">{fmt.t(b.earned ? (`badge.tier.${b.tier}` as WrappedKey) : 'badge.locked')}</span>
      <span className="nm">{fmt.t(`badge.${b.id}` as WrappedKey)}</span>
      <span className="how">{fmt.t(`badge.${b.id}.how` as WrappedKey, { min: fmt.int(b.bar) })}</span>
    </>
  );
  const card = (b: Badge, delay: number, big = false) => {
    const isOpen = open.has(b.id);
    return (
      <button
        key={b.id} type="button" data-nav="ignore"
        className={`wr-flip wr-pop t${b.tier}${isOpen ? ' open' : ''}${big ? ' big' : ''}${charging === b.id ? ' charging' : ''}`}
        style={{ ...d(delay), '--fd': `${stagger[b.id] ?? 0}ms` } as CSSProperties}
        onClick={() => flip(b)}
        aria-label={isOpen ? `${fmt.t(`badge.${b.id}` as WrappedKey)} · ${fmt.t(`badge.tier.${b.tier}` as WrappedKey)}` : fmt.t('badges.cardShut', { tier: fmt.t(`badge.tier.${b.tier}` as WrappedKey) })}
      >
        <span className="inner">
          <span className="side back" aria-hidden="true"><span className="mark">◆</span></span>
          <span className="side front wr-bdg on">{face(b)}</span>
        </span>
        {isOpen && b.tier === 3 && !stagger[b.id] && <Sparks n={b.id === rarest?.id ? 22 : 14} />}
      </button>
    );
  };

  const restShut = rest.filter((b) => !open.has(b.id)).length;
  const done = rarest != null && open.has(rarest.id);
  const after = 450 + Math.min(rest.length, 12) * 70;
  return (
    <div className="wr-inner wr-center">
      {flash > 0 && <div key={flash} className="wr-flash" aria-hidden="true" />}
      <Kicker>{fmt.t('badges.kicker')}</Kicker>
      <h2 className="wr-title wr-a" style={d(120)}>{fmt.t('badges.title', { n: deck.length, t: s.badges.length })}</h2>
      {deck.length > 0 && <p className="wr-note wr-a" style={d(220)}>{fmt.t('badges.sub')}</p>}
      {rest.length > 0 && <div className="wr-badges">{rest.map((b, i) => card(b, 350 + Math.min(i, 12) * 70))}</div>}
      {restShut > 0 && (
        <button type="button" className="wr-btn sm wr-a" style={d(after)} onClick={openRest} data-nav="ignore">
          {fmt.t('badges.openAll', { n: restShut })}
        </button>
      )}
      {rarest && (
        <>
          <div className="wr-label wr-a" style={{ color: 'var(--wr-gold)', ...d(after + 80) }}>{fmt.t('badges.rarest')}</div>
          {card(rarest, after + 160, true)}
        </>
      )}
      {done && <Quip c={c} family="badges" value={deck.filter((b) => b.tier === 3).length} delay={600} />}
      {locked.length > 0 && (
        <button type="button" className="wr-btn sm wr-a" style={d(after + 300)} aria-expanded={all} onClick={() => setAll((v) => !v)} data-nav="ignore">
          {fmt.t(all ? 'badges.hideLocked' : 'badges.showLocked', { n: locked.length })}
        </button>
      )}
      {all && (
        <>
          <div className="wr-label">{fmt.t('badges.lockedTitle')}</div>
          <div className="wr-badges">
            {locked.map((b, i) => <div key={b.id} className="wr-bdg wr-pop off" style={d(Math.min(i, 12) * 40)}>{face(b)}</div>)}
          </div>
        </>
      )}
    </div>
  );
}
