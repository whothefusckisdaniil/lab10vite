import { useEffect, useState, type KeyboardEvent } from 'react';
import type { Hero } from '../types';
import type { WrappedStats } from './stats';
import { heroIconUrl, type PosterData } from './poster';
import { d, reducedMotion, type SlideCtx } from './slides';
import { celebrate } from './fx';
import { playFlip } from './sfx';
import type { Fmt } from './strings';

/**
 * The last screen: the year as a collectible player card. It lies face down,
 * turns over on its own (epic and legendary cards with the flash and the
 * chime), leans with the phone, and a tap turns it again. The poster is the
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

export function PlayerCard({ card, c, delay = 150 }: { card: PosterData; c: SlideCtx; delay?: number }) {
  const still = c.instant || reducedMotion();
  const [front, setFront] = useState(still);

  // face down first, then it turns over by itself
  useEffect(() => {
    if (still) return;
    const t = window.setTimeout(() => {
      setFront(true);
      if (card.rarity === 'legendary' || card.rarity === 'epic') window.setTimeout(() => celebrate(c.sound), 380);
      else playFlip(card.rarity === 'rare' ? 2 : 1, c.sound);
    }, delay + 900);
    return () => window.clearTimeout(t);
    // once per screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const turn = () => { setFront((f) => !f); playFlip(1, c.sound); };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); turn(); }
  };

  const { fmt } = c;
  return (
    <div
      className="wr-pcard-wrap wr-pop" style={d(delay)} data-nav="ignore"
      role="button" tabIndex={0} aria-pressed={front} aria-label={fmt.t('card.flip')}
      onClick={turn} onKeyDown={onKey}
    >
      <div className={`wr-pcard r-${card.rarity}${front ? ' up' : ''}`}>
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
    </div>
  );
}
