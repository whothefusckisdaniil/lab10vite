import type { Lang } from '../i18n';

/**
 * The few Wrapped bits the main bundle needs: its address and its season. Everything else lives in the lazy Wrapped chunk.
 *
 * Address: /wrapped and /ru/wrapped (vercel.json rewrites them to the app,
 * noindex — a seasonal feature, not a page for search). `?wrapped` also
 * opens it, for local previews of /en.html.
 */

const WRAPPED_PATH = /^\/(?:ru\/)?wrapped\/?$/;

export const isWrappedPath = (pathname: string) => WRAPPED_PATH.test(pathname);

export function isWrappedUrl(pathname: string, search: string): boolean {
  if (isWrappedPath(pathname)) return true;
  try { return new URLSearchParams(search).has('wrapped'); } catch { return false; }
}

export const wrappedPath = (lang: Lang) => (lang === 'ru' ? '/ru/wrapped' : '/wrapped');

/* ───────────── Season ─────────────
 *
 * There is one edition: LastPick Wrapped 2026.
 *   - open 15 December 2026 00:00 – 15 January 2027 23:59:59, both days
 *     included, in the visitor's own time zone (the same zone the year's
 *     bounds and the stats use);
 *   - from 16 January 2027 it is gone for good: no banner, no footer link,
 *     /wrapped and /ru/wrapped show only "Wrapped 2026 is over", the loader
 *     refuses to fetch;
 *   - the year is always 2026. The period is 1 January 2026 → now while 2026
 *     lasts, then fixed at 1 January – 31 December 2026 (the stats cut the
 *     matches to [1 Jan 2026, 1 Jan 2027) in the visitor's zone).
 *
 * Before 15 December `?wr=1` opens a preview (to check the release); it does
 * nothing once the season is over. `?wr=0` hides the banner.
 */

/** The only Wrapped year. */
export const WRAPPED_YEAR = 2026;

/** First and last open day, inclusive, as YYYY-MM-DD in the visitor's zone. */
export const WRAPPED_SEASON = { opens: '2026-12-15', closes: '2027-01-15' } as const;

export type WrappedSeason = 'soon' | 'open' | 'over';

/** The visitor's IANA zone, or UTC. */
export function visitorTimeZone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
}

/** The calendar day of `now` in a zone, YYYY-MM-DD (an unknown zone counts as UTC). */
export function localDay(now: Date, timeZone: string = visitorTimeZone()): string {
  const parts = (tz: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  let p: Intl.DateTimeFormatPart[];
  try { p = parts(timeZone); } catch { p = parts('UTC'); }
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return `${v('year').padStart(4, '0')}-${v('month')}-${v('day')}`;
}

/** Where `now` falls: before 15 Dec 2026, in the season, or from 16 Jan 2027 on. */
export function wrappedSeason(now: Date, timeZone?: string): WrappedSeason {
  const day = localDay(now, timeZone);
  if (day < WRAPPED_SEASON.opens) return 'soon';
  return day <= WRAPPED_SEASON.closes ? 'open' : 'over';
}

/** `?wr=1`: the pre-release preview. */
export function wrappedPreview(search: string): boolean {
  try { return new URLSearchParams(search).get('wr') === '1'; } catch { return false; }
}

/** May Wrapped open now? In the season; before it only as a preview; never after it. */
export function wrappedAccess(now: Date, preview = false, timeZone?: string): boolean {
  const s = wrappedSeason(now, timeZone);
  return s === 'open' || (s === 'soon' && preview);
}

/** The home banner and the footer link: whenever Wrapped may open, unless `?wr=0`. */
export function wrappedPromoOn(search: string, now: Date, timeZone?: string): boolean {
  try { if (new URLSearchParams(search).get('wr') === '0') return false; } catch { /* fall through */ }
  return wrappedAccess(now, wrappedPreview(search), timeZone);
}
