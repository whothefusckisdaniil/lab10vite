import { langPath, type I18n } from '../../i18n';
import type { StringKey } from '../../i18n/strings';
import type { KeyMoment } from '../../match/summary';
import type { MatchModel } from '../../match/model';
import type { RecapCard, RecapCardRow } from '../../share/matchCards';
import type { Hero } from '../../types';
import { clock, momentText, momentTitle, type MomentView } from './momentText';

/**
 * Match Sharing 2.0: one key moment as a link and a card. Both are told by
 * team (Radiant / Dire), never "your team": the link carries no player, so
 * whoever opens it reads the same thing the card says.
 */

/** The address that opens the match on Moments with this moment pinned on top — no player, no other state. */
export function momentLink(origin: string, lang: string, matchId: number, eventId: string): string {
  const p = new URLSearchParams({ match: String(matchId), view: 'moments', event: eventId });
  return `${origin}${langPath(lang === 'ru' ? 'ru' : 'en')}?${p.toString()}`;
}

/** The wording without a player: by team. */
export const neutralView = (heroOf: (slot: number) => Hero | undefined): MomentView => ({ mySide: null, me: null, heroOf, shown: [] });

/** The moment's card (1200×630): when and what, the one-line story, the fight score, both teams, the heroes it was about. */
export function momentCard(k: KeyMoment, m: MatchModel, i18n: I18n, heroOf: (slot: number) => Hero | undefined, base: { site: string; notAffiliated: string; footer: string }): RecapCard {
  const { t } = i18n;
  const view = neutralView(heroOf);
  const team = (radiant: boolean) => m.players.filter((p) => p.radiant === radiant).flatMap((p) => { const h = heroOf(p.slot); return h ? [h] : []; });
  const row = (slot: number, value: string, tone: RecapCardRow['tone']): RecapCardRow[] => {
    const h = heroOf(slot);
    const p = m.players[slot];
    return h && p ? [{ hero: h, title: i18n.heroName(h), sub: t(p.radiant ? 'match.radiant' : 'match.dire'), value, tone }] : [];
  };
  const rows: RecapCardRow[] = k.kind === 'death' && k.death ? row(k.death.slot, '†', 'neg')
    : (k.kind === 'roshan' || k.kind === 'push') ? k.lastHit.slice(0, 2).flatMap((s) => row(s, '✓', 'pos'))
      : [];
  return {
    kicker: `${clock(k.time)} · ${t(`summary.kind.${k.kind}` as StringKey)}`,
    title: momentTitle(k, i18n, view),
    subtitle: momentText(k, i18n, view),
    // a fight: the kills of each side (Radiant's kills are Dire's deaths)
    score: k.kind === 'fight' ? { left: k.direDeaths, right: k.radiantDeaths, mid: t('ms.card.kills'), leftWin: k.side === 'radiant' } : undefined,
    teams: { top: team(true), bottom: team(false), topLabel: t('match.radiant'), bottomLabel: t('match.dire'), topWin: m.radiantWin, highlight: k.death ? heroOf(k.death.slot)?.id ?? null : null },
    rows,
    footer: base.footer,
    site: base.site,
    notAffiliated: base.notAffiliated,
  };
}
