import type { I18n } from '../../i18n';
import { shownElsewhere, type KeyMoment, type Side } from '../../match/summary';
import type { Hero } from '../../types';

/**
 * One wording for a match event, shared by the summary's top three and the
 * Key Moments feed — the same event always reads the same. With a chosen
 * player (`mySide`) it is told from their team's side ("Your team won a
 * fight"); without one, by team names.
 */
export interface MomentView {
  mySide: Side | null; me: number | null; heroOf: (slot: number) => Hero | undefined;
  /** The cards on screen: a Roshan / barracks push shown as its own card is not repeated in another's text. */
  shown?: readonly KeyMoment[];
}

/** Game time; before the horn it reads "-0:45". */
export const clock = (s: number) => { const a = Math.abs(Math.round(s)); return `${s < 0 ? '-' : ''}${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`; };
export const kGold = (g: number, lang: string) => `${(g / 1000).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US', { maximumFractionDigits: 1 })}k`;

export function momentTitle(k: KeyMoment, i18n: I18n, v: MomentView): string {
  const { t, lang } = i18n;
  const team = (s: Side) => t(s === 'radiant' ? 'match.radiant' : 'match.dire');
  const ours = v.mySide != null && k.side != null ? k.side === v.mySide : null;
  const name = (slot: number) => (slot === v.me ? t('moment.you') : (() => { const h = v.heroOf(slot); return h ? i18n.heroName(h) : `#${slot}`; })());
  if (k.kind === 'fight') {
    if (!k.side) return t('summary.moment.trade', { a: k.radiantDeaths, b: k.direDeaths });
    const [won, lost] = k.side === 'radiant' ? [k.direDeaths, k.radiantDeaths] : [k.radiantDeaths, k.direDeaths];
    if (ours === true) return t('moment.fight.won', { a: won, b: lost });
    if (ours === false) return t('moment.fight.lost', { a: lost, b: won });
    return t('summary.moment.fight', { team: team(k.side), won, lost });
  }
  if (k.kind === 'roshan') return ours === true ? t('moment.roshan.ours') : ours === false ? t('moment.roshan.theirs') : t('summary.moment.roshan', { team: team(k.side!) });
  if (k.kind === 'push') {
    if (k.followUp.ancient) return ours === true ? t('moment.end.ours') : ours === false ? t('moment.end.theirs') : t('summary.moment.end', { team: team(k.side!) });
    return ours === true ? t('moment.push.ours', { n: k.followUp.barracks }) : ours === false ? t('moment.push.theirs', { n: k.followUp.barracks }) : t('summary.moment.push', { team: team(k.side!), n: k.followUp.barracks });
  }
  if (k.kind === 'death' && k.death) {
    return k.death.slot === v.me ? t('moment.death.you') : t('moment.death', { hero: name(k.death.slot) });
  }
  const gold = kGold(k.gold ?? 0, lang);
  return ours === true ? t('moment.swing.ours', { gold }) : ours === false ? t('moment.swing.theirs', { gold }) : t('summary.moment.swing', { team: team(k.side!), gold });
}

export function momentText(k: KeyMoment, i18n: I18n, v: MomentView): string {
  const { t } = i18n;
  const heroName = (slot: number) => (slot === v.me ? t('moment.you') : (() => { const h = v.heroOf(slot); return h ? i18n.heroName(h) : `#${slot}`; })());
  const parts: string[] = [];
  const fu = k.followUp;
  const dup = shownElsewhere(k, v.shown ?? []);
  const took = [
    k.kind !== 'roshan' && fu.roshan && !dup.roshan ? t('summary.took.roshan') : null,
    k.kind !== 'push' && fu.towers ? t('summary.took.towers', { n: fu.towers }) : null,
    k.kind !== 'push' && fu.barracks && !dup.barracks ? t('summary.took.barracks', { n: fu.barracks }) : null,
    k.kind !== 'push' && fu.ancient && !dup.barracks ? t('summary.took.ancient') : null,
  ].filter(Boolean);
  if (k.kind === 'death' && k.death) {
    if (took.length) parts.push(t('moment.death.took', { what: took.join(', ') }));
    const mates = k.dead.filter((s) => s !== k.death!.slot);
    if (mates.length) parts.push(t('moment.death.with', { names: mates.map(heroName).join(', ') }));
    if (k.death.noBuyback === true) parts.push(t('moment.death.noBuyback'));
    return parts.join(' ');
  }
  if (k.coreDeaths.length) parts.push(t('summary.moment.cores', { names: k.coreDeaths.map(heroName).join(', ') }));
  if (k.buybacks.length) parts.push(t('summary.moment.buybacks', { n: k.buybacks.length }));
  if (took.length) parts.push(t(k.kind === 'roshan' ? 'summary.moment.aegis' : 'summary.moment.then', { what: took.join(', ') }));
  if (!parts.length && k.kind === 'swing') parts.push(t('summary.moment.swingText'));
  return parts.join(' ');
}

/** What the chosen player did in it, if anything. */
export function myPart(k: KeyMoment, i18n: I18n, me: number | null): string | null {
  if (me == null || !k.involved.includes(me)) return null;
  const { t } = i18n;
  const bits = [
    k.killers.includes(me) ? t('moment.my.killed') : null,
    k.dead.includes(me) ? t('moment.my.died') : null,
    k.buybacks.includes(me) ? t('moment.my.buyback') : null,
    // damage only when there is nothing stronger to say
    k.dealt.includes(me) && !k.killers.includes(me) && !k.dead.includes(me) ? t('moment.my.damage') : null,
    k.lastHit.includes(me) ? t(k.kind === 'roshan' ? 'moment.my.aegis' : 'moment.my.building') : null,
  ].filter(Boolean);
  return bits.length ? t('moment.my.line', { what: bits.join(', ') }) : null;
}
