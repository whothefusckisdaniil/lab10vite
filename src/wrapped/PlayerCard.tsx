import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import type { Hero } from '../types';
import type { WrappedStats } from './stats';
import { heroIconUrl, type PosterData } from './poster';
import { d, reducedMotion, type SlideCtx } from './slides';
import { celebrate, shakeScreen } from './fx';
import { Sparks } from './slides2';
import { playCharge, playFlip } from './sfx';
import type { Fmt } from './strings';

/**
 * The last screen: the year as a collectible player card. It lies face down,
 * breathing light, until the player taps it; then it shakes harder and harder
 * (longer for rarer cards, glowing in its rarity's colour) and turns over with
 * sparks (epic and legendary with the flash and the chime). It leans with the
 * phone, and later taps turn it again. The poster is the
 * same card drawn on canvas (poster.ts), from the same PosterData.
 */

const RECORDS = ['kills', 'kda', 'heroDamage', 'gpm', 'longest'] as const;

/** The year's headline record, as the card shows it: "35" + "kills on Pudge in one match". */
export function cardRecord(fmt: Fmt, records: WrappedStats['records'], heroById: Map<number, Hero>): PosterData['record'] {
  for (const kind of RECORDS) {
    const r = records[kind];
    if (!r || !(r.value > 0)) continue;
    const v = kind === 'longest' ? Math.round(r.value / 60) : r.value;
    const hero = r.heroId != null ? heroById.get(r.heroId)?.name ?? '—' : '—';
    return {
      value: kind === 'kda' ? fmt.pct(v, 1) : fmt.int(Math.round(v)),
      label: fmt.t(`legend.${kind}`, { hero }, { v: Math.round(v) }),
    };
  }
  return null;
}

const DIAMOND = 'M44.48 9.52A7.8 7.8 0 0 1 55.52 9.52L90.48 44.48A7.8 7.8 0 0 1 90.48 55.52L55.52 90.48A7.8 7.8 0 0 1 44.48 90.48L9.52 55.52A7.8 7.8 0 0 1 9.52 44.48Z';
const ARROW = 'M27 44 L53 44 L53 31 L75 50 L53 69 L53 56 L27 56 Z';

/** Cards already opened, per player: going back to the screen keeps the card open. */
const opened = new Set<number>();

type Phase = 'down' | 'charging' | 'up';
/** How long the card shakes before it turns, by rarity (ms). */
const CHARGE: Record<PosterData['rarity'], number> = { common: 900, rare: 1100, epic: 1400, legendary: 1800 };
const SPARKS: Record<PosterData['rarity'], number> = { common: 10, rare: 16, epic: 24, legendary: 34 };

export function PlayerCard({ card, c, delay = 150 }: { card: PosterData; c: SlideCtx; delay?: number }) {
  const id = c.data.player.accountId;
  // face down, glowing, until the player taps it
  const [phase, setPhase] = useState<Phase>(() => (opened.has(id) ? 'up' : 'down'));
  const [front, setFront] = useState(phase === 'up');
  const [burst, setBurst] = useState(0);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const reveal = () => {
    opened.add(id);
    setPhase('up');
    setFront(true);
    setBurst((n) => n + 1);
    const big = card.rarity === 'legendary' || card.rarity === 'epic';
    if (big) window.setTimeout(() => celebrate(c.sound), 200);
    else { playFlip(card.rarity === 'rare' ? 2 : 1, c.sound); shakeScreen(0.6); }
  };

  const turn = () => {
    if (phase === 'charging') return;
    if (phase === 'down') {
      if (reducedMotion()) { reveal(); return; }
      setPhase('charging');
      const ms = CHARGE[card.rarity];
      playCharge(ms / 1000, c.sound);
      timer.current = window.setTimeout(reveal, ms);
      return;
    }
    setFront((f) => !f);
    playFlip(1, c.sound);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); turn(); }
  };

  const { fmt } = c;
  return (
    <div
      className={`wr-pcard-wrap wr-pop ${phase}`} style={{ ...d(delay), '--charge': `${CHARGE[card.rarity]}ms` } as CSSProperties} data-nav="ignore"
      role="button" tabIndex={0} aria-pressed={front} aria-label={fmt.t(phase === 'down' ? 'card.tap' : 'card.flip')}
      onClick={turn} onKeyDown={onKey}
    >
      {burst > 0 && <Sparks key={burst} n={SPARKS[card.rarity]} reach={2.2} />}
      <div className={`wr-pcard r-${card.rarity}${front ? ' up' : ''}${phase === 'charging' ? ' charging' : ''}`}>
        <div className="face front" aria-hidden={!front}>
          <div className="foil" aria-hidden="true" />
          <div className="shine" aria-hidden="true" />
          <div className="top">
            <span className="yr">{card.wrappedLabel}</span>
            <span className="pill">{card.rarityLabel}</span>
          </div>
          {card.hero && (
            <div className="art">
              <img className="px" src={heroIconUrl(card.hero)} alt={card.hero.name} decoding="async" />
              <span className="hero">{card.heroLabel} · {card.hero.name}</span>
            </div>
          )}
          {card.name && <div className="name">{card.name}</div>}
          <div className="arch">{card.archetype}</div>
          <div className="why">{card.archetypeWhy}</div>
          <div className="nums">
            {card.stats.map((s) => (
              <div key={s.label}><b className="tnum">{s.value}</b><span>{s.label}</span></div>
            ))}
          </div>
          {card.record && (
            <div className="rec">
              <span className="k">★ {card.recordLabel}</span>
              <b className="tnum">{card.record.value}</b>
              <span className="l">{card.record.label}</span>
            </div>
          )}
          {card.badges.length > 0 && (
            <div className="bdg">
              {card.badges.map((id) => <img key={id} src={`/wrapped/badges/${id}.webp`} alt="" decoding="async" />)}
              {card.badgeCount && <span>{card.badgeCount}</span>}
            </div>
          )}
        </div>
        <div className="face back" aria-hidden={front}>
          <svg viewBox="0 0 100 100" width="96" height="96" aria-hidden="true">
            <path d={DIAMOND} fill="url(#wr-pcard-g)" />
            <path d={ARROW} fill="#120C04" />
            <defs>
              <linearGradient id="wr-pcard-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFE29A" /><stop offset=".55" stopColor="#FFB43A" /><stop offset="1" stopColor="#E07A12" /></linearGradient>
            </defs>
          </svg>
          <span>{card.wrappedLabel}</span>
        </div>
      </div>
      {phase !== 'up' && <div className="wr-pcard-tap" aria-hidden="true">{fmt.t('card.tap')}</div>}
    </div>
  );
}
