/**
 * Whose eyes the match page has, in the address. Pure, so the edge cases
 * (an explicit "Everyone", a player not in this match, Back / Forward) are
 * tested apart from the page.
 */

/**
 * The `me` the address should carry.
 * - No match in the address (Back to the empty page): none — a player means nothing without a match,
 *   even while the closed match is still in memory or a player is stored.
 * - Before the match is loaded the player is not known yet: the address keeps what it has.
 * - Loaded: the chosen player's `me`, or none — "Everyone" chosen, or the stored player is not in this match.
 */
export function meForUrl(o: { hasMatch: boolean; loaded: boolean; resolved: boolean; meParam: string | null; inUrl: string | null }): string | null {
  if (!o.hasMatch) return null;
  if (!o.loaded) return o.inUrl;
  return o.resolved ? o.meParam : null;
}

/**
 * The player after Back / Forward: the one the restored address names; with
 * none there, the stored player (cleared by "Everyone", so an explicit
 * "Everyone" stays everyone).
 */
export const meOnPop = (inUrl: string | null, stored: string | null): string | null => inUrl ?? stored;
