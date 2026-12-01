import { makeI18n, type Lang } from '../i18n';
import type { StringKey } from '../i18n/strings';
import { normalizeMatch, type RawMatch } from '../match/normalize';
import { swings as findSwings, verdict as findVerdict } from '../match/analyze/story';
import { positions as findPositions } from '../match/analyze/players';
import { fights as findFights } from '../match/analyze/fights';
import { laning as findLaning } from '../match/analyze/lanes';
import { deaths as findDeaths } from '../match/analyze/deaths';
import { getMatchEvents } from '../match/summary';
import { findSharedMoment } from '../match/summary/share';
import { clock, momentText, momentTitle, type MomentView } from '../components/match/momentText';
import type { Hero } from '../types';

/**
 * A shared moment for link previews (Discord, Telegram, …), on the server:
 * the same engine as the page — the match from OpenDota, the same analyzers,
 * the same event list and wording — so the preview says what the page shows.
 * Told by team (the link carries no player). Bundled for api/ by
 * scripts/build-server.mjs.
 */
export interface MomentPreview {
  status: 'exact' | 'nearest';
  /** "9:48 · Teamfight" */
  kicker: string;
  title: string;
  text: string;
  /** A fight: Radiant's kills : Dire's kills. */
  score: { radiant: number; dire: number; winner: 'radiant' | 'dire' | null } | null;
  radiant: { name: string; img: string; dead: boolean; involved: boolean }[];
  dire: { name: string; img: string; dead: boolean; involved: boolean }[];
  radiantWin: boolean;
  labels: { radiant: string; dire: string; kills: string; site: string; tag: string; notAffiliated: string };
  /** The page title and description for the head. */
  pageTitle: string;
  description: string;
}

export function momentPreview(raw: RawMatch, heroes: Hero[], eventId: string, lang: Lang): MomentPreview | null {
  const byId = new Map(heroes.map((h) => [h.id, h]));
  const m = normalizeMatch(raw, (id) => byId.get(id)?.key);
  const pos = findPositions(m);
  const events = getMatchEvents({
    m, verdict: findVerdict(m), swings: findSwings(m), fights: findFights(m), laning: findLaning(m), deaths: findDeaths(m), pos: pos.bySlot,
  });
  const found = findSharedMoment(events, eventId);
  if (found.status === 'missing') return null;
  const k = found.moment;
  const i18n = makeI18n(lang);
  const { t } = i18n;
  const heroOf = (slot: number) => { const p = m.players[slot]; return p ? byId.get(p.heroId) : undefined; };
  const view: MomentView = { mySide: null, me: null, heroOf, shown: [] };
  const team = (radiant: boolean) => m.players.filter((p) => p.radiant === radiant).flatMap((p) => {
    const h = byId.get(p.heroId);
    return h ? [{ name: h.name, img: h.img.replace(/\?$/, ''), dead: k.dead.includes(p.slot), involved: k.involved.includes(p.slot) }] : [];
  });
  const title = momentTitle(k, i18n, view);
  const text = momentText(k, i18n, view);
  const kicker = `${clock(k.time)} · ${t(`summary.kind.${k.kind}` as StringKey)}`;
  return {
    status: found.status,
    kicker,
    title,
    text,
    score: k.kind === 'fight' ? { radiant: k.direDeaths, dire: k.radiantDeaths, winner: k.side } : null,
    radiant: team(true),
    dire: team(false),
    radiantWin: m.radiantWin,
    labels: { radiant: t('match.radiant'), dire: t('match.dire'), kills: t('ms.card.kills'), site: 'lastpick.pro', tag: t('ms.og.tag'), notAffiliated: t('app.notAffiliated') },
    pageTitle: `${title} · ${clock(k.time)} — LASTPICK`,
    description: `${kicker}. ${text}`,
  };
}
