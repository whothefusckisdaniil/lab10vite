import type { PlayerHero } from './api';

/**
 * "Your heroes after the patch": how the meta win rate of the heroes you play
 * changed with the current patch — the complete days after its release
 * against the days before it (public/data/daily.json, the same baseline as
 * the hero pages' "winners and losers", scripts/seo/heroes.mjs patchShift).
 */

type Cell = [games: number, wins: number];
export interface DailyFile {
  days: number[];
  brackets: Record<string, Record<string, Cell[]>>;
  patch?: { name: string; releasedUtc: string; pre: Record<string, Record<string, Cell>> } | null;
}

export interface PatchHero {
  heroId: number;
  /** Your games with it (last 90 days, else all time). */
  games: number;
  /** Meta win rate after the patch minus before it, points; null: too few games to say. */
  delta: number | null;
  /** Meta win rate after the patch, %. */
  winrate: number | null;
}

export interface PatchHeroes { patch: string; heroes: PatchHero[] }

const MIN_PRE = 300;
const MIN_POST = 1000;

/** Your up to `max` most played heroes (last 90 days first) and their shift; null without a patch baseline. */
export function patchHeroes(daily: DailyFile, played: PlayerHero[], bracket: string | null, max = 5): PatchHeroes | null {
  const p = daily.patch;
  if (!p?.pre) return null;
  const brs = bracket && p.pre[bracket] && daily.brackets[bracket] ? [bracket] : Object.keys(p.pre).filter((b) => daily.brackets[b]);
  if (!brs.length) return null;
  const release = Math.floor(Date.parse(p.releasedUtc) / 1000 / 86400) * 86400;
  const after = daily.days.map((d, i) => (d > release ? i : -1)).filter((i) => i >= 0);
  if (after.length < 3) return null;
  const heroes = played.filter((h) => h.games > 0).slice(0, max).map((h): PatchHero => {
    const id = String(h.heroId);
    let pre: Cell = [0, 0];
    let post: Cell = [0, 0];
    for (const b of brs) {
      const c = p.pre[b]?.[id];
      if (c) pre = [pre[0] + c[0], pre[1] + c[1]];
      const row = daily.brackets[b]?.[id];
      if (row) for (const i of after) { const x = row[i]; if (x) post = [post[0] + x[0], post[1] + x[1]]; }
    }
    const ok = pre[0] >= MIN_PRE && post[0] >= MIN_POST;
    return {
      heroId: h.heroId,
      games: h.games,
      delta: ok ? (100 * post[1]) / post[0] - (100 * pre[1]) / pre[0] : null,
      winrate: post[0] > 0 ? (100 * post[1]) / post[0] : null,
    };
  });
  return heroes.length ? { patch: p.name, heroes } : null;
}
