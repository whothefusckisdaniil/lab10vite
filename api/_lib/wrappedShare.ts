/**
 * The numbers a shared Wrapped link carries for its link preview (Telegram,
 * VK, Discord…): `?player=<id>&c=<code>`. Shared by the app (which writes the
 * code) and api/wrapped*.ts (which draws the preview from it) — no imports.
 *
 * Numbers only: no nickname or any other text travels in the link, so a
 * hand-edited link can change digits but can never put words on our card.
 * The code is not a proof (the app has no secret to sign it with); the
 * preview always says "on open matches" and the page itself recomputes all.
 */

export type Lang = 'en' | 'ru';

export interface ShareSummary {
  year: number;
  heroId: number;
  matches: number;
  /** Win rate, % (one decimal), or null when unknown. */
  winrate: number | null;
  /** Hours in matches, or null when unknown. */
  hours: number | null;
  badges: number;
  gold: number;
}

const VERSION = 1;
const MAX = { heroId: 300, matches: 20000, hours: 20000, badges: 99 };

/** `1.<year>.<hero>.<matches>.<winrate×10|_>.<hours|_>.<badges>.<gold>`, all base 36. */
export function encodeShare(s: ShareSummary): string {
  const n = (v: number | null) => (v == null ? '_' : Math.max(0, Math.round(v)).toString(36));
  return [VERSION, s.year, s.heroId, s.matches, s.winrate == null ? null : s.winrate * 10, s.hours, s.badges, s.gold].map(n).join('.');
}

export function decodeShare(code: string | null): ShareSummary | null {
  if (!code || code.length > 60 || !/^[0-9a-z_.]+$/.test(code)) return null;
  const parts = code.split('.');
  if (parts.length !== 8) return null;
  const num = (p: string) => (p === '_' ? null : /^[0-9a-z]{1,6}$/.test(p) ? parseInt(p, 36) : NaN);
  const [v, year, heroId, matches, wr10, hours, badges, gold] = parts.map(num);
  if (v !== VERSION) return null;
  const ok = (x: number | null, lo: number, hi: number) => x != null && Number.isInteger(x) && x >= lo && x <= hi;
  if (!ok(year, 2020, 2100) || !ok(heroId, 1, MAX.heroId) || !ok(matches, 1, MAX.matches)) return null;
  if (wr10 != null && !ok(wr10, 0, 1000)) return null;
  if (hours != null && !ok(hours, 0, MAX.hours)) return null;
  if (!ok(badges, 0, MAX.badges) || !ok(gold, 0, badges!)) return null;
  return { year: year!, heroId: heroId!, matches: matches!, winrate: wr10 == null ? null : wr10 / 10, hours, badges: badges!, gold: gold! };
}

/** The player id of a share link, or null. */
export function readPlayer(v: string | null): number | null {
  if (!v || !/^\d{1,10}$/.test(v)) return null;
  const n = Number(v);
  return n > 0 && n < 2 ** 32 ? n : null;
}

const plural = (n: number, one: string, few: string, many: string) => {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
};
const int = (n: number, lang: Lang) => n.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US').replace(/ /g, ' ');
const pct = (n: number, lang: Lang) => (lang === 'ru' ? n.toFixed(1).replace('.', ',') : n.toFixed(1)).replace(/[.,]0$/, '');

/** The words of the preview: page title, description, and the card's labels. */
export function shareTexts(s: ShareSummary, heroName: string, lang: Lang) {
  const ru = lang === 'ru';
  const matches = ru ? `${int(s.matches, lang)} ${plural(s.matches, 'матч', 'матча', 'матчей')}` : `${int(s.matches, lang)} ${s.matches === 1 ? 'match' : 'matches'}`;
  const wr = s.winrate == null ? null : ru ? `${pct(s.winrate, lang)}% побед` : `${pct(s.winrate, lang)}% wins`;
  const hours = s.hours == null ? null : ru ? `${int(s.hours, lang)} ${plural(s.hours, 'час', 'часа', 'часов')} в матчах` : `${int(s.hours, lang)} hours in matches`;
  const badges = s.badges ? (ru ? `${s.badges} ${plural(s.badges, 'значок', 'значка', 'значков')}` : `${s.badges} ${s.badges === 1 ? 'badge' : 'badges'}`) : null;
  const title = ru
    ? `${heroName}, ${[matches, wr].filter(Boolean).join(', ')} — мой ${s.year} в Dota 2`
    : `${heroName}, ${[matches, wr].filter(Boolean).join(', ')} — my ${s.year} in Dota 2`;
  const description = ru
    ? `Итоги года на LASTPICK: ${[hours, badges].filter(Boolean).join(', ') || matches}. Посмотри свои — бесплатно, по открытым матчам.`
    : `Year in review on LASTPICK: ${[hours, badges].filter(Boolean).join(', ') || matches}. See yours — free, from open matches.`;
  return {
    title,
    description,
    card: {
      kicker: ru ? `Итоги ${s.year} в Dota 2` : `Dota 2 · ${s.year} wrapped`,
      heroLabel: ru ? 'Герой года' : 'Hero of the year',
      stats: [
        { value: int(s.matches, lang), label: ru ? plural(s.matches, 'матч', 'матча', 'матчей') : 'matches' },
        ...(s.winrate == null ? [] : [{ value: `${pct(s.winrate, lang)}%`, label: ru ? 'побед' : 'wins' }]),
        ...(s.hours == null ? [] : [{ value: int(s.hours, lang), label: ru ? plural(s.hours, 'час', 'часа', 'часов') : 'hours' }]),
      ],
      badges: s.badges ? (ru ? `${badges}${s.gold ? ` · ${s.gold} ${plural(s.gold, 'золотой', 'золотых', 'золотых')}` : ''}` : `${badges}${s.gold ? ` · ${s.gold} gold` : ''}`) : null,
      cta: ru ? 'Посмотри свои итоги' : 'See your year',
      site: ru ? 'lastpick.pro/ru/wrapped' : 'lastpick.pro/wrapped',
      foot: ru ? 'По открытым матчам · не связан с Valve' : 'From open matches · not affiliated with Valve',
    },
  };
}
