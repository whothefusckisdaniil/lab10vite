/**
 * The New Year look: on by itself from 15 December to 16 January (the
 * visitor's local date, both days included), off the rest of the year.
 *
 * To try it any day: add ?ny=1 to the address (?ny=0 turns it off even in
 * season). The switch lives in the address only — nothing is stored.
 */
export const NY_START = { month: 12, day: 15 };
export const NY_END = { month: 1, day: 16 };

export function inNewYearSeason(now: Date): boolean {
  const m = now.getMonth() + 1;
  const d = now.getDate();
  return (m === NY_START.month && d >= NY_START.day) || (m === NY_END.month && d <= NY_END.day);
}

export function newYearOn(search: string, now: Date): boolean {
  const q = new URLSearchParams(search).get('ny');
  if (q === '1') return true;
  if (q === '0') return false;
  return inNewYearSeason(now);
}

/** The year being greeted, and whether it has already come (from 1 January). */
export function greetingYear(now: Date): { year: number; arrived: boolean } {
  const arrived = now.getMonth() === 0;
  return { year: arrived ? now.getFullYear() : now.getFullYear() + 1, arrived };
}
