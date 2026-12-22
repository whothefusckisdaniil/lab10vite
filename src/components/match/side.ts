import type { I18n } from '../../i18n';
import type { StringKey } from '../../i18n/strings';
import type { MatchModel } from '../../match/model';

/**
 * Whose eyes the analysis is told through. With a chosen player the teams are
 * "your team" (green, shown first, up on charts) and "opponents" (red); a
 * Dire player no longer sees their own lead as a red line going down. Without
 * one, by side names: Radiant green and first, as before.
 */
export interface Persp {
  /** The viewer's side: true = Radiant, null = no viewer (sides by name). */
  mine: boolean | null;
  /** The side drawn as "good" (green, first, up): the viewer's, else Radiant. */
  ours: (radiant: boolean) => boolean;
  tone: (radiant: boolean) => 'pos' | 'neg';
  /** The side's name on its own: "Your team" / "Opponents" / "Radiant". */
  label: (radiant: boolean) => string;
  /** A sentence about a side: its `.us` / `.them` wording when there is a viewer, else `{team}` = the side's name. */
  say: (key: StringKey, radiant: boolean, vars?: Record<string, string | number>) => string;
  /** Radiant-positive values × sign = values positive for the good side. */
  sign: 1 | -1;
  /** The sides in the order shown: the good side first. */
  order: [boolean, boolean];
  /** Two Radiant–Dire numbers in the order shown. */
  pair: <T>(radiant: T, dire: T) => [T, T];
}

export function perspective(i18n: I18n, mine: boolean | null): Persp {
  const { t } = i18n;
  const good = mine ?? true;
  const ours = (radiant: boolean) => radiant === good;
  const name = (radiant: boolean) => t(radiant ? 'match.radiant' : 'match.dire');
  return {
    mine,
    ours,
    tone: (radiant) => (ours(radiant) ? 'pos' : 'neg'),
    label: (radiant) => (mine == null ? name(radiant) : t(ours(radiant) ? 'match.us' : 'match.them')),
    say: (key, radiant, vars) => {
      if (mine != null) {
        const k = `${key}.${ours(radiant) ? 'us' : 'them'}` as StringKey;
        const s = t(k, vars);
        if (s !== k) return s;
      }
      return t(key, { ...vars, team: mine == null ? name(radiant) : t(ours(radiant) ? 'match.us' : 'match.them') });
    },
    sign: good ? 1 : -1,
    order: good ? [true, false] : [false, true],
    pair: (r, d) => (good ? [r, d] : [d, r]),
  };
}

/** The perspective of a match seen by the player in `me` (a slot), or by nobody. */
export const perspectiveOf = (i18n: I18n, m: MatchModel, me: number | null) =>
  perspective(i18n, me != null ? m.players[me]?.radiant ?? null : null);
