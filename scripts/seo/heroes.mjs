import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { absUrl, appLink, esc, frame, pageUrl, SITE } from './render.mjs';

/**
 * The hero pages, built from the same daily dataset as the app (public/data,
 * public/builds) — static HTML, rebuilt with every data refresh:
 *  - /heroes: the meta of the patch — every hero's tier, win rate and pick
 *    rate, by rank and position (a small script switches the view; the HTML
 *    holds the all-ranks table for crawlers), plus how each hero's win rate
 *    changes with rank (the "rank curve").
 *  - /heroes/<slug>: one hero — positions, win rate by rank, who counters it
 *    and whom it counters at each rank, best teammates and lane partners, the
 *    usual build, and a link into the draft with the hero as the enemy.
 * Advantage is the app's matchup measure (src/scoring/baseline.ts): win rate
 * against a hero minus what both heroes' usual win rates predict, shrunk by
 * games/(games + 60) like the draft's (src/config.ts scoring.shrinkageK).
 */

export const BRACKETS = ['HERALD_GUARDIAN', 'CRUSADER_ARCHON', 'LEGEND_ANCIENT', 'DIVINE_IMMORTAL'];
export const RANKS = ['ALL', ...BRACKETS];
const RANK_PARAM = { ALL: 'all', HERALD_GUARDIAN: 'herald', CRUSADER_ARCHON: 'crusader', LEGEND_ANCIENT: 'legend', DIVINE_IMMORTAL: 'divine' };
const LANES = ['1', '2', '3', '4', '5'];
const CDN = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react';
const SHRINK_K = 60;
/** A pair is listed from this many games (per rank: fewer games, noisier). */
const MIN_PAIR = { ALL: 400, bracket: 150 };
/** A position counts as the hero's own from this share and game count (meta.json positionData.eligibility). */
const MIN_SHARE = 0.08;
const MIN_POS_GAMES = 500;
/** Lane partner: from this many lanes together. */
const MIN_LANES = 300;
/** Rank curve: a difference this large (pp, Divine–Immortal vs Herald–Guardian) is a trend. */
const TREND = 1.5;

const TEXT = {
  en: {
    rank: { ALL: 'All ranks', HERALD_GUARDIAN: 'Herald–Guardian', CRUSADER_ARCHON: 'Crusader–Archon', LEGEND_ANCIENT: 'Legend–Ancient', DIVINE_IMMORTAL: 'Divine–Immortal' },
    rankShort: { HERALD_GUARDIAN: 'Herald', CRUSADER_ARCHON: 'Crusader', LEGEND_ANCIENT: 'Legend', DIVINE_IMMORTAL: 'Divine' },
    pos: { all: 'All roles', 1: 'Carry', 2: 'Mid', 3: 'Offlane', 4: 'Soft support', 5: 'Hard support' },
    posChip: { 1: 'Carry', 2: 'Mid', 3: 'Off', 4: 'Pos 4', 5: 'Pos 5' },
    posLong: { 1: 'carry (position 1)', 2: 'mid (position 2)', 3: 'offlaner (position 3)', 4: 'soft support (position 4)', 5: 'hard support (position 5)' },
    attr: { str: 'Strength', agi: 'Agility', int: 'Intelligence', all: 'Universal' },
    attack: { Melee: 'Melee', Ranged: 'Ranged' },
    col: { hero: 'Hero', tier: 'Tier', wr: 'Win rate', pick: 'Pick rate', games: 'Matches', curve: 'By rank', days: '30 days', roles: 'Roles' },
    search: 'Find a hero',
    filters: 'Rank and role',
    none: 'No hero matches.',
    heroes: 'Heroes',
    games: (n) => `${n} matches`,
    updated: (d) => `Updated ${d}`,
    date: 'en-GB',
  },
  ru: {
    rank: { ALL: 'Все ранги', HERALD_GUARDIAN: 'Рекрут–Страж', CRUSADER_ARCHON: 'Рыцарь–Герой', LEGEND_ANCIENT: 'Легенда–Властелин', DIVINE_IMMORTAL: 'Божество–Титан' },
    rankShort: { HERALD_GUARDIAN: 'Рекрут', CRUSADER_ARCHON: 'Рыцарь', LEGEND_ANCIENT: 'Легенда', DIVINE_IMMORTAL: 'Божество' },
    pos: { all: 'Все роли', 1: 'Керри', 2: 'Мид', 3: 'Оффлейн', 4: 'Поз. 4', 5: 'Поз. 5' },
    posChip: { 1: 'Керри', 2: 'Мид', 3: 'Офф', 4: 'Поз. 4', 5: 'Поз. 5' },
    posLong: { 1: 'керри (позиция 1)', 2: 'мидер (позиция 2)', 3: 'оффлейнер (позиция 3)', 4: 'саппорт четвёртой позиции', 5: 'саппорт пятой позиции' },
    attr: { str: 'Сила', agi: 'Ловкость', int: 'Интеллект', all: 'Универсальный' },
    attack: { Melee: 'Ближний бой', Ranged: 'Дальний бой' },
    col: { hero: 'Герой', tier: 'Тир', wr: 'Винрейт', pick: 'Пикрейт', games: 'Матчи', curve: 'По рангам', days: '30 дней', roles: 'Роли' },
    search: 'Найти героя',
    filters: 'Ранг и роль',
    none: 'Таких героев нет.',
    heroes: 'Герои',
    games: (n) => `${n} матчей`,
    updated: (d) => `Обновлено ${d}`,
    date: 'ru-RU',
  },
};

/** URL part of a hero: "Nature's Prophet" → "natures-prophet". */
export const heroSlug = (name) => name.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const unq = (x) => x.replace(/\\'/g, "'");
const strings = (list) => [...list.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((m) => unq(m[1]));

/**
 * Items whose main effect is the same (attack lifesteal: Vladmir's Offering, Satanic, Mask of Madness):
 * a build suggests only the most-taken one. A copy of src/data/sameEffect.ts (the app's rule).
 */
const SAME_EFFECT = [[81, 156, 172]];
function oneOfEach(items) {
  const keep = new Set(SAME_EFFECT.map((g) => items.filter((x) => g.includes(x[0])).sort((a, b) => b[1] - a[1])[0]).filter(Boolean));
  return items.filter((x) => !SAME_EFFECT.some((g) => g.includes(x[0])) || keep.has(x));
}
export function dropSameEffect(b) {
  if (!b?.positions) return b;
  const positions = Object.fromEntries(Object.entries(b.positions).map(([p, byRank]) => [p, Object.fromEntries(Object.entries(byRank).map(([r, x]) => [r, { ...x, items: oneOfEach(x.items ?? []) }]))]));
  const final = b.final && Object.fromEntries(Object.entries(b.final).map(([p, f]) => [p, { ...f, items: oneOfEach(f.items ?? []) }]));
  return { ...b, positions, ...(final ? { final } : {}) };
}

/** Russian hero names and slang from src/i18n/heroNamesRu.ts (a .ts file: read as text): key → { ru, aliases }. */
export function parseRuNames(src) {
  const out = {};
  for (const m of src.matchAll(/^\s+([a-z0-9_]+): \{ ru: '((?:[^'\\]|\\.)*)', aliases: \[([^\]]*)\]/gm)) out[m[1]] = { ru: unq(m[2]), aliases: strings(m[3]) };
  return out;
}

/** English slang from src/i18n/heroAliasesEn.ts: key → aliases ("magina", "es"…). */
export function parseEnAliases(src) {
  const out = {};
  for (const m of src.matchAll(/^\s+([a-z0-9_]+): \[([^\]]*)\]/gm)) out[m[1]] = strings(m[2]);
  return out;
}

const fmt = (lang, x, digits = 1) => x.toLocaleString(TEXT[lang].date, { minimumFractionDigits: digits, maximumFractionDigits: digits });
const num = (lang, n) => Math.round(n).toLocaleString(TEXT[lang].date);
const signed = (lang, x) => `${x >= 0 ? '+' : '−'}${fmt(lang, Math.abs(x))}`;

/* ------------------------------------------------------------------ */
/* The meta table: one function for the server and the page's script.  */
/* Self-contained (embedded with Function#toString): no outer names.   */
/* ------------------------------------------------------------------ */

/**
 * Rows of the meta table for a rank ('ALL' | bracket) and a position ('all' |
 * '1'..'5'). stats = role-stats.json ({ rank: { heroId: [[games, wins] × 5] } }).
 * A position lists the heroes that really play it (8% of their games, 200+).
 * Tier: by the win rate shrunk toward 50% (1000 games), as a share of the
 * listed heroes — S the top 10%, A the next 20%, B 35%, C 20%, D the rest.
 */
export function metaRows(stats, ids, rank, pos) {
  const BR = ['HERALD_GUARDIAN', 'CRUSADER_ARCHON', 'LEGEND_ANCIENT', 'DIVINE_IMMORTAL'];
  const pick = (s) => {
    if (!s) return null;
    let g = 0, w = 0, tot = 0;
    for (const x of s) tot += x[0];
    if (pos === 'all') { g = tot; for (const x of s) w += x[1]; } else {
      g = s[pos - 1][0]; w = s[pos - 1][1];
      if (g < 200 || g / tot < 0.08) return null;
    }
    return g > 0 ? { g, w } : null;
  };
  let total = 0;
  for (const id in stats[rank]) for (const x of stats[rank][id]) total += x[0];
  const matches = total / 10;
  const rows = [];
  for (const id of ids) {
    const r = pick(stats[rank][id]);
    if (!r) continue;
    const curve = BR.map((b) => { const c = pick(stats[b] && stats[b][id]); return c && c.g >= 100 ? (100 * c.w) / c.g : null; });
    const ends = curve[0] != null && curve[3] != null ? curve[3] - curve[0] : null;
    rows.push({ id, g: r.g, wr: (100 * r.w) / r.g, pick: (100 * r.g) / matches, score: (100 * (r.w + 500)) / (r.g + 1000), curve, trend: ends, tier: 'D' });
  }
  const sorted = rows.slice().sort((a, b) => b.score - a.score);
  sorted.forEach((x, i) => { const q = i / sorted.length; x.tier = q < 0.1 ? 'S' : q < 0.3 ? 'A' : q < 0.65 ? 'B' : q < 0.85 ? 'C' : 'D'; });
  return sorted;
}

/**
 * The rank curve: four dots (Herald–Guardian → Divine–Immortal, null = too few
 * games) around a dashed 50% line, 64 × 22.
 */
export function sparkSvg(curve, trend) {
  const pts = [];
  curve.forEach((v, i) => { if (v != null) pts.push([6 + i * 17.33, Math.max(3, Math.min(19, 11 - (v - 50) * 1.5))]); });
  if (pts.length < 2) return '<span class="dim">—</span>';
  const tone = trend == null ? 'flat' : trend >= 1.5 ? 'up' : trend <= -1.5 ? 'down' : 'flat';
  const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('');
  return '<svg class="spark ' + tone + '" viewBox="0 0 64 22" width="64" height="22" aria-hidden="true"><line x1="2" x2="62" y1="11" y2="11" class="mid"/><path d="' + d + '"/>' +
    pts.map((p) => '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="2.6"/>').join('') + '</svg>';
}

/**
 * Win rates by day (public/data/daily.json, scripts/stratz/daily.mjs) for one
 * rank ('ALL' = every rank group summed): { heroId: [week, …line] }, ×10 and
 * rounded (one decimal) to keep the page light.
 * - week: the last 7 days against the 7 before, in points (null under 300
 *   games in either week);
 * - line: the win rate of each day over 3 days (that day and the two before;
 *   null for the first two days and under 60 games).
 * `since` (unix seconds, the patch's release): days up to its day are left
 * out, so a patch's jump does not swamp its own meta's line.
 * daily.json's population differs from the table's, so only changes are shown.
 */
export function dayTrends(daily, rank, since = null) {
  const brs = rank === 'ALL' ? Object.keys(daily.brackets) : [rank];
  const idx = daily.days.map((_, i) => i).filter((i) => since == null || daily.days[i] > Math.floor(since / 86400) * 86400);
  const n = idx.length;
  const out = {};
  if (!brs.length || !daily.brackets[brs[0]]) return out;
  for (const id of Object.keys(daily.brackets[brs[0]])) {
    const cells = idx.map((i) => brs.reduce((a, b) => { const c = daily.brackets[b][id][i]; return [a[0] + c[0], a[1] + c[1]]; }, [0, 0]));
    const sum = (from, to) => cells.slice(Math.max(0, from), to).reduce((a, c) => [a[0] + c[0], a[1] + c[1]], [0, 0]);
    let week = null;
    if (n >= 14) {
      const a = sum(n - 7, n), b = sum(n - 14, n - 7);
      if (a[0] >= 300 && b[0] >= 300) week = Math.round(10 * ((100 * a[1]) / a[0] - (100 * b[1]) / b[0]));
    }
    const line = cells.map((_, i) => { if (i < 2) return null; const s = sum(i - 2, i + 1); return s[0] >= 60 ? Math.round((1000 * s[1]) / s[0]) : null; });
    out[id] = [week, ...line];
  }
  return out;
}

/** Rows of metaRows with their day trends (dayTrends of the same rank): x.week (points or null), x.days (the line in %). */
export function withDays(rows, trends) {
  rows.forEach((x) => {
    const d = trends && trends[x.id];
    x.week = d && d[0] != null ? d[0] / 10 : null;
    x.days = d ? d.slice(1).map((v) => (v == null ? null : v / 10)) : null;
  });
  return rows;
}

/**
 * The 30-day line, 76 × 22: the hero's win rate by day around its own average
 * (dashed), coloured by the week's change. No scale: only the shape and the
 * week's number are meaningful (see dayTrends).
 */
export function daySpark(line, week) {
  const vals = (line || []).filter((v) => v != null);
  if (vals.length < 5) return '<span class="dim">—</span>';
  const mean = vals.reduce((a, v) => a + v, 0) / vals.length;
  const span = Math.max(2.5, ...vals.map((v) => Math.abs(v - mean)));
  const step = 72 / Math.max(1, line.length - 1);
  const y = (v) => (11 - ((v - mean) / span) * 8).toFixed(1);
  let d = '', pen = false, last = null;
  line.forEach((v, i) => {
    if (v == null) { pen = false; return; }
    d += (pen ? 'L' : 'M') + (2 + i * step).toFixed(1) + ',' + y(v); pen = true; last = [2 + i * step, v];
  });
  const tone = week == null ? 'flat' : week >= 1 ? 'up' : week <= -1 ? 'down' : 'flat';
  return '<svg class="spark days ' + tone + '" viewBox="0 0 76 22" width="76" height="22" aria-hidden="true"><line x1="2" x2="74" y1="11" y2="11" class="mid"/><path d="' + d + '"/><circle cx="' + last[0].toFixed(1) + '" cy="' + y(last[1]) + '" r="2.4"/></svg>';
}

/**
 * The patch's winners and losers (daily.json's patch baseline): each hero's
 * win rate on the complete days after the release day against the week
 * before it, in points. { heroId: { delta, g } } for heroes with 300+ games
 * before and 1 000+ after; null without a baseline.
 */
export function patchShift(daily, rank = 'ALL') {
  const p = daily && daily.patch;
  if (!p || !p.pre) return null;
  const brs = rank === 'ALL' ? Object.keys(p.pre) : [rank];
  const release = Math.floor(Date.parse(p.releasedUtc) / 1000 / 86400) * 86400;
  const after = daily.days.map((d, i) => (d > release ? i : -1)).filter((i) => i >= 0);
  if (after.length < 3) return null;
  const out = {};
  for (const id of Object.keys(p.pre[brs[0]])) {
    const pre = brs.reduce((a, b) => [a[0] + p.pre[b][id][0], a[1] + p.pre[b][id][1]], [0, 0]);
    const post = after.reduce((a, i) => brs.reduce((s, b) => { const c = daily.brackets[b][id][i]; return [s[0] + c[0], s[1] + c[1]]; }, a), [0, 0]);
    if (pre[0] < 300 || post[0] < 1000) continue;
    out[id] = { delta: (100 * post[1]) / post[0] - (100 * pre[1]) / pre[0], g: post[0] };
  }
  return out;
}

/**
 * One hero of the meta table: the row (on a phone only Hero, Tier, Win rate)
 * and its details row, opened by a tap (pick rate, matches, the rank curve with
 * its four win rates, roles). Fewer than 2 000 matches: marked "few data".
 * h: { id, n: name, s: href, k: portrait key, p: main positions }; t: labels.
 */
export function rowHtml(x, i, h, t) {
  const FEW = 2000;
  const e = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const f = (v) => v.toLocaleString(t.loc, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const w = Math.max(0, Math.min(100, (x.wr - 40) * 5));
  const trend = x.trend == null ? '' : (x.trend >= 0 ? '+' : '−') + f(Math.abs(x.trend)) + '\u00a0' + t.pp;
  const few = x.g < FEW ? '<span class="few" title="' + e(t.fewTip) + '">' + e(t.few) + '</span>' : '';
  const values = t.ranks.map((r, k) => r + ' ' + (x.curve[k] == null ? '—' : f(x.curve[k]) + '%')).join(' · ');
  const curve = t.spark(x.curve, x.trend) + (trend ? '<span class="tr">' + trend + '</span>' : '');
  const roles = h.p.map((p) => '<span class="chip">' + e(t.chips[p]) + '</span>').join('');
  const wk = x.week == null ? '' : (x.week >= 0 ? '+' : '−') + f(Math.abs(x.week)) + '\u00a0' + t.pp;
  const days = x.days ? t.daySpark(x.days, x.week) + (wk ? '<span class="tr">' + wk + '</span>' : '') : '<span class="dim">—</span>';
  return '<tr class="row" data-id="' + x.id + '"><td class="n">' + (i + 1) + '</td>' +
    '<td class="hero"><a href="' + e(h.s) + '"><img src="/heroes/sm/' + e(h.k) + '.webp" alt="" width="64" height="36" loading="lazy" decoding="async" /><span>' + e(h.n) + '</span></a></td>' +
    '<td><span class="tier t-' + x.tier + '" role="img" aria-label="' + e(t.tierWord) + ' ' + x.tier + '" title="' + e(t.tierWord) + ' ' + x.tier + '">' + x.tier + '</span></td>' +
    '<td class="num"><span class="wr ' + (x.wr >= 50 ? 'pos' : 'neg') + '">' + f(x.wr) + '%</span>' + few + '<span class="bar"><i style="width:' + w.toFixed(0) + '%"></i></span></td>' +
    '<td class="num opt-m">' + f(x.pick) + '%</td>' +
    '<td class="num opt">' + Math.round(x.g).toLocaleString(t.loc) + '</td>' +
    '<td class="curve opt-m" title="' + e(values) + '">' + curve + '</td>' +
    '<td class="curve days opt-m" title="' + e(t.dayTip) + '">' + days + '</td>' +
    '<td class="opt roles">' + roles + '</td>' +
    '<td class="exp"><button type="button" aria-expanded="false" aria-label="' + e(t.more + ': ' + h.n) + '"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button></td></tr>' +
    '<tr class="more" data-for="' + x.id + '"><td colspan="10"><dl>' +
    '<div><dt>' + e(t.col.pick) + '</dt><dd>' + f(x.pick) + '%</dd></div>' +
    '<div><dt>' + e(t.col.games) + '</dt><dd>' + Math.round(x.g).toLocaleString(t.loc) + few + '</dd></div>' +
    '<div class="wide"><dt>' + e(t.col.curve) + '</dt><dd>' + curve + '<span class="vals">' + e(values) + '</span></dd></div>' +
    (x.days ? '<div class="wide"><dt>' + e(t.col.days) + '</dt><dd>' + days + '<span class="vals">' + e(t.dayTip) + '</span></dd></div>' : '') +
    (roles ? '<div class="wide"><dt>' + e(t.col.roles) + '</dt><dd>' + roles + '</dd></div>' : '') +
    '</dl></td></tr>';
}

/**
 * "The meta for you": the player's 90-day heroes (mine: [{ id, g, w }]) against
 * the meta rows of their rank (metaRows(…, rank, 'all')). pos: hero id → main
 * positions. Returns
 * - good: played 5+ times, tier S–B and won at least half — keep playing them;
 * - fallen: played 5+ times, now tier C or D;
 * - fresh: tier S or A, played fewer than 3 times, sharing a main position with
 *   the player's pool (the positions holding 20%+ of their games);
 * - roles: those positions, the most played first.
 * Up to 6 each.
 */
export function myMeta(rows, mine, pos) {
  const byId = {}; rows.forEach((x) => { byId[x.id] = x; });
  const played = mine.filter((m) => m.g > 0 && byId[m.id]).sort((a, b) => b.g - a.g);
  const share = {}; let total = 0;
  played.forEach((m) => { const p = pos[m.id] || []; p.forEach((r) => { share[r] = (share[r] || 0) + m.g / p.length; }); if (p.length) total += m.g; });
  const roles = Object.keys(share).filter((r) => share[r] >= total * 0.2).sort((a, b) => share[b] - share[a]);
  const often = played.filter((m) => m.g >= 5);
  const good = often.filter((m) => 'SAB'.indexOf(byId[m.id].tier) >= 0 && m.w * 2 >= m.g)
    .sort((a, b) => b.w / b.g - a.w / a.g || b.g - a.g).slice(0, 6);
  const fallen = often.filter((m) => 'CD'.indexOf(byId[m.id].tier) >= 0).slice(0, 6);
  const own = {}; mine.forEach((m) => { if (m.g >= 3) own[m.id] = 1; });
  const fresh = rows.filter((x) => (x.tier === 'S' || x.tier === 'A') && !own[x.id] && (pos[x.id] || []).some((r) => roles.indexOf(r) >= 0)).slice(0, 6);
  return { good, fallen, fresh, roles };
}

/* ------------------------------------------------------------------ */
/* Data                                                                */
/* ------------------------------------------------------------------ */

export function loadHeroData(root) {
  const read = (p) => JSON.parse(readFileSync(path.join(root, p), 'utf8'));
  const maybe = (p) => { try { return read(p); } catch { return null; } };
  return makeModel({
    heroes: read('public/data/heroes.json'),
    meta: read('public/data/meta.json'),
    roles: read('public/data/role-stats.json'),
    matchups: { ALL: read('public/data/matchups.json'), ...read('public/data/matchups-by-bracket.json') },
    synergy: { ALL: read('public/data/synergy.json'), ...read('public/data/synergy-by-bracket.json') },
    buildIndex: maybe('public/builds/index.json'),
    build: (id) => dropSameEffect(maybe(`public/builds/${id}.json`)),
    lanes: (id) => maybe(`public/builds/lanes/${id}.json`),
    daily: maybe('public/data/daily.json'),
    ru: parseRuNames(readFileSync(path.join(root, 'src/i18n/heroNamesRu.ts'), 'utf8')),
    enAliases: parseEnAliases(readFileSync(path.join(root, 'src/i18n/heroAliasesEn.ts'), 'utf8')),
    seenPairs: loadSeenPairs(root),
  });
}

/** Win rates of every hero over all its matchup rows (src/scoring/baseline.ts). */
function baseWinrates(table) {
  const g = new Map(), w = new Map();
  for (const rows of Object.values(table)) for (const r of rows) {
    if (!(r.games_played > 0)) continue;
    g.set(r.hero_id, (g.get(r.hero_id) ?? 0) + r.games_played);
    w.set(r.hero_id, (w.get(r.hero_id) ?? 0) + r.games_played - r.wins);
  }
  return new Map([...g].map(([id, n]) => [id, (100 * w.get(id)) / n]));
}

export function makeModel(raw) {
  const heroes = raw.heroes
    .filter((h) => raw.roles.ALL[h.id])
    .map((h) => {
      const key = h.key.replace('npc_dota_hero_', '');
      const ru = raw.ru[key]?.ru || h.name;
      const words = h.name.toLowerCase().split(/[\s'-]+/).filter(Boolean);
      // what the search finds besides the English name: the Russian name, slang in both languages, initials ("qop")
      const search = [ru, ...(raw.ru[key]?.aliases ?? []), ...(raw.enAliases?.[key] ?? []), ...(words.length > 1 ? [words.map((w) => w[0]).join('')] : [])];
      return { id: h.id, key, name: h.name, ru, search, slug: heroSlug(h.name), attr: h.primaryAttr, attack: h.attackType, roles: h.roles ?? [] };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  const byId = new Map(heroes.map((h) => [h.id, h]));
  const ids = heroes.map((h) => h.id);
  const base = Object.fromEntries(RANKS.map((r) => [r, baseWinrates(raw.matchups[r])]));
  const matches = Object.fromEntries(RANKS.map((r) => [r, Object.values(raw.roles[r]).flat().reduce((s, x) => s + x[0], 0) / 10]));
  const views = {};
  const view = (rank, pos) => (views[`${rank}/${pos}`] ??= metaRows(raw.roles, ids, rank, pos));
  /** A hero's own positions (most played first): 8% of its games and 500+. */
  const mainPositions = (id) => {
    const s = raw.roles.ALL[id];
    const tot = s.reduce((a, x) => a + x[0], 0);
    return LANES.filter((p) => s[p - 1][0] >= MIN_POS_GAMES && s[p - 1][0] / tot >= MIN_SHARE).sort((a, b) => s[b - 1][0] - s[a - 1][0]);
  };
  return { raw, heroes, byId, ids, base, matches, view, mainPositions, patch: raw.meta.latestPatch, generatedAt: raw.meta.generatedAt, seenPairs: raw.seenPairs ?? [] };
}

/** Matchups of a hero at a rank: rows with the other hero's win rate and its advantage over this one. */
function pairs(model, id, rank) {
  const rows = model.raw.matchups[rank]?.[id] ?? [];
  const base = model.base[rank];
  const bh = base.get(id) ?? 50;
  const min = rank === 'ALL' ? MIN_PAIR.ALL : MIN_PAIR.bracket;
  return rows
    .filter((r) => r.games_played >= min && model.byId.has(r.hero_id) && r.hero_id !== id)
    .map((r) => {
      const g = r.games_played;
      const wr = (100 * (g - r.wins)) / g; // the other hero's win rate against this one
      const adv = wr - ((base.get(r.hero_id) ?? 50) - (bh - 50));
      return { id: r.hero_id, g, wr, adv: (adv * g) / (g + SHRINK_K) };
    });
}

export function heroModel(model, id) {
  const h = model.byId.get(id);
  const s = model.raw.roles.ALL[id];
  const g = s.reduce((a, x) => a + x[0], 0);
  const w = s.reduce((a, x) => a + x[1], 0);
  const main = model.mainPositions(id);
  const pos = main[0] ?? String(s.indexOf(s.reduce((a, b) => (b[0] > a[0] ? b : a))) + 1);
  const row = model.view('ALL', pos).find((x) => x.id === id) ?? model.view('ALL', 'all').find((x) => x.id === id);
  const all = model.view('ALL', 'all').find((x) => x.id === id);
  const counters = {}, victims = {};
  for (const r of RANKS) {
    const p = pairs(model, id, r);
    counters[r] = p.filter((x) => x.adv > 0).sort((a, b) => b.adv - a.adv).slice(0, 10);
    victims[r] = p.filter((x) => x.adv < 0).sort((a, b) => a.adv - b.adv).slice(0, 10).map((x) => ({ ...x, wr: 100 - x.wr, adv: -x.adv }));
  }
  // teammates: the team with both heroes vs both heroes' usual win rates
  const base = model.base.ALL;
  const allies = (model.raw.synergy.ALL[id] ?? [])
    .filter((r) => r.games_played >= MIN_PAIR.ALL && model.byId.has(r.hero_id) && r.hero_id !== id)
    .map((r) => {
      const wr = (100 * r.wins) / r.games_played;
      const adv = wr - ((base.get(id) ?? 50) + (base.get(r.hero_id) ?? 50) - 50);
      return { id: r.hero_id, g: r.games_played, wr, adv: (adv * r.games_played) / (r.games_played + SHRINK_K) };
    })
    .filter((x) => x.adv > 0)
    .sort((a, b) => b.adv - a.adv)
    .slice(0, 8);
  return {
    hero: h, g, wr: (100 * w) / g, pick: (100 * g) / model.matches.ALL, main, pos, tier: row?.tier ?? 'D', allTier: all?.tier ?? 'D',
    curve: all?.curve ?? [null, null, null, null], trend: all?.trend ?? null,
    positions: LANES.map((p) => ({ p, g: s[p - 1][0], share: s[p - 1][0] / g, wr: s[p - 1][0] ? (100 * s[p - 1][1]) / s[p - 1][0] : 0 })),
    brackets: BRACKETS.map((b) => { const x = model.raw.roles[b][id] ?? []; const bg = x.reduce((a, y) => a + y[0], 0); return { b, g: bg, wr: bg ? (100 * x.reduce((a, y) => a + y[1], 0)) / bg : null }; }),
    counters, victims, allies,
    lanes: laneModel(model, id, pos),
    build: buildModel(model, id, pos),
    similar: model.view('ALL', pos).filter((x) => x.id !== id).slice(0, 6).map((x) => x.id),
  };
}

/**
 * Lane partners (the ally in the same lane, STRATZ laneOutcome isWith): the
 * lanes won with each, against the hero's own usual lane win share at that
 * position — shrunk by lanes/(lanes + 150) like the draft's lane bonus.
 */
function laneModel(model, id, pos) {
  if (pos === '2') return null;
  const l = model.raw.lanes(id)?.positions?.[pos]?.ALL;
  if (!l) return null;
  const rows = Object.entries(l.partners)
    .map(([pid, [, won, lost]]) => {
      const n = won + lost;
      const share = (100 * won) / n;
      return { id: Number(pid), n, share, adv: ((share - l.avg * 100) * n) / (n + 150) };
    })
    .filter((x) => x.n >= MIN_LANES && x.adv > 0 && model.byId.has(x.id))
    .sort((a, b) => b.adv - a.adv)
    .slice(0, 5);
  return { avg: l.avg, rows };
}

/** The usual build at the hero's main position: Divine–Immortal games when there are enough (src/data/dataset.ts chooseBuild). */
function buildModel(model, id, pos) {
  const b = model.raw.build(id)?.positions?.[pos];
  const idx = model.raw.buildIndex;
  if (!b || !idx) return null;
  const pro = b.DIVINE_IMMORTAL && !b.DIVINE_IMMORTAL.low && b.DIVINE_IMMORTAL.m >= 2000;
  const x = pro ? b.DIVINE_IMMORTAL : b.ALL;
  if (!x) return null;
  const item = (i) => idx.items[i] && { key: idx.items[i][0], name: idx.items[i][1] };
  const ab = (i) => idx.abilities[i] && { key: idx.abilities[i][0], en: idx.abilities[i][1], ru: idx.abilities[i][2] };
  return {
    rank: pro ? 'DIVINE_IMMORTAL' : 'ALL', m: x.m,
    // builds refresh weekly and on a new patch: right after one they may still be the previous patch's
    oldPatch: idx.patch && idx.patch !== model.patch ? idx.patch : null,
    start: x.start.filter((s) => s[1] >= 0.3).map(([i, pct, q]) => ({ ...item(i), pct, q })).filter((s) => s.key),
    boots: x.boots.slice(0, 1).map(([i, pct, min]) => ({ ...item(i), pct, min })).filter((s) => s.key),
    core: x.items.filter((s) => s[1] >= 0.35).sort((a, b) => a[2] - b[2]).map(([i, pct, min]) => ({ ...item(i), pct, min })).filter((s) => s.key).slice(0, 7),
    late: x.items.filter((s) => s[1] >= 0.1 && s[1] < 0.35).sort((a, b) => b[1] - a[1]).map(([i, pct, min]) => ({ ...item(i), pct, min })).filter((s) => s.key).slice(0, 6),
    skills: x.skills.slice().sort((a, b) => a[1] - b[1]).map(([i, lvl]) => ({ ...ab(i), lvl })).filter((s) => s.key),
    talents: x.talents.map(([lvl, a, c]) => {
      const pickA = (a[1] ?? 0) >= (c[1] ?? 0);
      const t = pickA ? a : c;
      return { lvl, ...ab(t[0]), pct: t[1] };
    }).filter((t) => t.key),
  };
}


/**
 * Right after a patch the window is short (patch younger than 7 days: the
 * last 7 days, the pre-patch days at a quarter weight — meta.json
 * matchupWindow.patch). Say so on every data page: people look for the new
 * meta in the first days, and the numbers are still settling.
 */
export function patchAge(model) {
  const rel = model.raw.meta.matchupWindow?.patch?.releasedUtc;
  if (!rel) return null;
  return Math.max(0, Math.floor((new Date(model.generatedAt) - new Date(rel)) / 86400000));
}
function patchNotice(model, lang) {
  const days = patchAge(model);
  if (days == null || days >= 7) return '';
  const p = model.patch;
  const when = lang === 'ru'
    ? (days === 0 ? 'сегодня' : days === 1 ? 'вчера' : `${days} ${days < 5 ? 'дня' : 'дней'} назад`)
    : (days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`);
  const text = lang === 'ru'
    ? `Патч ${p} вышел ${when}. Цифры уже по новому патчу, но матчей пока меньше обычного, а дни до патча учтены с весом в четверть — первую неделю мета ещё устаканивается. Обновляем каждый день.`
    : `Patch ${p} came out ${when}. The numbers are already the new patch's, but there are fewer matches than usual and the pre-patch days still count at a quarter — the meta settles during the first week. Updated daily.`;
  return `<p class="notice"><b>${esc(lang === 'ru' ? `Новый патч ${p}` : `New patch ${p}`)}</b> ${esc(text)} <a href="${pageUrl('methodology', lang)}#data">${esc(lang === 'ru' ? 'Подробнее' : 'More')}</a></p>`;
}

/* ------------------------------------------------------------------ */
/* Pages                                                               */
/* ------------------------------------------------------------------ */

const heroPath = (h) => `heroes/${h.slug}`;
/** Heroes are named in English on every page, as in the game (the Russian name is for search and the page title). */
const heroName = (h) => h.name;
const portrait = (h, w = 64, eager = false) => `<img src="/heroes/${w <= 64 ? 'sm/' : ''}${esc(h.key)}.webp" alt="" width="${w}" height="${Math.round((w * 144) / 256)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async" />`;
const dateOf = (model, lang) => new Date(model.generatedAt).toLocaleDateString(TEXT[lang].date, { day: 'numeric', month: 'long', year: 'numeric' });
const tierBadge = (t) => `<span class="tier t-${t}">${t}</span>`;
const list = (items) => items.join(', ').replace(/, ([^,]*)$/, ' & $1');
const listRu = (items) => items.join(', ').replace(/, ([^,]*)$/, ' и $1');

/** Labels for rowHtml / sparkSvg. */
const rowLabels = (lang) => ({
  loc: TEXT[lang].date,
  chips: TEXT[lang].posChip,
  col: TEXT[lang].col,
  ranks: BRACKETS.map((b) => TEXT[lang].rankShort[b]),
  pp: lang === 'ru' ? 'п.п.' : 'pp',
  tierWord: lang === 'ru' ? 'Тир' : 'Tier',
  few: FEW_TEXT[lang].few,
  fewTip: FEW_TEXT[lang].tip,
  more: lang === 'ru' ? 'Подробнее' : 'Details',
  dayTip: lang === 'ru' ? 'Винрейт по дням за 30 дней (все позиции) и изменение за неделю: последние 7 дней против 7 до них.' : 'Win rate by day over 30 days (all positions) and the change this week: the last 7 days against the 7 before.',
  spark: sparkSvg,
  daySpark,
});

/** The sample-size mark: fewer than 2 000 matches behind a number. */
export const FEW_GAMES = 2000;
const FEW_TEXT = {
  en: { few: 'few data', tip: 'Fewer than 2,000 matches: this number can still move noticeably.' },
  ru: { few: 'мало данных', tip: 'Меньше 2 000 матчей: цифра ещё может заметно сдвинуться.' },
};
const fewMark = (lang, g) => (g < FEW_GAMES ? `<span class="few" title="${esc(FEW_TEXT[lang].tip)}">${esc(FEW_TEXT[lang].few)}</span>` : '');

const COPY = {
  en: {
    metaTitle: (p) => `Dota 2 Meta ${p}: Hero Tier List & Win Rates by Rank and Role | LastPick`,
    metaDesc: (p, n) => `The Dota 2 ${p} meta from ${n} recent matches: every hero's tier, win rate and pick rate by rank and position, and how its win rate changes with rank. Updated daily.`,
    metaH1: (p) => `Dota 2 meta ${p}: hero tier list and win rates`,
    metaLead: (p, n) => `Tier, win rate and pick rate of every hero in patch ${p}, from ${n} public matches — for your rank and your role. The “By rank” line shows how a hero's win rate moves from Herald to Divine.`,
    best: 'Best heroes for each role',
    bestLead: 'The top five by win rate at each position, all ranks.',
    skill: 'Get better with rank',
    skillLead: 'Their win rate grows from Herald–Guardian to Divine–Immortal: they reward practice and coordination.',
    stomp: 'Strongest in low ranks',
    stompLead: 'They win most in Herald–Guardian and lose ground as the rank goes up: simple to play well, easy to punish later.',
    weekUp: 'Up this week',
    weekUpLead: 'The biggest win rate gains over the last 7 days against the 7 before, all ranks.',
    weekDown: 'Down this week',
    weekDownLead: 'The biggest win rate drops over the last 7 days against the 7 before, all ranks.',
    patchTitle: (p) => `Winners and losers of patch ${p}`,
    patchLead: (p, n) => `How each hero's win rate changed after ${p} came out: the days since the release against the ${n} days before it, ranked matches of all ranks.`,
    patchUp: 'Winners',
    patchDown: 'Losers',
    sleeper: 'Underrated: winning, rarely picked',
    sleeperLead: 'A high win rate, picked in fewer than one match in twenty-five.',
    how: 'How to read the table',
    tableNote: 'Tap a column header to sort. By rank: win rate in Herald, Crusader, Legend and Divine brackets (four dots, the dashed line is 50%) and the change from first to last in percentage points. 30 days: the win rate by day and the change over the last week. “Few data”: under 2,000 matches.',
    howText: [
      'Tier ranks the heroes in the chosen view by win rate, corrected for sample size (a hero with few games is pulled toward 50%): S is the top 10%, then A 20%, B 35%, C 20% and D the rest.',
      'Pick rate is the share of matches with the hero (in the chosen role). A role lists only heroes that really play it — 8% of their games or more.',
      'By rank: the hero\'s win rate in Herald–Guardian, Crusader–Archon, Legend–Ancient and Divine–Immortal (four dots; the dashed line is 50%), and the difference between the first and the last in percentage points (pp).',
      'A number marked “few data” rests on fewer than 2,000 matches and can still move noticeably.',
      '30 days: the hero\'s win rate by day (each point over 3 days, the dashed line is the hero\'s own average) and the change this week — the last 7 complete days against the 7 before, in points. It comes from ranked matches by day, a different sample from the table, so it shows how a hero moves, not its level.',
    ],
    source: (n, d, days) => `Source: ${n} ranked and unranked public matches of patch ${d}, the last ${days} days. Rebuilt every day.`,
    faq: 'Questions',
    qBest: (p) => `Who are the best heroes in Dota 2 patch ${p}?`,
    aBest: (p, top, perRole) => `Across all ranks the highest-rated heroes of patch ${p} are ${top}. By role: ${perRole}.`,
    qLow: 'Which heroes are best for low ranks?',
    aLow: (l) => `Heroes that gain the most in Herald–Guardian compared with higher ranks: ${l}.`,
    cta: 'Pick a counter for your next game',
    ctaBtn: 'Open the draft',
  },
  ru: {
    metaTitle: (p) => `Мета Dota 2 ${p}: тир-лист и винрейт героев по рангу и роли | LastPick`,
    metaDesc: (p, n) => `Мета доты ${p}: тир-лист героев Dota 2 по ${n} свежим матчам — тир, винрейт и пикрейт по рангу и позиции, кто растёт с рангом. Каждый день.`,
    metaH1: (p) => `Мета Dota 2 ${p}: тир-лист и винрейт героев`,
    metaLead: (p, n) => `Тир, винрейт и пикрейт каждого героя в патче ${p} по ${n} публичным матчам — под твой ранг и твою роль. Линия «По рангам» показывает, как винрейт героя меняется от Рекрута до Божества.`,
    best: 'Лучшие герои на каждую роль',
    bestLead: 'Пятёрка по винрейту на каждой позиции, все ранги.',
    skill: 'Сильнее с ростом ранга',
    skillLead: 'Их винрейт растёт от Рекрута–Стража к Божеству–Титану: они вознаграждают опыт и игру командой.',
    stomp: 'Сильнее всего на низких рангах',
    stompLead: 'Больше всего побеждают на Рекруте–Страже и сдают с ростом ранга: в них легко играть, но выше их легко наказать.',
    weekUp: 'За неделю выросли',
    weekUpLead: 'Сильнее всего прибавили в винрейте: последние 7 дней против 7 до них, все ранги.',
    weekDown: 'За неделю упали',
    weekDownLead: 'Сильнее всего потеряли в винрейте: последние 7 дней против 7 до них, все ранги.',
    patchTitle: (p) => `Победители и проигравшие патча ${p}`,
    patchLead: (p, n) => `Как изменился винрейт героев после выхода ${p}: дни после релиза против ${n} ${n === 1 ? 'дня' : 'дней'} до него, рейтинговые матчи всех рангов.`,
    patchUp: 'Победители',
    patchDown: 'Проигравшие',
    sleeper: 'Недооценённые: побеждают, но их редко берут',
    sleeperLead: 'Высокий винрейт, а пикают реже чем в одном матче из двадцати пяти.',
    how: 'Как читать таблицу',
    tableNote: 'Нажми на заголовок колонки, чтобы отсортировать. По рангам — винрейт на Рекруте, Рыцаре, Легенде и Божестве (четыре точки, пунктир — 50%) и разница между первым и последним в процентных пунктах. 30 дней — винрейт по дням и изменение за последнюю неделю. «Мало данных» — меньше 2 000 матчей.',
    howText: [
      'Тир — место героя в выбранном срезе по винрейту с поправкой на объём выборки (герой с малым числом игр тянется к 50%): S — лучшие 10%, затем A 20%, B 35%, C 20% и D остальные.',
      'Пикрейт — доля матчей с этим героем (в выбранной роли). В роли показаны только герои, которые реально на ней играют — от 8% их игр.',
      'По рангам — винрейт героя на Рекруте–Страже, Рыцаре–Герое, Легенде–Властелине и Божестве–Титане (четыре точки, пунктир — 50%) и разница между первым и последним в процентных пунктах (п.п.).',
      'Число с пометкой «мало данных» опирается меньше чем на 2 000 матчей и ещё может заметно сдвинуться.',
      '30 дней — винрейт героя по дням (каждая точка за 3 дня, пунктир — собственное среднее героя) и изменение за неделю: последние 7 полных дней против 7 до них, в процентных пунктах. Это рейтинговые матчи по дням — другая выборка, чем в таблице, поэтому она показывает, куда движется герой, а не его уровень.',
    ],
    source: (n, d, days) => `Источник: ${n} рейтинговых и обычных публичных матчей патча ${d} за последние ${days} дней. Пересчитывается каждый день.`,
    faq: 'Вопросы',
    qBest: (p) => `Кто лучшие герои в патче Dota 2 ${p}?`,
    aBest: (p, top, perRole) => `На всех рангах выше всех в патче ${p} — ${top}. По ролям: ${perRole}.`,
    qLow: 'Какие герои лучше всего на низких рангах?',
    aLow: (l) => `Больше всего выигрывают на Рекруте–Страже по сравнению с высокими рангами: ${l}.`,
    cta: 'Подбери контрпик к следующей игре',
    ctaBtn: 'Открыть драфт',
  },
};

/** The tier list editor (public/pages/tierlist.mjs), loaded on demand; the hash refreshes it in caches. */
const TL_HREF = (() => { try { return `/pages/tierlist.mjs?v=${createHash('sha256').update(readFileSync(new URL('../../public/pages/tierlist.mjs', import.meta.url))).digest('hex').slice(0, 10)}`; } catch { return '/pages/tierlist.mjs'; } })();
const TL = {
  en: {
    open: 'Share the tier list',
    title: 'Tier list',
    close: 'Close',
    hint: 'Drag a hero to another row, or tap a hero and then a row — and it is your own tier list.',
    keys: 'With a keyboard: S, A, B, C, D, X on a hero.',
    tier: 'Tier',
    out: 'Not listed',
    reset: 'Back to the meta',
    download: 'Download',
    share: 'Share',
    metaState: 'The meta, as in the table',
    mine: 'Your tier list (saved in this browser)',
    imgMeta: 'Dota 2 tier list',
    imgMine: 'My Dota 2 tier list',
    cta: 'Make yours at lastpick.pro',
    shareMeta: 'The Dota 2 tier list on LastPick',
    shareMine: 'My Dota 2 tier list — make yours on LastPick',
    saved: 'The picture is downloaded',
    savedLink: 'The picture is downloaded, the link is copied',
    failed: 'Could not make the picture, try again',
    copyLink: 'Copy link',
    linkMine: 'The link to your tier list is copied',
    linkMeta: 'The link is copied',
    sharedTitle: 'A tier list from a link',
    sharedState: 'From a link: change it and share your own',
    sharedEdited: 'Changed: share it as your own',
  },
  ru: {
    open: 'Поделиться тир-листом',
    title: 'Тир-лист',
    close: 'Закрыть',
    hint: 'Перетащи героя в другой ряд или нажми на героя, а потом на ряд — получится твой тир-лист.',
    keys: 'С клавиатуры: S, A, B, C, D, X на герое.',
    tier: 'Тир',
    out: 'Вне списка',
    reset: 'Вернуть мету',
    download: 'Скачать',
    share: 'Поделиться',
    metaState: 'Мета, как в таблице',
    mine: 'Твой тир-лист (сохранён в этом браузере)',
    imgMeta: 'Тир-лист Dota 2',
    imgMine: 'Мой тир-лист Dota 2',
    cta: 'Собери свой на lastpick.pro',
    shareMeta: 'Тир-лист Dota 2 на LastPick',
    shareMine: 'Мой тир-лист Dota 2 — собери свой на LastPick',
    saved: 'Картинка скачана',
    savedLink: 'Картинка скачана, ссылка скопирована',
    failed: 'Не получилось сделать картинку, попробуй ещё раз',
    copyLink: 'Ссылка',
    linkMine: 'Ссылка на твой тир-лист скопирована',
    linkMeta: 'Ссылка скопирована',
    sharedTitle: 'Тир-лист по ссылке',
    sharedState: 'Тир-лист по ссылке: поменяй и поделись своим',
    sharedEdited: 'Изменён: поделись им как своим',
  },
};

/** "The meta for you" (renderHeroesIndex): the panel's words, also passed to its script. */
const MY = {
  en: {
    title: 'The meta for you',
    teaser: 'Your heroes in this meta: your win rate next to everyone’s, what to keep, what fell off and what to try.',
    expand: 'Expand',
    collapse: 'Collapse',
    lead: 'Enter your Dota ID and see your heroes in this meta: they light up in the table next to your own win rate, plus what to keep, what fell off and what to try.',
    label: 'Dota ID or profile link',
    placeholder: 'Dota ID or a Dotabuff / Steam link',
    show: 'Show my meta',
    privacy: 'Your matches load straight from public Dota data in your browser; the ID stays on this device.',
    bad: 'This does not look like a Dota ID. Paste the number from the client (the friend code) or a Dotabuff / OpenDota / Steam profile link.',
    vanity: 'A Steam link with a custom name cannot be read without Steam. Paste the number from a steamcommunity.com/profiles/… link or your Dota ID (the friend code in the client).',
    loading: 'Loading your matches…',
    notFound: 'No player with this ID. Check the number and try again.',
    down: 'Your matches could not be loaded: the data service is unavailable right now — check back in 5 minutes.',
    retry: 'Try again',
    change: 'Change',
    profile: 'Profile',
    hiddenTitle: 'Your matches in Dota are hidden',
    hiddenText: 'In Dota 2 turn on “Expose Public Match Data” (Settings → Options → Social) and play a match: games from then on will show up here (earlier ones stay hidden).',
    empty: 'No matches in the last 90 days: the picks appear once you play.',
    stats: (n, g) => `${n} heroes · ${g} matches in 90 days`,
    rankNote: (r) => `The table shows your rank: ${r}.`,
    onlyMine: 'Only my heroes',
    you: 'you',
    games: (n) => `${n} ${n === 1 ? 'game' : 'games'}`,
    good: 'In the meta and working for you',
    goodLead: 'Your heroes in tier S–B where you win at least half of the games.',
    fallen: 'Your heroes that fell off the meta',
    fallenLead: 'You play them often, but in your rank they are tier C or D now.',
    fresh: 'Try: like your pool and strong now',
    freshLead: (r) => `Tier S or A in your rank, on your roles (${r}), and you barely play them.`,
    noneGood: 'None yet: play a hero 5+ times in the meta tiers S–B to see it here.',
    tierNote: 'tier',
  },
  ru: {
    title: 'Мета под тебя',
    teaser: 'Твои герои в этой мете: твой винрейт рядом с общим, кого оставить, кто выпал и кого попробовать.',
    expand: 'Развернуть',
    collapse: 'Свернуть',
    lead: 'Введи свой Dota ID и посмотри на свою мету: твои герои подсветятся в таблице рядом с твоим винрейтом, а ниже — кого оставить, кто выпал и кого попробовать.',
    label: 'Dota ID или ссылка на профиль',
    placeholder: 'Dota ID или ссылка Dotabuff / Steam',
    show: 'Показать мою мету',
    privacy: 'Матчи грузятся из открытых данных Dota прямо в браузере, ID остаётся на этом устройстве.',
    bad: 'Это не похоже на Dota ID. Вставь число из клиента (код друга) или ссылку на профиль Dotabuff / OpenDota / Steam.',
    vanity: 'Ссылку Steam с выбранным именем не прочитать без Steam. Вставь число из ссылки вида steamcommunity.com/profiles/… или свой Dota ID (код друга в клиенте).',
    loading: 'Загружаем твои матчи…',
    notFound: 'Игрока с таким ID нет. Проверь число и попробуй ещё раз.',
    down: 'Не удалось загрузить матчи: сервис данных сейчас недоступен — проверьте через 5 минут.',
    retry: 'Повторить',
    change: 'Сменить',
    profile: 'Профиль',
    hiddenTitle: 'Твои матчи в Dota скрыты',
    hiddenText: 'В Dota 2 включите «Общедоступная история матчей» (Expose Public Match Data: Настройки → Опции → Социальное) и сыграйте матч: игры с этого момента начнут появляться здесь (прошлые так и останутся скрытыми).',
    empty: 'За последние 90 дней матчей нет: подборки появятся, когда сыграешь.',
    stats: (n, g) => `${n} ${plural(n, 'герой', 'героя', 'героев')} · ${g} ${plural(g, 'матч', 'матча', 'матчей')} за 90 дней`,
    rankNote: (r) => `Таблица показана для твоего ранга: ${r}.`,
    onlyMine: 'Только мои герои',
    you: 'ты',
    games: (n) => `${n} ${plural(n, 'игра', 'игры', 'игр')}`,
    good: 'В мете и у тебя получается',
    goodLead: 'Твои герои в тирах S–B, на которых ты выигрываешь хотя бы половину игр.',
    fallen: 'Твои герои выпали из меты',
    fallenLead: 'Ты играешь на них часто, но на твоём ранге они сейчас в тире C или D.',
    fresh: 'Попробуй: похож на твой пул и сейчас силён',
    freshLead: (r) => `Тир S или A на твоём ранге, на твоих ролях (${r}), а ты на них почти не играешь.`,
    noneGood: 'Пока никого: сыграй на герое 5+ игр из тиров S–B, и он появится здесь.',
    tierNote: 'тир',
  },
};
function plural(n, one, few, many) {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
}

/**
 * The browser side of "The meta for you", serialised into the page. The player:
 * the one marked in the app ("this is me", localStorage lp.playerId, also set by
 * Steam sign-in), else the signed-in account (/api/me), else the form. Their
 * profile comes from the app's fresh cache (lp.players) or from OpenDota
 * (/players/{id}, /wl, /heroes?date=90 — normal games, no Turbo).
 * x: { me(v), draw, st, H, D, L, M: words, rankName, posName, profileHref }.
 */
function myMetaClient(x) {
  var API = 'https://api.opendota.com/api', PK = 'lp.playerId', OPEN = 'lp.myMetaOpen', TTL = 6 * 3600 * 1000;
  var box = document.getElementById('mymeta'); if (!box) return;
  var body = box.querySelector('.mm-body'), M = x.M, L = x.L, H = x.H;
  var BR = ['HERALD_GUARDIAN', 'CRUSADER_ARCHON', 'LEGEND_ANCIENT', 'DIVINE_IMMORTAL'];
  var form = body.innerHTML, busy = 0, cur = null, urlRank = new URLSearchParams(location.search).has('rank');
  var e = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); };
  var f = function (v) { return v.toLocaleString(L.loc, { minimumFractionDigits: 1, maximumFractionDigits: 1 }); };
  var ls = function (k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (_) { return null; } };
  function parseId(s) {
    s = s.trim();
    if (/steamcommunity\.com\/id\//i.test(s)) return 'vanity';
    var m = s.match(/(?:dotabuff\.com|opendota\.com|stratz\.com)\/players\/(\d+)/i) || s.match(/steamcommunity\.com\/profiles\/(\d{17})/i);
    var d = m ? m[1] : /^\d+$/.test(s) ? s : null;
    if (!d) return null;
    if (/^7656\d{13}$/.test(d)) { try { var n = BigInt(d) - BigInt('76561197960265728'); return n > 0n && n <= 4294967295n ? Number(n) : null; } catch (_) { return null; } }
    return d.length <= 10 && +d > 0 && +d <= 4294967295 ? +d : null;
  }
  function get(path) {
    var c = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var tm = setTimeout(function () { if (c) c.abort(); }, 15000);
    return fetch(API + path, c ? { signal: c.signal } : {}).then(function (r) {
      clearTimeout(tm);
      if (r.status === 400 || r.status === 404) throw { kind: 'notFound' };
      if (!r.ok) throw { kind: 'server' };
      return r.json();
    }, function () { clearTimeout(tm); throw { kind: 'server' }; });
  }
  // the app's cached profile (src/player/api.ts): any age; fresh = under 6 h
  function cached(id) {
    try {
      var c = JSON.parse(localStorage.getItem('lp.players') || '{}')[String(id)];
      if (!c || c.v !== 1 || !c.profile || !c.profile.heroes90) return null;
      var p = c.profile;
      return { id: id, name: p.name, avatar: p.avatar, rankTier: p.rankTier, hidden: p.hidden, heroes: p.heroes90.map(function (h) { return { id: h.heroId, g: h.games, w: h.win }; }), fresh: Date.now() - p.fetchedAt < TTL };
    } catch (_) { return null; }
  }
  function fetchPlayer(id) {
    return Promise.all([get('/players/' + id), get('/players/' + id + '/wl'), get('/players/' + id + '/heroes?date=90')]).then(function (r) {
      var p = r[0] && r[0].profile, wl = r[1] || { win: 0, lose: 0 };
      var hs = (r[2] || []).filter(function (h) { return h.games > 0; }).map(function (h) { return { id: +h.hero_id, g: h.games, w: h.win }; });
      if (!p || (!p.personaname && wl.win + wl.lose === 0)) throw { kind: 'notFound' };
      return { id: id, name: p.personaname || '#' + id, avatar: p.avatarfull || null, rankTier: r[0].rank_tier, hidden: !!p.fh_unavailable || wl.win + wl.lose === 0, heroes: hs };
    });
  }
  function bracket(tier) { var m = Math.floor((tier || 0) / 10); return m < 1 || m > 8 ? null : BR[m <= 2 ? 0 : m <= 4 ? 1 : m <= 6 ? 2 : 3]; }
  function btn(cls, text, attr) { return '<button type="button" class="btn ghost ' + cls + '"' + (attr || '') + '>' + e(text) + '</button>'; }
  function head(p, extra) {
    return '<div class="mm-me">' + (p.avatar ? '<img class="mm-ava" src="' + e(p.avatar) + '" alt="" width="48" height="48" />' : '<span class="mm-ava"></span>') +
      '<div class="mm-who"><b>' + e(p.name) + '</b>' + (extra || '') + '</div><div class="mm-acts">' +
      (p.hidden || !p.heroes.length ? '' : btn('mm-only', M.onlyMine, ' aria-pressed="false"')) + btn('mm-change', M.change) +
      '<a class="mm-link" href="' + e(x.profileHref + p.id) + '">' + e(M.profile) + ' →</a></div></div>';
  }
  function card(id, note) {
    var h = H[id];
    return '<a class="hcard" href="' + e(h.s) + '"><img src="/heroes/' + e(h.k) + '.webp" alt="" width="128" height="72" loading="lazy" decoding="async" /><span class="nm">' + e(h.n) + '</span><span class="note">' + note + '</span></a>';
  }
  function tier(t) { return '<span class="tier t-' + t + '">' + t + '</span>'; }
  function you(m) { return e(M.you) + ' ' + f((100 * m.w) / m.g) + '% · ' + e(M.games(m.g)); }
  function list(title, lead, cards, none) {
    if (!cards.length && !none) return '';
    return '<div class="mm-list"><h3>' + e(title) + '</h3><p>' + e(lead) + '</p>' + (cards.length ? '<div class="hgrid">' + cards.join('') + '</div>' : '<p class="dim">' + e(none) + '</p>') + '</div>';
  }
  function show(html, me) { body.innerHTML = html; box.classList.toggle('has-me', !!me); }
  function showForm(msg, value) {
    var had = cur; x.me(null); cur = null;
    if (had) x.draw();
    show(form, false);
    var input = body.querySelector('.mm-id'), out = body.querySelector('.mm-msg');
    if (value) input.value = value;
    if (msg) { out.textContent = msg; out.hidden = false; }
    body.querySelector('.mm-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var id = parseId(input.value);
      if (id === 'vanity' || !id) { out.textContent = id ? M.vanity : M.bad; out.hidden = false; input.focus(); return; }
      load(id, true);
    });
    return input;
  }
  function ready(p) {
    cur = p;
    var br = bracket(p.rankTier), rank = br || 'ALL';
    if (p.hidden) {
      x.me(null); x.draw();
      show(head(p) + '<div class="mm-hidden"><h3>' + e(M.hiddenTitle) + '</h3><p>' + e(M.hiddenText) + '</p></div>', true);
      return;
    }
    var g = {}, games = 0; p.heroes.forEach(function (m) { if (H[m.id]) { g[m.id] = m; games += m.g; } });
    var n = Object.keys(g).length;
    if (br && !urlRank) x.st.rank = br;
    var me = { g: g, only: false, mark: mark };
    x.me(n ? me : null); x.draw();
    var extra = '<span class="dim">' + (n ? e(M.stats(n, games)) : '') + (br ? (n ? ' · ' : '') + e(x.rankName[br]) : '') + '</span>';
    if (!n) { show(head(p, extra) + '<p class="dim mm-empty">' + e(M.empty) + '</p>', true); return; }
    var rows = metaRows(x.D.stats, x.D.ids, rank, 'all'), byId = {};
    rows.forEach(function (r) { byId[r.id] = r; });
    var pos = {}; for (var id in H) pos[id] = H[id].p;
    var r = myMeta(rows, p.heroes.filter(function (m) { return H[m.id]; }), pos);
    var roles = r.roles.map(function (k) { return x.posName[k]; }).join(', ');
    show(head(p, extra) + (br && !urlRank ? '<p class="mm-rank">' + e(M.rankNote(x.rankName[br])) + '</p>' : '') + '<div class="mm-lists">' +
      list(M.good, M.goodLead, r.good.map(function (m) { return card(m.id, tier(byId[m.id].tier) + you(m)); }), M.noneGood) +
      list(M.fallen, M.fallenLead, r.fallen.map(function (m) { return card(m.id, tier(byId[m.id].tier) + you(m)); })) +
      list(M.fresh, M.freshLead(roles), r.fresh.map(function (y) { return card(y.id, tier(y.tier) + f(y.wr) + '%'); })) + '</div>', true);
    var only = body.querySelector('.mm-only');
    if (only) only.addEventListener('click', function () { me.only = !me.only; only.setAttribute('aria-pressed', String(me.only)); x.draw(); });
  }
  // the table: the player's rows lit, their win rate next to everyone's
  function mark(rows) {
    var all = {}; rows.forEach(function (r) { all[r.id] = r; });
    var me = this;
    document.querySelectorAll('#meta tr.row').forEach(function (tr) {
      var id = tr.getAttribute('data-id'), m = me.g[id], r = all[id];
      if (!m || !r) return;
      tr.classList.add('mine');
      var wr = (100 * m.w) / m.g;
      var s = document.createElement('span');
      s.className = 'you';
      s.innerHTML = e(M.you) + ' <b class="' + (wr >= r.wr ? 'pos' : 'neg') + '">' + f(wr) + '%</b> · ' + e(M.games(m.g));
      tr.querySelector('td.hero').appendChild(s);
    });
  }
  function load(id, typed) {
    var my = ++busy, hit = cached(id);
    if (hit && hit.fresh) { if (typed) ls(PK, String(id)); ready(hit); return; }
    show('<p class="mm-wait"><span class="spin" aria-hidden="true"></span>' + e(M.loading) + '</p>');
    fetchPlayer(id).then(function (p) { if (my !== busy) return; if (typed) ls(PK, String(id)); ready(p); }, function (err) {
      if (my !== busy) return;
      if (err && err.kind === 'notFound') { if (!typed && ls(PK) === String(id)) ls(PK, null); showForm(M.notFound, typed ? String(id) : ''); return; }
      if (hit) { if (typed) ls(PK, String(id)); ready(hit); return; }
      show('<div class="mm-down"><p>' + e(M.down) + '</p><div class="mm-acts">' + btn('mm-retry', M.retry) + btn('mm-change', M.change) + '</div></div>');
      body.querySelector('.mm-retry').addEventListener('click', function () { load(id, typed); });
    });
  }
  body.addEventListener('click', function (ev) {
    if (!ev.target.closest('.mm-change')) return;
    busy++;
    var input = showForm('', '');
    if (input) input.focus();
  });
  function start() {
    var saved = ls(PK);
    if (saved && /^\d+$/.test(saved)) { load(+saved, false); return; }
    var input = showForm('', ''), mine = busy;
    fetch('/api/me', { credentials: 'same-origin' }).then(function (r) {
      return (r.headers.get('content-type') || '').indexOf('application/json') >= 0 ? r.json() : null;
    }).then(function (d) {
      if (d && d.available && d.signedIn && d.accountId && !cur && busy === mine && !body.hidden) load(d.accountId, false);
    }, function () { /* no account */ });
    return input;
  }
  // closed by default; open → the player (or the form), closed → the plain table again, with the rank it had
  var toggle = box.querySelector('.mm-toggle'), rank0 = null;
  function setOpen(on, byHand) {
    box.classList.toggle('closed', !on);
    body.hidden = !on;
    toggle.setAttribute('aria-expanded', String(on));
    toggle.querySelector('span').textContent = on ? M.collapse : M.expand;
    ls(OPEN, on ? '1' : null);
    if (on) {
      rank0 = x.st.rank;
      var input = start();
      if (byHand && input) input.focus();
    } else {
      busy++;
      var had = cur; x.me(null); cur = null;
      body.innerHTML = form; box.classList.remove('has-me');
      if (had) { if (rank0 != null) x.st.rank = rank0; x.draw(); }
    }
  }
  toggle.hidden = false;
  toggle.addEventListener('click', function () { setOpen(body.hidden, true); });
  if (ls(OPEN) === '1') setOpen(true, false);
}

/** An object literal for an inline script: strings as JSON, functions as source. */
const jsObject = (o) => `{${Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}:${typeof v === 'function' ? v.toString() : JSON.stringify(v)}`).join(',')}}`;

function heroCard(model, lang, id, note) {
  const h = model.byId.get(id);
  return `<a class="hcard" href="${pageUrl(heroPath(h), lang)}">${portrait(h, 128)}<span class="nm">${esc(heroName(h, lang))}</span><span class="note">${note}</span></a>`;
}

export function renderHeroesIndex(model, lang) {
  const t = TEXT[lang], c = COPY[lang];
  const patch = model.patch;
  const nMatches = num(lang, model.matches.ALL);
  const rows = model.view('ALL', 'all');
  const labels = rowLabels(lang);
  const heroLite = (h) => ({ id: h.id, n: heroName(h, lang), a: h.search, s: pageUrl(heroPath(h), lang), k: h.key, p: model.mainPositions(h.id) });
  const lite = new Map(model.heroes.map((h) => [h.id, heroLite(h)]));
  // win rates by day: the "30 days" column for every rank, the week's and the patch's lists for all ranks
  const daily = model.raw.daily && model.raw.daily.days?.length >= 14 ? model.raw.daily : null;
  const release = model.raw.meta.matchupWindow?.patch?.releasedUtc;
  const since = release ? Date.parse(release) / 1000 : null;
  const TD = daily ? Object.fromEntries(RANKS.map((r) => [r, dayTrends(daily, r, since)])) : null;
  withDays(rows, TD && TD.ALL);
  const body = rows.map((x, i) => rowHtml(x, i, lite.get(x.id), labels)).join('');
  const days = model.raw.meta.matchupWindow?.effectiveDays ? Math.round(model.raw.meta.matchupWindow.effectiveDays) : 30;

  // the extra lists: all ranks
  const perRole = LANES.map((p) => ({ p, top: model.view('ALL', p).slice(0, 5) }));
  const withTrend = rows.filter((x) => x.trend != null && x.curve.every((v) => v != null));
  const up = withTrend.slice().sort((a, b) => b.trend - a.trend).filter((x) => x.trend >= TREND).slice(0, 6);
  const down = withTrend.slice().sort((a, b) => a.trend - b.trend).filter((x) => x.trend <= -TREND).slice(0, 6);
  const sleepers = rows.filter((x) => x.pick < 4 && x.wr >= 51).slice(0, 6);
  // half a point is well beyond the noise of a hero with 20 000+ matches; rarer heroes stay out of the lists
  const weekly = rows.filter((x) => x.week != null && x.g >= 20000);
  const weekUp = weekly.slice().sort((a, b) => b.week - a.week).filter((x) => x.week >= 0.5).slice(0, 6);
  const weekDown = weekly.slice().sort((a, b) => a.week - b.week).filter((x) => x.week <= -0.5).slice(0, 6);
  const weekNote = (x) => `${signed(lang, x.week)} ${lang === 'ru' ? 'п.п. за неделю' : 'pp this week'}`;
  // the patch's winners and losers: while the patch is young (a month), against the week before it
  const age = patchAge(model);
  const shift = daily && daily.patch && daily.patch.name === patch && age != null && age <= 30 ? patchShift(daily, 'ALL') : null;
  const shifted = shift ? Object.entries(shift).map(([id, v]) => ({ id: Number(id), ...v })).filter((x) => model.byId.has(x.id)) : [];
  const patchUp = shifted.slice().sort((a, b) => b.delta - a.delta).filter((x) => x.delta >= 1).slice(0, 6);
  const patchDown = shifted.slice().sort((a, b) => a.delta - b.delta).filter((x) => x.delta <= -1).slice(0, 6);
  const shiftNote = (x) => `${signed(lang, x.delta)} ${lang === 'ru' ? 'п.п.' : 'pp'}`;
  const pctNote = (x) => `${fmt(lang, x.wr)}%`;
  const trendNote = (x) => `${signed(lang, x.trend)} ${lang === 'ru' ? 'п.п.' : 'pp'}`;

  const filters = `<div class="filters" role="group" aria-label="${esc(t.filters)}">
<div class="seg ranks-seg" data-f="rank">${RANKS.map((r) => rankButton(r, lang)).join('')}</div>
<div class="seg" data-f="pos">${['all', ...LANES].map((p) => `<button type="button" data-v="${p}" aria-pressed="${p === 'all'}">${esc(t.pos[p])}</button>`).join('')}</div>
<label class="search"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg><input type="search" class="q" placeholder="${esc(t.search)}" aria-label="${esc(t.search)}" autocomplete="off" /></label>
<button type="button" class="btn tl-open" title="${esc(TL[lang].open)}" aria-label="${esc(TL[lang].open)}" hidden><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 15V3" /><path d="M7 8l5-5 5 5" /><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></svg><span class="long">${esc(TL[lang].open)}</span><span class="short">${esc(TL[lang].title)}</span></button>
</div>`;
  const th = (k, label, cls = '') => `<th${cls ? ` class="${cls}"` : ''}><button type="button" data-sort="${k}">${esc(label)}</button></th>`;
  const table = `<div class="tablewrap"><table class="meta" id="meta">
<thead><tr><th class="n">#</th>${th('name', t.col.hero, 'hero')}${th('score', t.col.tier).replace('<th>', '<th aria-sort="descending">')}${th('wr', t.col.wr, 'num')}${th('pick', t.col.pick, 'num opt-m')}${th('g', t.col.games, 'num opt')}${th('trend', `${t.col.curve}, ${labels.pp}`, 'curve opt-m')}${daily ? th('week', `${t.col.days}, ${labels.pp}`, 'curve days opt-m') : '<th class="curve days opt-m"></th>'}<th class="opt">${esc(t.col.roles)}</th><th class="exp"><span class="sr">${esc(labels.more)}</span></th></tr></thead>
<tbody>${body}</tbody></table><p class="empty" hidden>${esc(t.none)}</p></div>
<p class="tablenote">${esc(c.tableNote)} <a href="${pageUrl('methodology', lang)}#tiers">${esc(lang === 'ru' ? 'Методология' : 'Methodology')} →</a></p>`;

  const topNames = rows.slice(0, 3).map((x) => heroName(model.byId.get(x.id), lang));
  const perRoleText = perRole.map(({ p, top }) => `${t.pos[p]} — ${heroName(model.byId.get(top[0].id), lang)}`).join('; ');
  const faq = [
    [c.qBest(patch), c.aBest(patch, (lang === 'ru' ? listRu : list)(topNames), perRoleText)],
    ...(down.length ? [[c.qLow, c.aLow((lang === 'ru' ? listRu : list)(down.slice(0, 5).map((x) => heroName(model.byId.get(x.id), lang))))]] : []),
  ];

  const section = (title, lead, cards) => cards.length ? `<section><h2>${esc(title)}</h2><p>${esc(lead)}</p><div class="hgrid">${cards.join('')}</div></section>` : '';
  const my = MY[lang];
  // "The meta for you": the form until the script knows the player (src: the inline script below)
  // closed until asked for: most come for the meta itself (the script opens it, and remembers that)
  const mine = `<section class="mymeta closed" id="mymeta" aria-labelledby="mm-title">
<div class="mm-top"><div class="mm-intro"><h2 id="mm-title">${esc(my.title)}</h2><p class="mm-lead">${esc(my.teaser)}</p></div><button type="button" class="btn ghost mm-toggle" aria-expanded="false" aria-controls="mm-body" hidden><span>${esc(my.expand)}</span><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button></div>
<div class="mm-body" id="mm-body" aria-live="polite" hidden><form class="mm-form"><label class="sr" for="mm-id">${esc(my.label)}</label><input id="mm-id" class="mm-id" name="id" type="text" inputmode="text" autocomplete="off" spellcheck="false" placeholder="${esc(my.placeholder)}" /><button type="submit" class="btn">${esc(my.show)}</button><p class="mm-msg" role="alert" hidden></p><p class="mm-note">${esc(my.privacy)}</p></form></div>
</section>`;
  const html = `<main class="wrap wide">
<div class="hero">
<p class="eyebrow">Dota 2 · ${esc(patch)} · ${esc(t.updated(dateOf(model, lang)))}</p>
<h1>${esc(c.metaH1(patch))}</h1>
<p class="lead">${esc(c.metaLead(patch, nMatches))}</p>
${patchNotice(model, lang)}
</div>
${mine}
${filters}
${table}
<section><h2>${esc(c.best)}</h2><p>${esc(c.bestLead)}</p>
<div class="roles5">${perRole.map(({ p, top }) => `<div class="rolecol"><h3><a href="?pos=${p}" data-pos="${p}">${esc(t.pos[p])}</a></h3>${top.map((x) => heroCard(model, lang, x.id, `${tierBadge(x.tier)} ${pctNote(x)}`)).join('')}</div>`).join('')}</div>
</section>
${patchUp.length || patchDown.length ? `<section class="patchshift"><h2>${esc(c.patchTitle(patch))}</h2><p>${esc(c.patchLead(patch, daily.patch.preDays.length))}</p>${patchUp.length ? `<h3>${esc(c.patchUp)}</h3><div class="hgrid">${patchUp.map((x) => heroCard(model, lang, x.id, shiftNote(x))).join('')}</div>` : ''}${patchDown.length ? `<h3>${esc(c.patchDown)}</h3><div class="hgrid">${patchDown.map((x) => heroCard(model, lang, x.id, shiftNote(x))).join('')}</div>` : ''}</section>` : ''}
${section(c.weekUp, c.weekUpLead, weekUp.map((x) => heroCard(model, lang, x.id, weekNote(x))))}
${section(c.weekDown, c.weekDownLead, weekDown.map((x) => heroCard(model, lang, x.id, weekNote(x))))}
${section(c.skill, c.skillLead, up.map((x) => heroCard(model, lang, x.id, trendNote(x))))}
${section(c.stomp, c.stompLead, down.map((x) => heroCard(model, lang, x.id, trendNote(x))))}
${section(c.sleeper, c.sleeperLead, sleepers.map((x) => heroCard(model, lang, x.id, `${pctNote(x)} · ${lang === 'ru' ? 'пик' : 'pick'} ${fmt(lang, x.pick)}%`)))}
<section><h2>${esc(c.how)}</h2>${c.howText.map((p) => `<p>${esc(p)}</p>`).join('')}<p class="dim">${esc(c.source(nMatches, patch, days))}</p><p class="more"><a href="${pageUrl('methodology', lang)}">${esc(lang === 'ru' ? 'Как мы считаем — методология' : 'How we calculate — methodology')} →</a></p></section>
<section><h2>${esc(c.faq)}</h2><dl class="faq">${faq.map(([q, a]) => `<dt>${esc(q)}</dt><dd>${esc(a)}</dd>`).join('')}</dl></section>
<div class="cta"><p>${esc(c.cta)}</p><a class="btn" href="${esc(appLink('/', lang))}">${esc(c.ctaBtn)}</a></div>
</main>`;

  const data = { stats: model.raw.roles, ids: model.ids, heroes: [...lite.values()], days: TD };
  const script = `<script type="application/json" id="meta-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
<script>
${metaRows.toString()}
${sparkSvg.toString()}
${rowHtml.toString()}
${withDays.toString()}
${daySpark.toString()}
${myMeta.toString()}
${plural.toString()}
(function () {
  var D = JSON.parse(document.getElementById('meta-data').textContent);
  var L = ${JSON.stringify({ ...labels, spark: undefined })};
  L.spark = sparkSvg; L.daySpark = daySpark;
  var TD = D.days;
  var H = {}; D.heroes.forEach(function (h) { H[h.id] = h; });
  var RP = ${JSON.stringify(RANK_PARAM)}; var PR = {}; for (var k in RP) PR[RP[k]] = k;
  var q = new URLSearchParams(location.search);
  var st = { rank: PR[q.get('rank')] || 'ALL', pos: /^[1-5]$/.test(q.get('pos') || '') ? q.get('pos') : 'all', sort: 'score', dir: -1, text: '' };
  var tb = document.querySelector('#meta tbody'), empty = document.querySelector('.empty');
  var ME = null; // the player of "The meta for you": { g: { heroId: { g, w } }, only }
  function norm(s) { return s.toLowerCase().replace(/ё/g, 'е').replace(/['’\\s.-]+/g, ''); }
  function draw() {
    var rows = withDays(metaRows(D.stats, D.ids, st.rank, st.pos), TD && TD[st.rank]);
    var key = st.sort;
    rows.sort(function (a, b) { return key === 'name' ? st.dir * -1 * H[a.id].n.localeCompare(H[b.id].n) : st.dir * ((a[key] == null ? -99 : a[key]) - (b[key] == null ? -99 : b[key])); });
    var t = norm(st.text);
    if (t) {
      // exact slang or initials first ("es" → Earthshaker), then names that start with the text, then the rest in the table's order
      var rank = function (h) { return h.a.some(function (w) { return norm(w) === t; }) ? 0 : norm(h.n).indexOf(t) === 0 || norm(h.a[0]).indexOf(t) === 0 ? 1 : 2; };
      rows = rows.filter(function (x) { var h = H[x.id]; return norm(h.n).indexOf(t) >= 0 || h.a.some(function (w, i) { var k = norm(w).indexOf(t); return i === 0 ? k >= 0 : k === 0; }); });
      rows = rows.map(function (x, i) { return [rank(H[x.id]), i, x]; }).sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }).map(function (y) { return y[2]; });
    }
    if (ME && ME.only) rows = rows.filter(function (x) { return ME.g[x.id]; });
    tb.innerHTML = rows.map(function (x, i) { return rowHtml(x, i, H[x.id], L); }).join('');
    if (ME) markMine(rows);
    empty.hidden = rows.length > 0;
    document.querySelectorAll('.seg button').forEach(function (b) { var f = b.parentNode.getAttribute('data-f'); b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === st[f])); });
    document.querySelectorAll('th button').forEach(function (b) { b.parentNode.setAttribute('aria-sort', b.getAttribute('data-sort') === key ? (st.dir < 0 ? 'descending' : 'ascending') : 'none'); });
  }
  function url() {
    var p = new URLSearchParams(location.search);
    if (st.rank === 'ALL') p.delete('rank'); else p.set('rank', RP[st.rank]);
    if (st.pos === 'all') p.delete('pos'); else p.set('pos', st.pos);
    var s = p.toString(); history.replaceState(null, '', location.pathname + (s ? '?' + s : ''));
  }
  document.querySelectorAll('.seg button').forEach(function (b) {
    b.addEventListener('click', function () { st[b.parentNode.getAttribute('data-f')] = b.getAttribute('data-v'); url(); draw(); });
  });
  document.querySelectorAll('th button').forEach(function (b) {
    b.addEventListener('click', function () { var k = b.getAttribute('data-sort'); st.dir = st.sort === k ? -st.dir : -1; st.sort = k; draw(); });
  });
  document.querySelectorAll('[data-pos]').forEach(function (a) {
    a.addEventListener('click', function (e) { e.preventDefault(); st.pos = a.getAttribute('data-pos'); st.rank = 'ALL'; url(); draw(); document.getElementById('meta').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  });
  // a tap on a row (not on the hero's link) opens its details: on a phone the table keeps Hero, Tier and Win rate
  tb.addEventListener('click', function (ev) {
    if (ev.target.closest('a')) return;
    var tr = ev.target.closest('tr.row'); if (!tr) return;
    var open = tr.classList.toggle('open');
    var b = tr.querySelector('.exp button'); if (b) b.setAttribute('aria-expanded', String(open));
  });
  document.querySelector('.filters .q').addEventListener('input', function (e) { st.text = e.target.value; draw(); });
  if (st.rank !== 'ALL' || st.pos !== 'all') draw();
  // the tier list as a picture, and your own by dragging (public/pages/tierlist.mjs, loaded on the first press)
  var tlBtn = document.querySelector('.tl-open');
  tlBtn.hidden = false;
  // a shared tier list (?tl=…) opens by itself over its rank and role
  var shared = new URLSearchParams(location.search).get('tl');
  function openTL(tl) {
    tlBtn.disabled = true;
    import(${JSON.stringify(TL_HREF)}).then(function (m) {
      var heroes = {}; D.heroes.forEach(function (h) { heroes[h.id] = { n: h.n, k: h.k }; });
      var p = new URLSearchParams();
      if (st.rank !== 'ALL') p.set('rank', RP[st.rank]);
      if (st.pos !== 'all') p.set('pos', st.pos);
      var qs = p.toString();
      m.openTierList({ rows: metaRows(D.stats, D.ids, st.rank, st.pos), all: D.ids, heroes: heroes, view: st.rank + '.' + st.pos, patch: ${JSON.stringify(patch)},
        sub: ${JSON.stringify(t.rank)}[st.rank] + ' · ' + ${JSON.stringify(t.pos)}[st.pos] + ' · ' + ${JSON.stringify(patch)},
        link: location.origin + location.pathname + (qs ? '?' + qs : ''), site: ${JSON.stringify(`lastpick.pro${pageUrl('heroes', lang)}`)}, t: ${JSON.stringify(TL[lang])},
        shared: tl, onClose: tl ? function () { var q = new URLSearchParams(location.search); q.delete('tl'); var s = q.toString(); history.replaceState(null, '', location.pathname + (s ? '?' + s : '')); } : null });
    }).catch(function () { /* offline: the button stays */ }).then(function () { tlBtn.disabled = false; });
  }
  tlBtn.addEventListener('click', function () { openTL(null); });
  if (shared) openTL(shared);
  function markMine(rows) { ME.mark(rows); }
  (${myMetaClient.toString()})({ me: function (v) { ME = v; }, draw: draw, st: st, H: H, D: D, L: L, M: ${jsObject(my)}, rankName: ${JSON.stringify(t.rank)}, posName: ${JSON.stringify(t.pos)}, profileHref: ${JSON.stringify(appLink('/?player=', lang))} });
})();
</script>`;

  const slug = 'heroes';
  const ld = [
    { '@context': 'https://schema.org', '@type': 'WebPage', name: c.metaTitle(patch), description: c.metaDesc(patch, nMatches), url: absUrl(slug, lang), inLanguage: lang, dateModified: model.generatedAt, isPartOf: { '@type': 'WebSite', name: 'LastPick', url: `${SITE}/` } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'LastPick', item: absUrl(null, lang) },
      { '@type': 'ListItem', position: 2, name: t.heroes, item: absUrl(slug, lang) },
    ] },
    { '@context': 'https://schema.org', '@type': 'ItemList', name: c.metaH1(patch), itemListElement: rows.slice(0, 20).map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: model.byId.get(x.id).name, url: absUrl(heroPath(model.byId.get(x.id)), lang) })) },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
  ];
  return frame({ lang, slug, section: 'heroes', title: c.metaTitle(patch), description: c.metaDesc(patch, nMatches), ld, body: html, script });
}

/* ------------------------------------------------------------------ */

const HCOPY = {
  en: {
    title: (n, p) => `${n} Counters, Build & Win Rate (${p}) — LastPick`,
    desc: (n, p, wr, pos, c) => `${n} in Dota 2 ${p}: ${wr}% win rate as ${pos}. Countered by ${c}. Counters by rank, best teammates, lane partners and the usual build — updated daily.`,
    h1: (n) => `${n}: counters, build and win rate`,
    lead: (n, wr, g, pick, tier, pos) => `${n} wins ${wr}% of ${g} recent matches and is picked in ${pick}% of games — ${tier}-tier as ${pos}.`,
    curveUp: (n, d) => `Gets stronger with rank: ${d} pp more wins in Divine–Immortal than in Herald–Guardian.`,
    curveDown: (n, d) => `Strongest in low ranks: ${d} pp fewer wins in Divine–Immortal than in Herald–Guardian.`,
    curveFlat: 'Wins about as often at every rank.',
    counterBtn: (n) => `Counter ${n} in the draft`,
    buildBtn: (n) => `Draft with ${n}`,
    positions: 'Positions',
    posLead: 'Share of the hero\'s games at each position and its win rate there.',
    byRank: 'Win rate by rank',
    byRankLead: 'The same hero in four rank brackets: whether it is stronger in low or high ranks.',
    counters: (n) => `Who counters ${n}`,
    countersLead: (n) => `Heroes that beat ${n} more often than their usual win rates predict. Advantage in percentage points; switch the rank — counters change with it.`,
    victims: (n) => `Whom ${n} counters`,
    victimsLead: (n) => `Heroes ${n} beats more often than expected — good moments to pick it.`,
    allies: 'Best teammates',
    alliesLead: (n) => `Heroes that win together with ${n} more than both usually win.`,
    lanes: 'Lane partners',
    lanesLead: (n, pos, avg) => `With whom ${n} as ${pos} wins the lane most often. Usually it wins ${avg}% of its lanes; the number is how much more with this partner.`,
    build: 'Usual build',
    buildLead: (pos, m) => `As ${pos}, ${m} matches.`,
    start: 'Starting items', boots: 'Boots', core: 'Core items', late: 'Situational', skills: 'Skill order (maxed first)', talents: 'Talents',
    fullBuild: 'Full build for your rank and the enemy draft',
    similar: (pos) => `Other heroes for ${pos}`,
    adv: 'advantage', wr: 'win rate', vs: 'vs', with: 'together', lanesWon: 'lanes won',
    min: (m) => `${m} min`,
    na: 'Too few games at this rank.',
    faq: 'Questions',
    qCounter: (n, p) => `Who counters ${n} in Dota 2 ${p}?`,
    aCounter: (n, l) => `The heroes that do best against ${n} relative to their usual win rate: ${l}.`,
    qGood: (n) => `Who is ${n} good against?`,
    aGood: (n, l) => `${n} beats these heroes more often than expected: ${l}.`,
    qPos: (n) => `What position does ${n} play?`,
    aPos: (n, l) => `${n} is played as ${l}.`,
    qWr: (n, p) => `What is ${n}'s win rate in ${p}?`,
    aWr: (n, wr, g, curve) => `${wr}% over ${g} recent matches of all ranks. ${curve}`,
    back: 'All heroes',
    sections: 'Sections',
    nav: { counters: 'Counters', team: 'Teammates', build: 'Build', positions: 'Roles & ranks' },
  },
  ru: {
    title: (n, p) => `${n}: контрпики, сборка и винрейт (${p}) — LastPick`,
    desc: (n, p, wr, pos, c) => `${n} в Dota 2 ${p}: винрейт ${wr}%, чаще всего ${pos}. Контрят: ${c}. Контрпики по рангам, лучшие союзники, напарники по линии и сборка — каждый день.`,
    h1: (n) => `${n}: контрпики, сборка и винрейт`,
    lead: (n, wr, g, pick, tier, pos) => `${n} выигрывает ${wr}% из ${g} свежих матчей, его берут в ${pick}% игр — ${tier}-тир как ${pos}.`,
    curveUp: (n, d) => `Сильнее с ростом ранга: на Божестве–Титане побеждает на ${d} п.п. чаще, чем на Рекруте–Страже.`,
    curveDown: (n, d) => `Сильнее всего на низких рангах: на Божестве–Титане побеждает на ${d} п.п. реже, чем на Рекруте–Страже.`,
    curveFlat: 'Побеждает примерно одинаково на всех рангах.',
    counterBtn: (n) => `Контрпик к герою ${n}`,
    buildBtn: (n) => `Драфт с героем ${n}`,
    positions: 'Позиции',
    posLead: 'Доля игр героя на каждой позиции и его винрейт там.',
    byRank: 'Винрейт по рангам',
    byRankLead: 'Один и тот же герой на четырёх группах рангов: где он сильнее — внизу или наверху.',
    counters: (n) => `Кто контрит героя ${n}`,
    countersLead: (n) => `Герои, которые обыгрывают героя ${n} чаще, чем предсказывают их обычные винрейты. Преимущество в процентных пунктах; переключи ранг — контрпики меняются вместе с ним.`,
    victims: (n) => `Кого контрит ${n}`,
    victimsLead: (n) => `Герои, которых ${n} обыгрывает чаще ожидаемого — удачный момент его взять.`,
    allies: 'Лучшие союзники',
    alliesLead: (n) => `Герои, с которыми ${n} побеждает чаще, чем оба обычно.`,
    lanes: 'Напарники по линии',
    lanesLead: (n, pos, avg) => `С кем ${n} (${pos}) чаще всего выигрывает линию. Обычно он выигрывает ${avg}% линий; число — на сколько больше с этим напарником.`,
    build: 'Популярная сборка',
    buildLead: (pos, m) => `${pos}, ${m} матчей.`,
    start: 'Стартовые предметы', boots: 'Сапоги', core: 'Основные предметы', late: 'По ситуации', skills: 'Порядок навыков (что качают первым)', talents: 'Таланты',
    fullBuild: 'Полная сборка под твой ранг и вражеский драфт',
    similar: (pos) => `Другие герои: ${pos}`,
    adv: 'преимущество', wr: 'винрейт', vs: 'против', with: 'вместе', lanesWon: 'линий выиграно',
    min: (m) => `${m} мин`,
    na: 'На этом ранге слишком мало игр.',
    faq: 'Вопросы',
    qCounter: (n, p) => `Кто контрит героя ${n} в Dota 2 ${p}?`,
    aCounter: (n, l) => `Лучше всех против героя ${n} с учётом их обычного винрейта играют: ${l}.`,
    qGood: (n) => `Против кого хорош ${n}?`,
    aGood: (n, l) => `${n} обыгрывает этих героев чаще ожидаемого: ${l}.`,
    qPos: (n) => `На какой позиции играет ${n}?`,
    aPos: (n, l) => `Позиции героя ${n}: ${l}.`,
    qWr: (n, p) => `Какой винрейт у героя ${n} в ${p}?`,
    aWr: (n, wr, g, curve) => `${wr}% по ${g} свежим матчам всех рангов. ${curve}`,
    back: 'Все герои',
    sections: 'Разделы',
    nav: { counters: 'Контрпики', team: 'Союзники', build: 'Сборка', positions: 'Роли и ранги' },
  },
};

/** Lists longer than this show the first rows and a "Show more" button. */
const LIST_SHOWN = 5;

function pairList(model, lang, rows, kind, self = null) {
  const c = HCOPY[lang];
  if (!rows.length) return `<p class="dim">${esc(c.na)}</p>`;
  const max = Math.max(...rows.map((x) => x.adv), 1);
  const rest = rows.length - LIST_SHOWN;
  return `<ol class="pairs${rest > 0 ? ' clip' : ''}">${rows.map((x) => {
    const h = model.byId.get(x.id);
    const sub = kind === 'lane' ? `${fmt(lang, x.share)}% ${c.lanesWon} · ${esc(lang === 'ru' ? `${num(lang, x.n)} линий` : `${num(lang, x.n)} lanes`)}${fewMark(lang, x.n)}` : `${fmt(lang, x.wr)}% ${kind === 'ally' ? c.with : c.wr} · ${esc(TEXT[lang].games(num(lang, x.g)))}${fewMark(lang, x.g)}`;
    // a matchup with a page of its own links there ("Pudge vs Sniper"), any other to the hero
    const href = kind === 'vs' && self != null && pairPages(model).has(pairKey(self, x.id)) ? pairPath(model, self, x.id) : heroPath(h);
    return `<li><a href="${pageUrl(href, lang)}">${portrait(h, 56)}<span class="who"><span class="nm">${esc(heroName(h, lang))}</span><span class="sub">${sub}</span></span><span class="adv"><b>${signed(lang, x.adv)}<small> ${lang === 'ru' ? 'п.п.' : 'pp'}</small></b><span class="bar"><i style="width:${Math.round((x.adv / max) * 100)}%"></i></span></span></a></li>`;
  }).join('')}</ol>${rest > 0 ? `<button type="button" class="showmore" aria-expanded="false">${esc(lang === 'ru' ? `Показать ещё ${rest}` : `Show ${rest} more`)}</button>` : ''}`;
}

/** The game's two medals of a bracket (public/ranks, as in the app's rank chip). */
const MEDALS = { HERALD_GUARDIAN: ['herald', 'guardian'], CRUSADER_ARCHON: ['crusader', 'archon'], LEGEND_ANCIENT: ['legend', 'ancient'], DIVINE_IMMORTAL: ['divine', 'immortal'] };

/** A rank switch: "All ranks" in words, a bracket as its medals with the full name in a hover tip (and for screen readers). */
function rankButton(r, lang) {
  const t = TEXT[lang];
  if (r === 'ALL') return `<button type="button" data-v="ALL" aria-pressed="true">${esc(t.rank.ALL)}</button>`;
  return `<button type="button" class="medal" data-v="${r}" aria-pressed="false" aria-label="${esc(t.rank[r])}" data-tip="${esc(t.rank[r])}">${MEDALS[r].map((m) => `<img src="/ranks/${m}.webp" alt="" width="28" height="28" decoding="async" />`).join('')}</button>`;
}

/** Hero, position and matchup pages: "Show more" under long lists; the section menu marks where the reader is. */
const PAGE_JS = `<script>
document.addEventListener('click', function (e) {
  var b = e.target.closest('.showmore'); if (!b) return;
  var list = b.previousElementSibling; var open = list.classList.toggle('clip') === false;
  b.setAttribute('aria-expanded', String(open));
  b.textContent = open ? b.getAttribute('data-less') : b.getAttribute('data-more');
});
document.querySelectorAll('.showmore').forEach(function (b) { b.setAttribute('data-more', b.textContent); b.setAttribute('data-less', document.documentElement.lang === 'ru' ? 'Свернуть' : 'Show less'); });
(function () {
  var links = [].slice.call(document.querySelectorAll('.secnav a')); if (!links.length || !('IntersectionObserver' in window)) return;
  var seen = {};
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (x) { seen[x.target.id] = x.isIntersecting; });
    var cur = null; links.forEach(function (a) { if (!cur && seen[a.getAttribute('href').slice(1)]) cur = a; });
    if (cur) links.forEach(function (a) { if (a === cur) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
  }, { rootMargin: '-120px 0px -55% 0px' });
  links.forEach(function (a) { var el = document.getElementById(a.getAttribute('href').slice(1)); if (el) io.observe(el); });
})();
</script>`;

/** Rank tabs over prerendered lists (each rank's list is in the HTML; the script only shows one). */
function rankTabs(model, lang, id, lists, kind, self = null) {
  const t = TEXT[lang];
  return `<div class="tabs" data-tabs="${id}"><div class="seg ranks-seg">${RANKS.map((r) => rankButton(r, lang)).join('')}</div>
${RANKS.map((r) => `<div data-panel="${r}"${r === 'ALL' ? '' : ' hidden'}>${pairList(model, lang, lists[r], kind, self)}</div>`).join('\n')}</div>`;
}

const itemIcon = (x, note) => `<span class="item"><img src="${CDN}/items/${esc(x.key)}.png" alt="" width="44" height="32" loading="lazy" decoding="async" /><span><span class="nm">${esc(x.name)}${x.q > 1 ? ` ×${x.q}` : ''}</span><span class="sub">${note}</span></span></span>`;

/** The usual build at a position (hero page and position page). */
function buildSection(lang, b, pos, draftHref) {
  const t = TEXT[lang], c = HCOPY[lang];
  return b ? `<section><h2>${esc(c.build)}</h2><p>${esc(c.buildLead(t.pos[pos], num(lang, b.m)))}${b.oldPatch ? ` ${esc(lang === 'ru' ? `Сборка ещё по патчу ${b.oldPatch} — новая появится в ближайшие дни.` : `Still from patch ${b.oldPatch}; the new patch's build comes within days.`)}` : ''}</p>
${b.start.length ? `<h3>${esc(c.start)}</h3><div class="items">${b.start.map((x) => itemIcon(x, `${Math.round(x.pct * 100)}%`)).join('')}</div>` : ''}
${b.boots.length ? `<h3>${esc(c.boots)}</h3><div class="items">${b.boots.map((x) => itemIcon(x, `${c.min(x.min)} · ${Math.round(x.pct * 100)}%`)).join('')}</div>` : ''}
${b.core.length ? `<h3>${esc(c.core)}</h3><div class="items seq">${b.core.map((x) => itemIcon(x, `~${c.min(x.min)} · ${Math.round(x.pct * 100)}%`)).join('')}</div>` : ''}
${b.late.length ? `<h3>${esc(c.late)}</h3><div class="items">${b.late.map((x) => itemIcon(x, `${Math.round(x.pct * 100)}%`)).join('')}</div>` : ''}
${b.skills.length ? `<h3>${esc(c.skills)}</h3><div class="items seq">${b.skills.map((x) => `<span class="item"><img src="${CDN}/abilities/${esc(x.key)}.png" alt="" width="32" height="32" loading="lazy" decoding="async" /><span><span class="nm">${esc(lang === 'ru' && x.ru ? x.ru : x.en)}</span><span class="sub">${lang === 'ru' ? `к ${x.lvl} ур.` : `by level ${x.lvl}`}</span></span></span>`).join('')}</div>` : ''}
${b.talents.length ? `<h3>${esc(c.talents)}</h3><ul class="talents">${b.talents.map((x) => `<li><b>${x.lvl}</b><span>${esc(lang === 'ru' && x.ru ? x.ru : x.en)}</span>${x.pct != null ? `<span class="sub">${Math.round(x.pct * 100)}%</span>` : ''}</li>`).join('')}</ul>` : ''}
<p class="more"><a href="${esc(draftHref)}">${esc(c.fullBuild)} →</a></p>
</section>` : '';
}

export function renderHeroPage(model, id, lang) {
  const m = heroModel(model, id);
  const h = m.hero;
  const t = TEXT[lang], c = HCOPY[lang];
  const n = heroName(h, lang);
  const nFull = h.name;
  // the search snippet keeps the Russian name too: people search for "пудж"
  // Russian searches use the Russian name ("контрпик на Пуджа"): the title and description carry both, the page text stays English
  const nSeo = lang === 'ru' && h.ru !== h.name ? `${h.name} (${h.ru})` : h.name;
  const patch = model.patch;
  const posName = t.posLong[m.pos];
  const curveText = m.trend == null ? c.curveFlat : m.trend >= TREND ? c.curveUp(n, fmt(lang, m.trend)) : m.trend <= -TREND ? c.curveDown(n, fmt(lang, -m.trend)) : c.curveFlat;
  const join = lang === 'ru' ? listRu : list;
  const topCounters = m.counters.ALL.slice(0, 3).map((x) => heroName(model.byId.get(x.id), lang));
  const topVictims = m.victims.ALL.slice(0, 5).map((x) => `${heroName(model.byId.get(x.id), lang)} (${signed(lang, x.adv)})`);
  const slug = heroPath(h);
  // a long pair of names would not fit a search result's title: then the Russian name stays in the description only
  const title = [c.title(nSeo, patch), lang === 'ru' ? `${nSeo}: контрпики и сборка (${patch}) — LastPick` : null, lang === 'ru' ? `${nSeo}: контрпики и сборка (${patch})` : null, c.title(h.name, patch)].find((x) => x && esc(x).length <= 70) ?? c.title(h.name, patch);
  const description = c.desc(nSeo, patch, fmt(lang, m.wr), t.pos[m.pos].toLowerCase(), join(topCounters) || '—');
  const counterHref = appLink(`/?enemy=${h.id}`, lang);
  const draftHref = appLink(`/?hero=${h.id}&pos=${m.pos}`, lang);

  const posRows = m.positions.filter((p) => p.share >= 0.02).sort((a, b) => b.g - a.g);
  const posHtml = `<div class="bars">${posRows.map((p) => `<div class="brow"><span class="lbl">${m.main.includes(p.p) ? `<a href="${pageUrl(posPath(h, p.p), lang)}">${esc(t.pos[p.p])}</a>` : esc(t.pos[p.p])}</span><span class="track"><i style="width:${Math.round(p.share * 100)}%"></i></span><span class="val">${Math.round(p.share * 100)}%</span><span class="val ${p.wr >= 50 ? 'pos' : 'neg'}" title="${esc(t.games(num(lang, p.g)))}">${fmt(lang, p.wr)}%${p.g < FEW_GAMES ? '<sup class="few-dot" aria-hidden="true">*</sup>' : ''}</span></div>`).join('')}</div>${posRows.some((p) => p.g < FEW_GAMES) ? `<p class="dim small">* ${esc(FEW_TEXT[lang].tip)}</p>` : ''}`;
  const wrs = m.brackets.filter((b) => b.wr != null).map((b) => b.wr);
  const lo = Math.min(...wrs, 48) - 1, hi = Math.max(...wrs, 52) + 1;
  const rankHtml = `<div class="ranks">${m.brackets.map((b) => `<div class="rk"><span class="col"><i class="${b.wr >= 50 ? 'pos' : 'neg'}" style="height:${b.wr == null ? 0 : Math.round(((b.wr - lo) / (hi - lo)) * 100)}%"></i></span><b class="${b.wr >= 50 ? 'pos' : 'neg'}">${b.wr == null ? '—' : `${fmt(lang, b.wr)}%`}</b><span class="lbl">${esc(t.rank[b.b])}</span><span class="sub">${esc(t.games(num(lang, b.g)))}</span>${fewMark(lang, b.g)}</div>`).join('')}</div><p class="verdict">${esc(curveText)}</p>`;

  const buildHtml = buildSection(lang, m.build, m.pos, draftHref);
  const how = (anchor) => `<a class="how" href="${pageUrl('methodology', lang)}#${anchor}">${esc(lang === 'ru' ? 'Как считаем' : 'How we count')}</a>`;

  const faq = [
    ...(topCounters.length ? [[c.qCounter(n, patch), c.aCounter(n, join(m.counters.ALL.slice(0, 5).map((x) => `${heroName(model.byId.get(x.id), lang)} (${signed(lang, x.adv)})`)))]] : []),
    ...(topVictims.length ? [[c.qGood(n), c.aGood(n, join(topVictims))]] : []),
    [c.qPos(n), c.aPos(n, join((m.main.length ? m.main : [m.pos]).map((p) => `${t.posLong[p]} — ${Math.round(m.positions[p - 1].share * 100)}%`)))],
    [c.qWr(n, patch), c.aWr(n, fmt(lang, m.wr), num(lang, m.g), curveText)],
  ];

  const body = `<main class="wrap wide">
<nav class="crumbs" aria-label="breadcrumbs"><a href="${pageUrl('heroes', lang)}">← ${esc(c.back)}</a></nav>
<div class="hero herohead">
${portrait(h, 160, true)}
<div>
<p class="eyebrow">Dota 2 · ${esc(patch)} · ${esc(t.attr[h.attr] ?? '')} · ${esc(t.attack[h.attack] ?? '')}</p>
<h1>${esc(c.h1(nFull))}</h1>
<div class="stats">
<span>${tierBadge(m.tier)}<small>${esc(t.pos[m.pos])}</small></span>
<span><b class="${m.wr >= 50 ? 'pos' : 'neg'}">${fmt(lang, m.wr)}%</b><small>${esc(t.col.wr)}</small></span>
<span><b>${fmt(lang, m.pick)}%</b><small>${esc(t.col.pick)}</small></span>
<span><b>${num(lang, m.g)}</b><small>${esc(t.col.games)}</small>${fewMark(lang, m.g)}</span>
</div>
</div>
</div>
<p class="lead">${esc(c.lead(n, fmt(lang, m.wr), num(lang, m.g), fmt(lang, m.pick), m.tier, posName))} ${esc(curveText)}</p>
${patchNotice(model, lang)}
<p class="actions"><a class="btn" href="${esc(counterHref)}">${esc(c.counterBtn(n))}</a> <a class="btn ghost" href="${esc(draftHref)}">${esc(c.buildBtn(n))}</a></p>
<nav class="secnav" aria-label="${esc(c.sections)}">${[
    ['counters', c.nav.counters],
    ...(m.allies.length || m.lanes?.rows.length ? [['team', c.nav.team]] : []),
    ...(buildHtml ? [['build', c.nav.build]] : []),
    ['positions', c.nav.positions],
    ['faq', c.faq],
  ].map(([k, label]) => `<a href="#${k}">${esc(label)}</a>`).join('')}</nav>
<div class="cols" id="counters">
<section><h2>${esc(c.counters(n))}</h2><p>${esc(c.countersLead(n))} ${how('advantage')}</p>${rankTabs(model, lang, 'counters', m.counters, 'vs', h.id)}</section>
<section><h2>${esc(c.victims(n))}</h2><p>${esc(c.victimsLead(n))}</p>${rankTabs(model, lang, 'victims', m.victims, 'vs', h.id)}</section>
</div>
${m.allies.length || m.lanes?.rows.length ? `<div class="cols" id="team">
${m.allies.length ? `<section><h2>${esc(c.allies)}</h2><p>${esc(c.alliesLead(n))} ${how('builds')}</p>${pairList(model, lang, m.allies, 'ally')}</section>` : ''}
${m.lanes?.rows.length ? `<section><h2>${esc(c.lanes)}</h2><p>${esc(c.lanesLead(n, t.pos[m.pos], fmt(lang, m.lanes.avg * 100)))}</p>${pairList(model, lang, m.lanes.rows, 'lane')}</section>` : ''}
</div>` : ''}
${buildHtml.replace('<section>', '<section id="build">')}
<div class="cols" id="positions">
<section><h2>${esc(c.positions)}</h2><p>${esc(c.posLead)}</p>${posHtml}</section>
<section><h2>${esc(c.byRank)}</h2><p>${esc(c.byRankLead)} ${how('tiers')}</p>${rankHtml}</section>
</div>
<section><h2>${esc(c.similar(t.pos[m.pos]))}</h2><div class="hgrid">${m.similar.map((sid) => { const x = model.view('ALL', m.pos).find((y) => y.id === sid); return heroCard(model, lang, sid, `${tierBadge(x.tier)} ${fmt(lang, x.wr)}%`); }).join('')}</div>
<p class="more"><a href="${pageUrl('heroes', lang)}?pos=${m.pos}">${esc(c.back)} →</a></p></section>
<section id="faq"><h2>${esc(c.faq)}</h2><dl class="faq">${faq.map(([q, a]) => `<dt>${esc(q)}</dt><dd>${esc(a)}</dd>`).join('')}</dl><p class="more"><a href="${pageUrl('methodology', lang)}#advantage">${esc(lang === 'ru' ? 'Как считается преимущество' : 'How the advantage is calculated')} →</a></p></section>
<div class="cta"><p>${esc(c.counterBtn(n))}</p><a class="btn" href="${esc(counterHref)}">${esc(COPY[lang].ctaBtn)}</a></div>
</main>`;

  const script = `<script>
document.querySelectorAll('[data-tabs]').forEach(function (box) {
  box.querySelectorAll('.seg button').forEach(function (b) {
    b.addEventListener('click', function () {
      var v = b.getAttribute('data-v');
      box.querySelectorAll('.seg button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      box.querySelectorAll('[data-panel]').forEach(function (p) { p.hidden = p.getAttribute('data-panel') !== v; });
    });
  });
});
</script>${PAGE_JS}`;

  const url = absUrl(slug, lang);
  const ld = [
    { '@context': 'https://schema.org', '@type': 'WebPage', name: title, description, url, inLanguage: lang, dateModified: model.generatedAt, isPartOf: { '@type': 'WebSite', name: 'LastPick', url: `${SITE}/` } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'LastPick', item: absUrl(null, lang) },
      { '@type': 'ListItem', position: 2, name: t.heroes, item: absUrl('heroes', lang) },
      { '@type': 'ListItem', position: 3, name: n, item: url },
    ] },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
  ];
  return frame({
    lang, slug, section: 'heroes', title, description, ld, body, script,
    image: `${CDN}/heroes/${h.key}.png`, imageAlt: n,
    extraHead: `<link rel="preload" as="image" href="/heroes/${esc(h.key)}.webp" />`,
  });
}

/** Every hero page's slug (for the sitemap and vercel.json's rewrite). */
export const heroSlugs = (model) => model.heroes.map(heroPath);
/** Every matchup page's path (heroes/<a>-vs-<b>). */
export const pairSlugs = (model) => [...pairPages(model)].map((k) => { const [a, b] = k.split('-').map(Number); return pairPath(model, a, b); });

/* ------------------------------------------------------------------ */
/* Matchup pages: /heroes/<a>-vs-<b>                                   */
/* ------------------------------------------------------------------ */

/** Pairs worth a page: each hero's top 8 counters and top 8 victims at all ranks (~1 400 pairs). */
const PAIR_TOP = 8;
const pairKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);

/** The pairs that ever had a page (scripts/seo/pairs-seen.json, kept by
 *  scripts/seo/remember-pairs.mjs in the daily data refresh). */
export const PAIRS_SEEN_FILE = 'scripts/seo/pairs-seen.json';
export function loadSeenPairs(root) {
  try { return JSON.parse(readFileSync(path.join(root, PAIRS_SEEN_FILE), 'utf8')).pairs ?? []; } catch { return []; }
}

/** Today's pairs: each hero's strongest counters both ways (they move from day to day). */
export function currentPairs(model) {
  const set = new Set();
  for (const h of model.heroes) {
    const p = pairs(model, h.id, 'ALL');
    const top = (sign) => p.filter((x) => sign * x.adv > 0).sort((a, b) => sign * (b.adv - a.adv)).slice(0, PAIR_TOP);
    for (const x of [...top(1), ...top(-1)]) set.add(pairKey(h.id, x.id));
  }
  return set;
}

/**
 * The set of pair keys ("12-34", smaller id first), computed once per model:
 * today's pairs plus every pair that had a page before (model.seenPairs) — a
 * page search engines already show never turns into a 404 because the pair
 * left today's top 8.
 */
export function pairPages(model) {
  if (model.pairSet) return model.pairSet;
  const set = currentPairs(model);
  for (const k of model.seenPairs ?? []) {
    const [a, b] = String(k).split('-').map(Number);
    if (a !== b && model.byId.has(a) && model.byId.has(b)) set.add(pairKey(a, b));
  }
  model.pairSet = set;
  return set;
}

/** One address per pair, whichever side it is opened from: the slugs in alphabetical order. */
export function pairPath(model, a, b) {
  const [x, y] = [model.byId.get(a), model.byId.get(b)].sort((u, v) => u.slug.localeCompare(v.slug));
  return `heroes/${x.slug}-vs-${y.slug}`;
}

/** A's results against B at a rank: A's win rate, A's advantage (shrunk), games; null if too few games. */
function duel(model, a, b, rank) {
  const r = (model.raw.matchups[rank]?.[b] ?? []).find((x) => x.hero_id === a);
  if (!r || r.games_played < (rank === 'ALL' ? 100 : 40)) return null;
  const base = model.base[rank];
  const g = r.games_played;
  const wr = (100 * (g - r.wins)) / g;
  const adv = wr - ((base.get(a) ?? 50) - ((base.get(b) ?? 50) - 50));
  return { g, wr, adv: (adv * g) / (g + SHRINK_K) };
}

const PCOPY = {
  en: {
    titles: (a, b, p) => [`${a} vs ${b} — Dota 2 Matchup & Win Rate (${p}) | LastPick`, `${a} vs ${b} — Dota 2 Matchup (${p}) | LastPick`, `${a} vs ${b} — Dota 2 ${p}`],
    desc: (a, b, v, p) => `${a} vs ${b} in Dota 2 ${p}: ${v} Win rate and advantage by rank, from recent public matches, updated daily.`,
    h1: (a, b) => `${a} vs ${b}: who wins the matchup`,
    beats: (w, l, wr, g, adv) => `${w} beats ${l}: ${wr}% of ${g} matches, ${adv} points more than both heroes' usual win rates predict.`,
    even: (a, b, wr, g) => `An even matchup: ${a} wins ${wr}% of ${g} matches against ${b}, about what both heroes' usual win rates predict.`,
    usual: (a, wa, b, wb) => `Usual win rates: ${a} ${wa}%, ${b} ${wb}%.`,
    byRank: 'By rank',
    byRankLead: (a, b) => `${a}'s win rate against ${b} and the advantage in each rank bracket.`,
    col: { rank: 'Rank', wr: (a) => `${a} win rate`, adv: (a) => `${a} advantage`, games: 'Matches' },
    counter: (n) => `Counter ${n} in the draft`,
    others: (n) => `Other counters to ${n}`,
    hero: (n) => `${n}: counters, build and win rate`,
    qWho: (a, b) => `Who wins, ${a} or ${b}?`,
    qCounter: (w, l) => `Does ${w} counter ${l}?`,
    aYes: (w, l, adv) => `Yes, slightly or clearly depending on rank: across all ranks ${w} wins ${adv} points more against ${l} than expected.`,
    method: 'How the advantage is calculated',
    na: 'Too few games',
    faq: 'Questions',
  },
  ru: {
    titles: (a, b, p) => [`${a} против ${b} — кто кого контрит в Dota 2 (${p}) | LastPick`, `${a} против ${b} — матчап Dota 2 (${p}) | LastPick`, `${a} против ${b} — Dota 2 ${p}`],
    desc: (a, b, v, p) => `${a} против ${b} в Dota 2 ${p}: ${v} Винрейт и преимущество по рангам по свежим публичным матчам, обновляется каждый день.`,
    h1: (a, b) => `${a} против ${b}: кто кого контрит`,
    beats: (w, l, wr, g, adv) => `${w} сильнее, чем ${l}: побеждает в ${wr}% из ${g} матчей — на ${adv} п.п. чаще, чем предсказывают обычные винрейты обоих героев.`,
    even: (a, b, wr, g) => `Равное противостояние: ${a} побеждает ${b} в ${wr}% из ${g} матчей — примерно столько, сколько предсказывают их обычные винрейты.`,
    usual: (a, wa, b, wb) => `Обычные винрейты: ${a} — ${wa}%, ${b} — ${wb}%.`,
    byRank: 'По рангам',
    byRankLead: (a, b) => `Винрейт ${a} против ${b} и преимущество на каждой группе рангов.`,
    col: { rank: 'Ранг', wr: (a) => `Винрейт ${a}`, adv: (a) => `Преимущество ${a}`, games: 'Матчи' },
    counter: (n) => `Контрпик к герою ${n}`,
    others: (n) => `Кто ещё контрит героя ${n}`,
    hero: (n) => `${n}: контрпики, сборка и винрейт`,
    qWho: (a, b) => `Кто сильнее: ${a} или ${b}?`,
    qCounter: (w, l) => `${w} контрит героя ${l}?`,
    aYes: (w, l, adv) => `Да: на всех рангах вместе ${w} побеждает героя ${l} на ${adv} п.п. чаще ожидаемого; на отдельных рангах перевес разный — смотри таблицу.`,
    method: 'Как считается преимущество',
    na: 'Мало игр',
    faq: 'Вопросы',
  },
};

export function renderPairPage(model, key, lang) {
  const [ia, ib] = key.split('-').map(Number);
  const [A, B] = [model.byId.get(ia), model.byId.get(ib)].sort((u, v) => u.slug.localeCompare(v.slug));
  const c = PCOPY[lang], t = TEXT[lang];
  const patch = model.patch;
  const slug = pairPath(model, A.id, B.id);
  const d = duel(model, A.id, B.id, 'ALL');
  const even = !d || Math.abs(d.adv) < 0.5;
  const [W, L] = !d || d.adv >= 0 ? [A, B] : [B, A];
  const dw = d && (W === A ? d : { ...d, wr: 100 - d.wr, adv: -d.adv });
  const verdict = !d ? '' : even ? c.even(A.name, B.name, fmt(lang, d.wr), num(lang, d.g)) : c.beats(W.name, L.name, fmt(lang, dw.wr), num(lang, d.g), fmt(lang, dw.adv));
  const baseA = model.base.ALL.get(A.id) ?? 50, baseB = model.base.ALL.get(B.id) ?? 50;
  const seo = (h) => (lang === 'ru' && h.ru !== h.name ? `${h.name} (${h.ru})` : h.name);
  // measured as written in the HTML: a name with "&" (Bex & Bogg) is longer there
  const title = [...c.titles(seo(A), seo(B), patch), ...c.titles(A.name, B.name, patch)].find((x) => esc(x).length <= 70) ?? c.titles(A.name, B.name, patch)[2];
  const description = c.desc(seo(A), seo(B), verdict, patch);

  const side = (h, wr, adv) => `<a class="duel-side" href="${pageUrl(heroPath(h), lang)}">${portrait(h, 160, true)}<span class="nm">${esc(h.name)}</span><b class="${wr >= 50 ? 'pos' : 'neg'}">${wr == null ? '—' : `${fmt(lang, wr)}%`}</b><small>${adv == null ? '' : `${signed(lang, adv)} ${lang === 'ru' ? 'п.п.' : 'pp'}`}</small></a>`;
  const rows = RANKS.map((r) => ({ r, x: duel(model, A.id, B.id, r) }));
  const table = `<div class="tablewrap"><table class="meta duel">
<thead><tr><th>${esc(c.col.rank)}</th><th class="num">${esc(c.col.wr(A.name))}</th><th class="num">${esc(c.col.adv(A.name))}</th><th class="num opt">${esc(c.col.games)}</th></tr></thead>
<tbody>${rows.map(({ r, x }) => `<tr><td>${r === 'ALL' ? esc(t.rank.ALL) : `<span class="rk-cell">${MEDALS[r].map((m) => `<img src="/ranks/${m}.webp" alt="" width="24" height="24" />`).join('')}${esc(t.rank[r])}</span>`}</td>${x ? `<td class="num"><span class="wr ${x.wr >= 50 ? 'pos' : 'neg'}">${fmt(lang, x.wr)}%</span>${fewMark(lang, x.g)}</td><td class="num"><b class="${x.adv >= 0 ? 'pos' : 'neg'}">${signed(lang, x.adv)}</b></td><td class="num opt">${num(lang, x.g)}</td>` : `<td class="num dim" colspan="3">${esc(c.na)}</td>`}</tr>`).join('')}</tbody></table></div>`;

  const others = (h, not) => pairs(model, h.id, 'ALL').filter((x) => x.adv > 0 && x.id !== not).sort((a, b) => b.adv - a.adv).slice(0, 5);
  const faq = d ? [
    [c.qWho(A.name, B.name), `${verdict} ${c.usual(A.name, fmt(lang, baseA), B.name, fmt(lang, baseB))}`],
    ...(!even ? [[c.qCounter(W.name, L.name), c.aYes(W.name, L.name, fmt(lang, dw.adv))]] : []),
  ] : [];

  const body = `<main class="wrap wide">
<nav class="crumbs" aria-label="breadcrumbs"><a href="${pageUrl('heroes', lang)}">← ${esc(HCOPY[lang].back)}</a></nav>
<div class="hero">
<p class="eyebrow">Dota 2 · ${esc(patch)} · ${esc(t.updated(dateOf(model, lang)))}</p>
<h1>${esc(c.h1(A.name, B.name))}</h1>
</div>
<div class="duelbox">${side(A, d?.wr, d?.adv)}<span class="vs">VS</span>${side(B, d ? 100 - d.wr : null, d ? -d.adv : null)}</div>
<p class="lead">${esc(verdict)} ${esc(c.usual(A.name, fmt(lang, baseA), B.name, fmt(lang, baseB)))}</p>
${patchNotice(model, lang)}
<p class="actions"><a class="btn" href="${esc(appLink(`/?enemy=${L.id}`, lang))}">${esc(c.counter(L.name))}</a> <a class="btn ghost" href="${esc(appLink(`/?enemy=${W.id}`, lang))}">${esc(c.counter(W.name))}</a></p>
<section><h2>${esc(c.byRank)}</h2><p>${esc(c.byRankLead(A.name, B.name))}</p>${table}</section>
<div class="cols">
<section><h2>${esc(c.others(A.name))}</h2>${pairList(model, lang, others(A, B.id), 'vs', A.id)}<p class="more"><a href="${pageUrl(heroPath(A), lang)}">${esc(c.hero(A.name))} →</a></p></section>
<section><h2>${esc(c.others(B.name))}</h2>${pairList(model, lang, others(B, A.id), 'vs', B.id)}<p class="more"><a href="${pageUrl(heroPath(B), lang)}">${esc(c.hero(B.name))} →</a></p></section>
</div>
${faq.length ? `<section><h2>${esc(c.faq)}</h2><dl class="faq">${faq.map(([q, a]) => `<dt>${esc(q)}</dt><dd>${esc(a)}</dd>`).join('')}</dl></section>` : ''}
<p class="more"><a href="${pageUrl('methodology', lang)}#advantage">${esc(c.method)} →</a></p>
</main>`;

  const url = absUrl(slug, lang);
  const ld = [
    { '@context': 'https://schema.org', '@type': 'WebPage', name: title, description, url, inLanguage: lang, dateModified: model.generatedAt, isPartOf: { '@type': 'WebSite', name: 'LastPick', url: `${SITE}/` } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'LastPick', item: absUrl(null, lang) },
      { '@type': 'ListItem', position: 2, name: t.heroes, item: absUrl('heroes', lang) },
      { '@type': 'ListItem', position: 3, name: `${A.name} vs ${B.name}`, item: url },
    ] },
    ...(faq.length ? [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }] : []),
  ];
  return frame({ lang, slug, section: 'heroes', title, description, ld, body, script: PAGE_JS, image: `${CDN}/heroes/${W.key}.png`, imageAlt: `${A.name} vs ${B.name}` });
}

/* ------------------------------------------------------------------ */
/* Position pages: /heroes/<slug>-pos-<n>                              */
/* ------------------------------------------------------------------ */

/** A hero at one of its own positions (8% of its games, 500+): "Pudge pos 4". */
const posPath = (h, p) => `heroes/${h.slug}-pos-${p}`;

/** Every position page: [heroId, position]. */
export const positionPages = (model) => model.heroes.flatMap((h) => model.mainPositions(h.id).map((p) => [h.id, p]));
export const positionSlugs = (model) => positionPages(model).map(([id, p]) => posPath(model.byId.get(id), p));

const QCOPY = {
  en: {
    desc: (n, p, pn, wr, share, tier) => `${n} as position ${p} (${pn}) in Dota 2 %PATCH%: ${wr}% win rate, ${share}% of its games, ${tier}-tier in the role. Build, skills, talents, lane partners and win rate by rank.`,
    h1: (n, p, pn) => `${n} position ${p}: ${pn.toLowerCase()} build and win rate`,
    lead: (n, p, wr, g, share, tier, place, of) => `${n} plays position ${p} in ${share}% of its games and wins ${wr}% of ${g} matches there — ${tier}-tier, #${place} of ${of} heroes in the role.`,
    byRank: (p) => `Win rate at position ${p} by rank`,
    others: (pn) => `Other heroes for ${pn.toLowerCase()}`,
    otherPos: (n) => `${n} at other positions`,
    hero: (n) => `${n}: counters, build and win rate`,
    draft: (n, p) => `Draft ${n} at position ${p}`,
  },
  ru: {
    titles: () => [`%N% на %P% позиции: сборка и винрейт (%PATCH%) | LastPick`, `%N% на %P% позиции — сборка (%PATCH%) | LastPick`, `%N% поз. %P% — Dota 2 %PATCH%`],
    desc: (n, p, pn, wr, share, tier) => `${n} на ${p} позиции (${pn.toLowerCase()}) в Dota 2 %PATCH%: винрейт ${wr}%, ${share}% его игр, ${tier}-тир в роли. Сборка, навыки, таланты, напарники по линии и винрейт по рангам.`,
    h1: (n, p) => `${n} на ${p} позиции: сборка и винрейт`,
    lead: (n, p, wr, g, share, tier, place, of) => `${n} играет на ${p} позиции в ${share}% своих игр и побеждает там в ${wr}% из ${g} матчей — ${tier}-тир, ${place}-е место из ${of} героев роли.`,
    byRank: (p) => `Винрейт на ${p} позиции по рангам`,
    others: (pn) => `Другие герои: ${pn}`,
    otherPos: (n) => `${n} на других позициях`,
    hero: (n) => `${n}: контрпики, сборка и винрейт`,
    draft: (n, p) => `Драфт с героем ${n} на ${p} позиции`,
  },
};

export function renderPositionPage(model, id, pos, lang) {
  const h = model.byId.get(id);
  const t = TEXT[lang], c = HCOPY[lang], q = QCOPY[lang];
  const patch = model.patch;
  const s = model.raw.roles.ALL[id];
  const tot = s.reduce((a, x) => a + x[0], 0);
  const [g, w] = s[pos - 1];
  const wr = (100 * w) / g;
  const share = Math.round((100 * g) / tot);
  const view = model.view('ALL', pos);
  const place = view.findIndex((x) => x.id === id);
  const row = view[place];
  const pn = t.pos[pos];
  // Russian searches use the Russian name ("контрпик на Пуджа"): the title and description carry both, the page text stays English
  const nSeo = lang === 'ru' && h.ru !== h.name ? `${h.name} (${h.ru})` : h.name;
  const fill = (x, n) => x.replace(/%N%/g, n).replace(/%P%/g, pos).replace(/%PATCH%/g, patch);
  const titles = lang === 'ru' ? q.titles() : [`${h.name} Position ${pos} (${pn}): Build & Win Rate (%PATCH%) | LastPick`, `${h.name} Pos ${pos}: Build & Win Rate (%PATCH%) | LastPick`, `${h.name} Pos ${pos} — Dota 2 %PATCH%`];
  const title = titles.map((x) => fill(x, nSeo)).find((x) => esc(x).length <= 70) ?? titles.map((x) => fill(x, h.name)).find((x) => esc(x).length <= 70) ?? fill(titles[2], h.name);
  const description = fill(q.desc(nSeo, pos, pn, fmt(lang, wr), share, row?.tier ?? 'D'), nSeo);
  const slug = posPath(h, pos);
  const draftHref = appLink(`/?hero=${h.id}&pos=${pos}`, lang);

  const brackets = BRACKETS.map((b) => { const x = model.raw.roles[b][id]?.[pos - 1] ?? [0, 0]; return { b, g: x[0], wr: x[0] >= 100 ? (100 * x[1]) / x[0] : null }; });
  const wrs = brackets.filter((b) => b.wr != null).map((b) => b.wr);
  const lo = Math.min(...wrs, 48) - 1, hi = Math.max(...wrs, 52) + 1;
  const rankHtml = `<div class="ranks">${brackets.map((b) => `<div class="rk"><span class="col"><i class="${b.wr >= 50 ? 'pos' : 'neg'}" style="height:${b.wr == null ? 0 : Math.round(((b.wr - lo) / (hi - lo)) * 100)}%"></i></span><b class="${b.wr >= 50 ? 'pos' : 'neg'}">${b.wr == null ? '—' : `${fmt(lang, b.wr)}%`}</b><span class="lbl">${esc(t.rank[b.b])}</span><span class="sub">${esc(t.games(num(lang, b.g)))}</span>${fewMark(lang, b.g)}</div>`).join('')}</div>`;
  const lanes = laneModel(model, id, pos);
  const otherPos = model.mainPositions(id).filter((p) => p !== pos);
  const others = view.filter((x) => x.id !== id).slice(0, 8);

  const body = `<main class="wrap wide">
<nav class="crumbs" aria-label="breadcrumbs"><a href="${pageUrl(heroPath(h), lang)}">← ${esc(h.name)}</a></nav>
<div class="hero herohead">
${portrait(h, 160, true)}
<div>
<p class="eyebrow">Dota 2 · ${esc(patch)} · ${esc(t.posLong[pos])}</p>
<h1>${esc(q.h1(h.name, pos, pn))}</h1>
<div class="stats">
<span>${tierBadge(row?.tier ?? 'D')}<small>${esc(pn)}</small></span>
<span><b class="${wr >= 50 ? 'pos' : 'neg'}">${fmt(lang, wr)}%</b><small>${esc(t.col.wr)}</small></span>
<span><b>${share}%</b><small>${esc(lang === 'ru' ? 'Доля его игр' : 'Of its games')}</small></span>
<span><b>${num(lang, g)}</b><small>${esc(t.col.games)}</small></span>
</div>
</div>
</div>
<p class="lead">${esc(q.lead(h.name, pos, fmt(lang, wr), num(lang, g), share, row?.tier ?? 'D', place + 1, view.length))}</p>
${patchNotice(model, lang)}
<p class="actions"><a class="btn" href="${esc(draftHref)}">${esc(q.draft(h.name, pos))}</a> <a class="btn ghost" href="${pageUrl(heroPath(h), lang)}">${esc(q.hero(h.name))}</a></p>
${buildSection(lang, buildModel(model, id, pos), pos, draftHref)}
<div class="cols">
<section><h2>${esc(q.byRank(pos))}</h2>${rankHtml}</section>
${lanes?.rows.length ? `<section><h2>${esc(c.lanes)}</h2><p>${esc(c.lanesLead(h.name, pn, fmt(lang, lanes.avg * 100)))}</p>${pairList(model, lang, lanes.rows, 'lane')}</section>` : ''}
</div>
${otherPos.length ? `<section><h2>${esc(q.otherPos(h.name))}</h2><div class="cards">${otherPos.map((p) => `<a href="${pageUrl(posPath(h, p), lang)}">${esc(lang === 'ru' ? `${h.name} на ${p} позиции` : `${h.name} position ${p}`)}<span>${esc(t.posLong[p])} · ${Math.round((100 * s[p - 1][0]) / tot)}%</span></a>`).join('')}</div></section>` : ''}
<section><h2>${esc(q.others(pn))}</h2><div class="hgrid">${others.map((x) => { const o = model.byId.get(x.id); return `<a class="hcard" href="${pageUrl(model.mainPositions(o.id).includes(pos) ? posPath(o, pos) : heroPath(o), lang)}">${portrait(o, 128)}<span class="nm">${esc(o.name)}</span><span class="note">${tierBadge(x.tier)} ${fmt(lang, x.wr)}%</span></a>`; }).join('')}</div>
<p class="more"><a href="${pageUrl('heroes', lang)}?pos=${pos}">${esc(c.back)} →</a></p></section>
</main>`;

  const url = absUrl(slug, lang);
  const ld = [
    { '@context': 'https://schema.org', '@type': 'WebPage', name: title, description, url, inLanguage: lang, dateModified: model.generatedAt, isPartOf: { '@type': 'WebSite', name: 'LastPick', url: `${SITE}/` } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'LastPick', item: absUrl(null, lang) },
      { '@type': 'ListItem', position: 2, name: t.heroes, item: absUrl('heroes', lang) },
      { '@type': 'ListItem', position: 3, name: h.name, item: absUrl(heroPath(h), lang) },
      { '@type': 'ListItem', position: 4, name: `${h.name} · ${pn}`, item: url },
    ] },
  ];
  return frame({ lang, slug, section: 'heroes', title, description, ld, body, script: PAGE_JS, image: `${CDN}/heroes/${h.key}.png`, imageAlt: h.name, extraHead: `<link rel="preload" as="image" href="/heroes/${esc(h.key)}.webp" />` });
}
