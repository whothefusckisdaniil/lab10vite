/**
 * The Midway of Madness guide («Балаган безумия», Dota 2's Dark Carnival
 * co-op mode): static pages from scripts/balagan/data.json (the game's own
 * files, see scripts/balagan/import.mjs) and scripts/balagan/ru.json (our
 * Russian text of souvenirs and relics; the game's English when a text has
 * changed since it was translated).
 *
 *   /balagan               the heroes, what the mode is, where to start
 *   /balagan/<hero>        a souvenir per build (TOP: the best win rate),
 *                          the build's items, souvenirs and leveling,
 *                          augments, relics with recipes; a mini planner
 *   /balagan/upgrades      the «Странный обмен» tree, planned by tapping
 *   /balagan/souvenirs     every souvenir, searchable, by hero
 *   /balagan/relics        every hero relic (antique) and its recipes
 *   /balagan/guide         the run, difficulties, terms
 *
 * Names, numbers and recipes are the game's; win rates, items and leveling
 * come from sampled runs (scripts/balagan/stats.json, see stats.mjs).
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { absUrl, appLink, esc, frame, pageUrl, SITE } from './render.mjs';
import { heroSlug, parseEnAliases, parseRuNames } from './heroes.mjs';
import { keepSouvenirs, sumDays, sumSouvenirs, sumTotals, BUILD_RULE } from '../balagan/stats.mjs';

const CDN = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react';
const CSS_HREF = (() => { try { return `/pages/balagan.css?v=${createHash('sha256').update(readFileSync(new URL('../../public/pages/balagan.css', import.meta.url))).digest('hex').slice(0, 10)}`; } catch { return '/pages/balagan.css'; } })();
const HEAD = `<link rel="stylesheet" href="${CSS_HREF}" />`;
export const BALAGAN = 'balagan';
const SUBS = ['upgrades', 'souvenirs', 'relics', 'guide'];

const T = {
  ru: {
    mode: 'Балаган безумия', event: 'Тёмный карнавал', act: 'Тёмный карнавал · Акт II «Вселенский хаос»',
    tabs: { [BALAGAN]: 'Герои', upgrades: 'Прокачка', souvenirs: 'Сувениры', relics: 'Реликвии', guide: 'Как играть' },
    free: 'Бесплатно', cogs: (n) => `${n} шестерёнок`, ch2: 'с главы 2',
    melee: 'Ближний бой', ranged: 'Дальний бой', gold: 'золота',
    rarity: ['Обычная', 'Необычная', 'Редкая', 'Легендарная'],
    src: (b) => `Все названия, числа и рецепты — из файлов игры (версия клиента ${b}). Названия предметов и способностей — как в русском клиенте Dota 2, по-английски.`,
    srcShort: (b) => `По файлам игры, версия клиента ${b}`,
    untranslated: 'Текст игры (перевод обновляется)',
    crumbs: 'LastPick',
  },
  en: {
    mode: 'Midway of Madness', event: 'The Dark Carnival', act: 'The Dark Carnival · Act II “Cosmic Chaos”',
    tabs: { [BALAGAN]: 'Heroes', upgrades: 'Upgrades', souvenirs: 'Souvenirs', relics: 'Antiques', guide: 'How to play' },
    free: 'Free', cogs: (n) => `${n} Cogs`, ch2: 'from chapter 2',
    melee: 'Melee', ranged: 'Ranged', gold: 'gold',
    rarity: ['Common', 'Uncommon', 'Rare', 'Legendary'],
    src: (b) => `Every name, number and recipe comes from the game files (client version ${b}).`,
    srcShort: (b) => `From the game files, client version ${b}`,
    untranslated: '',
    crumbs: 'LastPick',
  },
};

/* ------------------------------------------------------------------ */
/* the model                                                          */
/* ------------------------------------------------------------------ */

export function loadBalagan(root) {
  const read = (p) => readFileSync(path.join(root, p), 'utf8');
  let stats = null;
  try { stats = JSON.parse(read('scripts/balagan/stats.json')); } catch { /* no statistics yet: the pages go by the game files */ }
  return makeBalagan({
    stats,
    data: JSON.parse(read('scripts/balagan/data.json')),
    ru: JSON.parse(read('scripts/balagan/ru.json')),
    heroes: JSON.parse(read('public/data/heroes.json')),
    ruNames: parseRuNames(read('src/i18n/heroNamesRu.ts')),
    enAliases: parseEnAliases(read('src/i18n/heroAliasesEn.ts')),
    icons: localIcons(path.join(root, 'public', ICONS_DIR)),
  });
}

/** The mode's own pictures we host (public/balagan/icons/<souvenirs|items|abilities>/<key>.png): the game's CDN does not have them. */
const ICONS_DIR = 'balagan/icons';
function localIcons(dir) {
  const out = new Set();
  for (const sub of ['souvenirs', 'items', 'abilities']) {
    try { for (const f of readdirSync(path.join(dir, sub))) if (f.endsWith('.png')) out.add(`${sub}/${f}`); } catch { /* none of this kind */ }
  }
  return out;
}

/**
 * Our own pictures over the CDN stand-ins (scripts/balagan/import.mjs picks the closest regular
 * ability or item where the game's CDN has nothing): souvenirs by their key without the
 * prefix, relics and items by the key without "item_", abilities by their key. A recipe with
 * no picture gets the game's recipe scroll.
 */
export function withLocalIcons(data, icons) {
  const at = (f) => (icons.has(f) ? `/${ICONS_DIR}/${f}` : null);
  const souvenirs = Object.fromEntries(Object.entries(data.souvenirs).map(([k, v]) => { const own = at(`souvenirs/${k.replace(/^item_dark_carnival_relic_/, '')}.png`); return [k, own ? { ...v, icon: own, own: true } : v]; }));
  const thing = (k, v) => { const own = at(`items/${k.replace(/^item_/, '')}.png`); return own ? { ...v, icon: own } : !v.icon && k.startsWith('item_recipe_') ? { ...v, icon: 'items/recipe.png' } : v; };
  const items = Object.fromEntries(Object.entries(data.items).map(([k, v]) => [k, thing(k, v)]));
  const antiques = Object.fromEntries(Object.entries(data.antiques).map(([k, v]) => [k, thing(k, v)]));
  const abilities = Object.fromEntries(Object.entries(data.abilities).map(([k, v]) => { const own = at(`abilities/${k}.png`); return [k, own ? { ...v, icon: own } : v]; }));
  return { ...data, souvenirs, items, antiques, abilities };
}

/** Fewer runs than this and a build's win rate is not shown as a rate. */
export const MIN_RUNS = 30;
/** Under this many runs a build's items are a player's or two: the hero's are shown. */
export const ITEM_RUNS = 10;
/** Under this many runs a build shows no numbers. */
export const FEW_RUNS = 10;

/** Initials of a multi-word name, the pair's "&" / "и" left out (as src/data/heroes.ts initialsOf): "Bex & Bogg" → "bb". */
const findInitials = (name) => {
  const w = name.toLowerCase().replace(/ё/g, 'е').replace(/['’`]/g, '').split(/[\s.-]+/).filter((x) => x && x !== '&' && !(x === 'и' && name.includes(' и ')));
  return w.length > 1 ? w.map((x) => x[0]).join('') : '';
};

export function makeBalagan({ data: raw, ru, heroes, ruNames, enAliases = {}, stats = null, icons = new Set() }) {
  const data = withLocalIcons(raw, icons);
  const byKey = new Map(heroes.map((h) => [h.key.replace(/^npc_dota_hero_/, ''), h]));
  const list = data.heroes.map((h) => {
    const base = byKey.get(h.key);
    const name = base?.name ?? h.key;
    const ruName = ruNames[h.key]?.ru ?? name;
    // what the hub's search matches: both names, their initials and the players' slang ("bb" finds Bristleback and Bex & Bogg)
    const find = [name, ruName, findInitials(name), findInitials(ruName), ...(ruNames[h.key]?.aliases ?? []), ...(enAliases[h.key] ?? [])].filter(Boolean).join(' ').toLowerCase();
    return { ...h, id: base?.id ?? null, name, ru: ruName, find, slug: heroSlug(name), melee: base?.attackType === 'Melee', attr: base?.primaryAttr ?? null, roles: base?.roles ?? [] };
  }).sort((a, b) => a.name.localeCompare(b.name));
  const hero = new Map(list.map((h) => [h.key, h]));
  // which heroes can be offered each souvenir and relic
  const souvOf = {}, relicOf = {}, abilOf = {};
  for (const h of list) {
    for (const s of [...h.souvenirs, ...h.flex]) (souvOf[s] ??= new Set()).add(h.key);
    for (const r of h.antiques) (relicOf[r] ??= new Set()).add(h.key);
    for (const [a, ss] of Object.entries(h.byAbility)) for (const s of ss) abilOf[s] = { hero: h.key, ability: a };
  }
  /** A souvenir's or relic's text in a language: [{ h?, t }] and whether it is the game's English. */
  const text = (key, lang) => {
    const src = data.souvenirs[key] ?? data.antiques[key];
    if (!src) {
      // a shop item: the client's own Russian text where it has one (the mode's own items have only English)
      const it = data.items[key];
      if (!it?.en) return { blocks: [], en: false };
      if (lang === 'en') return { blocks: it.en, en: false };
      const own = it.src && ru.texts?.[key];
      return it.ru ? { blocks: it.ru, en: false } : own && own.src === it.src ? { blocks: own.ru, en: false } : { blocks: it.en, en: true };
    }
    if (lang === 'en') return { blocks: src.en, en: false };
    const t = ru.texts?.[key];
    return t && t.src === src.src ? { blocks: t.ru, en: false } : { blocks: src.en, en: true };
  };
  const label = (row, lang) => {
    if (lang === 'en') return cap(row.en);
    return cap(row.ru ?? ru.labels?.[row.en] ?? row.en);
  };
  const abilHero = {};
  for (const h of list) for (const a of h.abilities) abilHero[a] ??= h.key;
  const sums = stats?.totals ? sumTotals(stats.totals) : null;
  const totals = sums?.n ? { ...sums, shift: modeShift(sums.days) } : null;
  // builds, items and leveling only from the days after the mode last changed (the day itself mixes both)
  const since = totals?.shift ? totals.shift.day : '';
  const after = Object.entries(stats?.days ?? {}).filter(([d]) => d > since).map(([, v]) => v);
  // once there are days whose builds were called by the current rule (an ultimate's runs counted), only those;
  // until then the days of the first rule (no `v`), not those of a rule since dropped
  const current = after.filter((v) => (v.v ?? 1) >= BUILD_RULE);
  const first = after.filter((v) => !v.v);
  const useDays = current.length ? current : first.length ? first : after;
  const summed = stats ? sumDays(useDays) : {};
  // the souvenirs taken first don't depend on how builds are called: every day after the mode's change, the dropped ones too
  const souvKept = keepSouvenirs(stats?.souvDays, stats?.days ?? {});
  const souvSum = sumSouvenirs(souvKept, Object.keys(souvKept).filter((d) => d > since));
  const itemInfo = (k) => data.items[k] ?? data.antiques[k] ?? stats?.items?.[k] ?? null;
  // a souvenir of the hero that names the ability, the one it was filed under first (a souvenir may name two)
  const names = (s, a) => { const n = data.abilities[a]?.name?.toLowerCase().replace(/\s*\(.*\)$/, ''); return !!n && text(s, 'en').blocks.some((b) => `${b.h ?? ''} ${b.t}`.toLowerCase().includes(n)); };
  for (const h of list) h.forAbility = Object.fromEntries(Object.keys(h.byAbility).map((a) => [a, [...h.byAbility[a], ...h.souvenirs.filter((s) => !h.byAbility[a].includes(s) && names(s, a))]]));
  for (const h of list) { h.st = heroStats(h, summed[h.key], stats?.heroes?.[h.key], itemInfo, data, text, souvSum[h.key]); h.styles = heroStyles(summed[h.key], h.roles); h.points = pointsOf(summed[h.key]?.bp); }
  return { data, list, hero, souvOf, relicOf, abilOf, abilHero, text, label, itemInfo, stats, totals, sampleDays: useDays, build: data.source.build };
}

/**
 * The day the mode's win rate moved most (an update that made it harder or easier): the runs-weighted share of wins
 * on the days before it against the days after it (the day itself mixes both). null under 8 points or with too few days.
 */
export function modeShift(days) {
  const avg = (xs) => { const n = xs.reduce((a, x) => a + x.n, 0); return n ? xs.reduce((a, x) => a + x.w * x.n, 0) / n : 0; };
  let best = null;
  for (let k = 2; k < days.length - 1; k++) {
    const before = avg(days.slice(Math.max(0, k - 3), k)), after = avg(days.slice(k + 1, k + 4));
    if (!best || Math.abs(after - before) > Math.abs(best.after - best.before)) best = { k, before, after };
  }
  if (!best || Math.abs(best.after - best.before) < 0.08) return null;
  return { day: days[best.k].d, before: avg(days.slice(0, best.k)), after: avg(days.slice(best.k + 1)) };
}

/** "2026-12-03" → "3 декабря" / "December 3". */
const dayName = (d, lang) => new Date(`${d}T12:00:00Z`).toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-US', { day: 'numeric', month: 'long', timeZone: 'UTC' });
/** 15 213 004 → "15,2 млн" / "15.2M". */
const big = (n, lang) => (n >= 1e6 ? (lang === 'ru' ? `${(n / 1e6).toFixed(1).replace('.', ',')} млн` : `${(n / 1e6).toFixed(1)}M`) : num(n, lang));
/**
 * A hero's builds from the run statistics: per ability with a souvenir, its
 * runs, wins and share; the best by win rate (with MIN_RUNS); what to buy
 * (6 items most often held by the build's winners, then up to 3 substitutes from the next ones), the leveling, and
 * 3 more souvenirs (those of the abilities maxed next, then the hero's own
 * souvenirs that name the ability). Without statistics: the game's shop.
 */
/** Items whose main effect is the same: a build takes one of each group (the most popular), never two. */
export const ONE_OF = [
  ['item_vladmir', 'item_ristuls_devotion', 'item_satanic', 'item_mask_of_madness', 'item_lifesteal'], // attack lifesteal; Ristul's Devotion is the mode's Vladmir upgrade
  // a way to move: the runs' winners end with 0.1–0.8 of these (Wind Waker most), never two
  ['item_blink', 'item_arcane_blink', 'item_overwhelming_blink', 'item_swift_blink', 'item_force_staff', 'item_hurricane_pike', 'item_cyclone', 'item_wind_waker', 'item_caduceus'],
];
/** A made item this costly, inside two items of a build, makes them alternatives (Dragon Lance in Hydra's Breath and Ballista). */
export const SHARED_PART_COST = 1000;
/**
 * The groups an item belongs to: those of ONE_OF; 'boots' for Boots of Speed
 * and anything made from them (a hero wears one pair); and 'part:<key>' for
 * each costly made item it is built from, or is itself (one Dragon Lance goes
 * into one item).
 */
export function sameEffectGroups(D, k) {
  const g = ONE_OF.flatMap((x, i) => (x.includes(k) ? [i] : []));
  if (!D) return g;
  const parts = partsOf(D, k);
  if (k === 'item_boots' || parts.has('item_boots')) { g.push('boots'); return g; }
  for (const c of [k, ...parts]) {
    const x = D.antiques[c] ?? D.items[c];
    if (x?.variants?.length && (x.cost ?? 0) >= SHARED_PART_COST) g.push(`part:${c}`);
  }
  return g;
}
export function oneOfEach(items, D = null) {
  const taken = new Set();
  return items.filter(({ k }) => {
    const g = sameEffectGroups(D, k);
    if (g.some((x) => taken.has(x))) return false;
    for (const x of g) taken.add(x);
    return true;
  });
}

function heroStats(h, S, day, itemInfo, data, text, SV = null) {
  const abil = Object.keys(h.byAbility).filter((a) => h.byAbility[a]?.length);
  const total = abil.reduce((a, k) => a + (S?.builds?.[k]?.n ?? 0), 0);
  const builds = {};
  for (const a of abil) {
    const B = S?.builds?.[a];
    const n = B?.n ?? 0, w = B?.w ?? 0;
    const big = (k) => { const x = itemInfo(k); return x && (x.cost ?? 0) >= 1000; };
    // the share of the build's winners holding the item at the end; with few wins, of all its runs
    const byWin = w >= 10;
    const items = B ? Object.entries(B.items).filter(([k]) => big(k)).map(([k, [nn, ww]]) => ({ k, n: nn, w: ww, pct: byWin ? ww / w : nn / n, byWin })).sort((x, y) => y.pct - x.pct || y.n - x.n) : [];
    const orders = B ? Object.entries(B.orders).filter(([o]) => o.split('>').length >= 2).map(([o, [nn, ww]]) => ({ o: o.split('>'), n: nn, w: ww })).sort((x, y) => y.n - x.n) : [];
    const slots = levelSlots(B?.slots ?? []);
    // more souvenirs: the next abilities' own, then the hero's that name this ability
    const next = (orders[0]?.o ?? []).filter((x) => x !== a && h.byAbility[x]?.length).map((x) => h.byAbility[x][0]);
    const name = data.abilities[a]?.name?.toLowerCase() ?? '';
    const own = [...h.souvenirs, ...h.flex].filter((s) => !Object.values(h.byAbility).flat().includes(s));
    const names = own.filter((s) => text(s, 'en').blocks.some((b) => b.t.toLowerCase().includes(name)));
    const more = [...new Set([...next, ...names, ...abil.filter((x) => x !== a).map((x) => h.byAbility[x][0]), ...own])].slice(0, 3);
    builds[a] = { n, w, wr: n ? w / n : null, pick: total ? n / total : null, items: oneOfEach(items, data).slice(0, 16), orders: orders.slice(0, 3), slots, more, takes: takesAfter(SV ?? S, h.byAbility[a]), style: buildStyle(B) };
  }
  // what the hero's runs end with, any build: the days that keep it (an Invoker's build is never known), else his builds' together
  const all = S?.items && Object.keys(S.items).length ? { n: S.n, w: S.w, items: S.items } : { n: total, w: abil.reduce((x, k) => x + (S?.builds?.[k]?.w ?? 0), 0), items: {} };
  if (all.items !== S?.items) for (const a of abil) for (const [k, [nn, ww]] of Object.entries(S?.builds?.[a]?.items ?? {})) { const y = (all.items[k] ??= [0, 0]); y[0] += nn; y[1] += ww; }
  const heroItems = all.n >= MIN_RUNS ? Object.entries(all.items).filter(([k]) => (itemInfo(k)?.cost ?? 0) >= 1000).map(([k, [nn, ww]]) => ({ k, n: nn, w: ww, pct: all.w >= 10 ? ww / all.w : nn / all.n, byWin: all.w >= 10 })).sort((x, y) => y.pct - x.pct || y.n - x.n) : [];
  // with too few of those, the shop's own items, most expensive first
  const shop = [...h.items].sort((x, y) => (itemInfo(y)?.cost ?? 0) - (itemInfo(x)?.cost ?? 0)).map((k) => ({ k }));
  const fallback = heroItems.length >= 6 ? heroItems : shop;
  // a build of a few runs is a player's or two inventory: the hero's instead; a short list is filled up with the hero's
  for (const a of abil) {
    const own = builds[a].n >= ITEM_RUNS ? builds[a].items : [];
    builds[a].items = own.length >= 9 ? own : oneOfEach([...own, ...fallback], data).slice(0, 16);
  }
  // how often a build is taken and won: by the souvenir the replays show taken first, once there are enough of them
  // (an ultimate's build never shows in the leveling: 3 points, not 4); else by the leveling
  const sf = (a) => h.byAbility[a].reduce((t, s) => [t[0] + (SV?.sf?.[s]?.[0] ?? 0), t[1] + (SV?.sf?.[s]?.[1] ?? 0)], [0, 0]);
  const souvRuns = abil.reduce((t, a) => t + sf(a)[0], 0);
  const bySouv = souvRuns >= MIN_RUNS;
  for (const a of abil) {
    const [n, w] = bySouv ? sf(a) : [builds[a].n, builds[a].w];
    builds[a].rate = { n, w, wr: n ? w / n : null, pick: bySouv ? n / souvRuns : builds[a].pick };
  }
  const ok = abil.filter((a) => builds[a].rate.n >= MIN_RUNS);
  const top = ok.length ? ok.reduce((x, y) => (builds[y].rate.wr > builds[x].rate.wr ? y : x)) : null;
  // a hero whose builds the leveling never tells (Invoker levels his orbs): only the replays' souvenirs do, a few
  const souvOnly = !bySouv && !!S && S.n >= MIN_RUNS && total < S.n * 0.05;
  return { builds, order: abil, top, runs: S?.n ?? 0, wins: S?.w ?? 0, day: day ?? null, sampled: total, souvOnly, bySouv, souvRuns };
}

/**
 * How a hero is played, for the Strange Exchange plan: damage always; survival
 * and support when the hero's runs end with such items (on average at least
 * STYLE_SHARE of them a run), and whether the damage is attacks or spells.
 * With fewer than STYLE_RUNS runs: the hero's Dota roles (Durable, Support,
 * Carry, Nuker).
 */
const IS = (s) => new Set(s.split(' ').map((x) => `item_${x}`));
const STYLE_ITEMS = {
  sup: IS('guardian_greaves pipe vladmir boots_of_bearing dc_boots_of_bearing arcane_boots glimmer_cape force_staff solar_crest mekansm pavise dc_tranquil_boots ancient_janggo holy_locket spirit_vessel urn_of_shadows lotus_orb crellas_crozier'),
  tank: IS('shivas_guard assault vanguard crimson_guard platemail heart blade_mail black_king_bar eternal_shroud hood_of_defiance lotus_orb abyssal_blade heavens_halberd sange_and_yasha kaya_and_sange sange dc_vambrace dc_giants_ring'),
  atk: IS('greater_crit lesser_crit mjollnir maelstrom satanic butterfly desolator mask_of_madness moon_shard dragon_lance monkey_king_bar bfury skadi echo_sabre falcon_blade hurricane_pike daedalus bloodthorn silver_edge armlet power_treads'),
  spell: IS('octarine_core kaya aether_lens dc_spell_prism bloodstone yasha_and_kaya kaya_and_sange veil_of_discord dagon dagon_2 dagon_3 dagon_4 dagon_5 ethereal_blade witch_blade devastator phylactery'),
};
export const STYLE_RUNS = 12;
export const STYLE_SHARE = 0.5;
export function heroStyles(S, roles = []) {
  const c = { sup: 0, tank: 0, atk: 0, spell: 0 };
  let n = 0;
  for (const B of Object.values(S?.builds ?? {})) {
    n += B.n;
    for (const [k, [x]] of Object.entries(B.items)) for (const g of Object.keys(c)) if (STYLE_ITEMS[g].has(k)) c[g] += x;
  }
  if (n >= STYLE_RUNS) {
    const dmg = c.atk >= c.spell * 1.5 ? 'atk' : c.spell >= c.atk * 1.5 ? 'spell' : 'mix';
    // what the hero's runs end with, by kind: the share of all such items
    const all = c.atk + c.spell + c.tank + c.sup || 1;
    const share = Object.fromEntries(Object.entries(c).map(([k, x]) => [k, x / all]));
    return { list: ['dmg', c.tank / n >= STYLE_SHARE && 'tank', c.sup / n >= STYLE_SHARE && 'sup'].filter(Boolean), dmg, by: 'runs', n, share };
  }
  const has = (r) => roles.includes(r);
  const dmg = has('Carry') && !has('Nuker') ? 'atk' : has('Nuker') && !has('Carry') ? 'spell' : 'mix';
  const share = { atk: dmg === 'spell' ? 0.1 : 0.45, spell: dmg === 'atk' ? 0.1 : 0.45, tank: has('Durable') ? 0.3 : 0.1, sup: has('Support') ? 0.3 : 0.05 };
  return { list: ['dmg', has('Durable') && 'tank', has('Support') && 'sup'].filter(Boolean), dmg, by: 'roles', n, share };
}

/**
 * The leveling, point by point: at each hero level the ability most runs took there, among those the game allows —
 * an ability's r-th point needs hero level 2r − 1 (no ability twice at levels 1–2, nor three times by level 4).
 * The most common ability per point on its own can make an order nobody can play.
 */
export function levelSlots(slots) {
  const rank = {};
  return slots.map((s, i) => {
    const a = Object.entries(s).sort((x, y) => y[1] - x[1]).map(([k]) => k).find((k) => (rank[k] ?? 0) + 1 <= Math.ceil((i + 1) / 2)) ?? null;
    if (a) rank[a] = (rank[a] ?? 0) + 1;
    return a;
  });
}

/** What a build's runs end with, by kind of item (attack, spells, survival, allies) as shares; null under STYLE_RUNS runs. */
function buildStyle(B) {
  if (!B || B.n < STYLE_RUNS) return null;
  const c = { sup: 0, tank: 0, atk: 0, spell: 0 };
  for (const [k, [x]] of Object.entries(B.items)) for (const g of Object.keys(c)) if (STYLE_ITEMS[g].has(k)) c[g] += x;
  const all = c.atk + c.spell + c.tank + c.sup;
  return all ? Object.fromEntries(Object.entries(c).map(([k, x]) => [k, x / all])) : null;
}

/** What a shared souvenir works on, from its English text: attack, spells, survival, allies (counts of telling words); {} for gold and the shop. */
const SOUV_WORDS = {
  atk: /\b(attacks?|attacking|critical|crit|lifesteal|cleave|evasion|agility|attack speed)\b/g,
  spell: /\b(abilit(y|ies)|cast(s|ing)?|spells?|magical|mana|intelligence|debuffs?|ultimate)\b/g,
  tank: /\b(taking damage|take damage|damage taken|receiving|max health|health regeneration|armor|barrier|block(s)?|dispel|status resistance|strength|dying)\b/g,
  sup: /\b(all(y|ies|ied)|heal(s|ing)?)\b/g,
};
export function souvStyle(text) {
  const t = text.toLowerCase();
  return Object.fromEntries(Object.entries(SOUV_WORDS).map(([g, re]) => [g, (t.match(re) ?? []).length]).filter(([, n]) => n));
}

/**
 * Shared souvenirs (any hero can be offered them) that suit a build: by what it works on against what the build's
 * runs end with (their items), the hero's melee or ranged; best 3, each with the kind that matched most.
 */
export function sharedFor(m, h, style, skip = []) {
  const D = m.data;
  return h.flex
    .filter((k) => !skip.includes(k) && D.souvenirs[k] && (D.souvenirs[k].melee == null || D.souvenirs[k].melee === h.melee))
    .map((k) => {
      const v = souvStyle(m.text(k, 'en').blocks.map((b) => `${b.h ?? ''} ${b.t}`).join(' '));
      const all = Object.values(v).reduce((a, x) => a + x, 0) || 1;
      const by = Object.entries(v).map(([g, x]) => [g, (style[g] ?? 0) * (x / all)]).sort((a, b) => b[1] - a[1]);
      return { k, score: by.reduce((a, [, x]) => a + x, 0), kind: by[0]?.[0] ?? null };
    })
    .filter((x) => x.score > 0.15)
    .sort((a, b) => b.score - a.score || a.k.localeCompare(b.k))
    .slice(0, 3);
}

/** Fewer runs with the Strange Exchange points known than this, and the hero page does not tell them. */
export const POINT_RUNS = 8;
/** The points ranges the win rates are told for. */
const POINT_RANGES = [[0, 29], [30, 59], [60, 89], [90, 999]];
/**
 * The Strange Exchange points of a hero's runs (replay metadata, in steps of
 * 10): the median, and the win rate in each range with runs enough.
 */
export function pointsOf(bp) {
  const rows = Object.entries(bp ?? {}).map(([k, [n, w]]) => [Number(k), n, w]).sort((a, b) => a[0] - b[0]);
  const n = rows.reduce((a, r) => a + r[1], 0);
  if (n < POINT_RUNS) return null;
  let acc = 0, median = 0;
  for (const [lo, x] of rows) { acc += x; if (acc >= n / 2) { median = lo + 5; break; } }
  const ranges = POINT_RANGES.map(([lo, hi]) => { const r = rows.filter(([k]) => k >= lo && k <= hi); const x = r.reduce((a, y) => a + y[1], 0); return { lo, hi, n: x, wr: x ? r.reduce((a, y) => a + y[2], 0) / x : 0 }; }).filter((r) => r.n >= 3);
  return { n, median, ranges };
}

/** Fewer runs that took the souvenir first than this, and what is taken after it is not told. */
export const TAKE_RUNS = 8;
/**
 * A souvenir to take after the first: taken in at least this share of those
 * runs (and TAKE_MIN of them), and won with no less often than those runs
 * overall (TAKE_WR_SLACK under at most).
 */
export const TAKE_SHARE = 0.15;
const TAKE_MIN = 3;
const TAKE_WR_SLACK = 0.05;
/**
 * What to take after the build's souvenir, from what runs that took it first
 * took after it (the replays' metadata): { runs, wins, list: [{ k, n, w, pct,
 * wr }] } (0 to 5, most taken first), or null when too few runs say.
 */
export function takesAfter(S, mains) {
  const first = mains.reduce((a, s) => [a[0] + (S?.sf?.[s]?.[0] ?? 0), a[1] + (S?.sf?.[s]?.[1] ?? 0)], [0, 0]);
  if (first[0] < TAKE_RUNS) return null;
  const by = {};
  for (const [k, [n, w]] of Object.entries(S.sc ?? {})) {
    const [f, t] = k.split('>');
    if (!mains.includes(f) || mains.includes(t)) continue;
    const y = (by[t] ??= [0, 0]); y[0] += n; y[1] += w;
  }
  const list = Object.entries(by).map(([k, [n, w]]) => ({ k, n, w, pct: n / first[0], wr: w / n }))
    .filter((x) => x.n >= TAKE_MIN && x.pct >= TAKE_SHARE && x.wr >= first[1] / first[0] - TAKE_WR_SLACK).sort((x, y) => y.pct - x.pct || y.wr - x.wr).slice(0, 5);
  return { runs: first[0], wins: first[1], list };
}

/** A hero's share of won runs over the last day (null under 1000 runs), and up/down against the mode's. */
function heroRate(m, h) {
  const d = m.stats?.heroes?.[h.key];
  if (!d || d.n < 1000) return null;
  const wr = d.w / d.n, avg = m.stats.winPct;
  return { wr, n: d.n, cls: wr >= avg + 0.02 ? ' up' : wr <= avg - 0.02 ? ' down' : '' };
}

const svg = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
/** The hub's "more in the guide" cards. */
const CARD_ICON = {
  upgrades: svg('<circle cx="12" cy="5" r="2.2"/><circle cx="6" cy="19" r="2.2"/><circle cx="18" cy="19" r="2.2"/><path d="M12 7.2v4.3M12 11.5l-5 5.4M12 11.5l5 5.4"/>'),
  souvenirs: svg('<rect x="4" y="9" width="16" height="11" rx="2"/><path d="M3 9h18M12 9v11M12 9c-2-4-6-4-6-1.5S12 9 12 9zm0 0c2-4 6-4 6-1.5S12 9 12 9z"/>'),
  relics: svg('<path d="M6 3h12l3 6-9 12L3 9z"/><path d="M3 9h18M9 3l3 6 3-6M12 21L9 9M12 21l3-12"/>'),
  guide: svg('<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5M8 7h7M8 11h5"/>'),
};

/** The hero's share of won runs over the last day, against the mode's. */
function heroWr(m, h, lang) {
  const d = m.stats?.heroes?.[h.key];
  const T = m.totals?.heroes?.[h.key];
  // every run with the hero since the launch, beside the last day's win rate
  const all = T ? `<span class="bz-chip runs" title="${esc(lang === 'ru' ? `с ${dayName(m.totals.from, lang)} по ${dayName(m.totals.to, lang)}, побед за это время ${Math.round((T[1] / T[0]) * 100)}%` : `${dayName(m.totals.from, lang)} to ${dayName(m.totals.to, lang)}, ${Math.round((T[1] / T[0]) * 100)}% won over that time`)}"><b>${esc(num(T[0], lang))}</b> ${esc(lang === 'ru' ? `${runsWord(T[0])} с запуска` : 'runs since launch')}</span>` : '';
  if (!d || d.n < 1000) return all;
  const wr = d.w / d.n, avg = m.stats.winPct;
  const cls = wr >= avg + 0.02 ? ' up' : wr <= avg - 0.02 ? ' down' : '';
  return `<span class="bz-chip wr${cls}" title="${esc(lang === 'ru' ? `за последние сутки, ${num(d.n, lang)} ${runsWord(d.n)}` : `over the last day, ${num(d.n, lang)} runs`)}">${esc(lang === 'ru' ? 'Побед за сутки' : 'Wins, last day')} <b>${Math.round(wr * 100)}%</b> <small>${esc(lang === 'ru' ? `в среднем ${Math.round(avg * 100)}%` : `avg ${Math.round(avg * 100)}%`)}</small></span>${all}`;
}

/** Where the win rates come from: the sample's size, days and date. */
function statsNote(m, lang) {
  const date = new Date(m.stats.updated).toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const T = m.totals;
  const all = T ? (lang === 'ru' ? ` Всего с запуска (${dayName(T.from, lang)}) — ${num(T.n, lang)} ${runsWord(T.n)}.` : ` ${num(T.n, lang)} runs since the launch (${dayName(T.from, lang)}).`) : '';
  return lang === 'ru'
    ? `Доли побед героев — по всем забегам за последние сутки (OpenDota).${all} Обновлено ${date.replace(/\.$/, '')}.`
    : `Heroes' win rates come from every run of the last day (OpenDota).${all} Updated ${date}.`;
}

/** "BONUS ATTACK SPEED" → "Bonus attack speed"; sentence case kept. */
function cap(s) {
  const x = String(s).trim();
  if (x !== x.toUpperCase()) return x;
  const low = x.toLowerCase();
  return low.charAt(0).toUpperCase() + low.slice(1);
}

export const balaganSlugs = (m) => [BALAGAN, ...SUBS.map((s) => `${BALAGAN}/${s}`), ...m.list.map((h) => `${BALAGAN}/${h.slug}`)];

/* ------------------------------------------------------------------ */
/* pieces                                                             */
/* ------------------------------------------------------------------ */

const initials = (name) => name.replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const cdnImg = (p, w, h) => `<img src="${p.startsWith('/') ? '' : `${CDN}/`}${esc(p)}" alt="" width="${w}" height="${h}" loading="lazy" decoding="async" />`;
const itemIcon = (it, size = 32) => (it?.icon ? `<span class="ic item s${size}">${cdnImg(it.icon, Math.round(size * 1.375), size)}</span>` : `<span class="ic item s${size}" aria-hidden="true">${esc(initials(it?.name ?? '?'))}</span>`);
/** The hero's pixel icon in a tile: the picture of an ability or souvenir the game's CDN does not have. */
const pixTile = (key, size, cls = '') => `<span class="ic pix${cls} s${size}"><img src="/heroes/icons/${esc(key)}.png" alt="" width="${size}" height="${size}" loading="lazy" decoding="async" /></span>`;
/** A carnival badge with the initials: the last resort. */
const badge = (name, size, cls) => `<span class="ic ${cls} s${size}" aria-hidden="true"><svg viewBox="0 0 40 40" width="${size}" height="${size}"><path d="M20 3l4.2 8.5 9.4 1.4-6.8 6.6 1.6 9.3L20 24.4l-8.4 4.4 1.6-9.3-6.8-6.6 9.4-1.4z" fill="currentColor" opacity=".22"/><text x="20" y="25" text-anchor="middle" font-size="12" font-weight="800" fill="currentColor">${esc(initials(name))}</text></svg></span>`;
const abilIcon = (m, a, size = 32) => {
  const ab = m.data.abilities[a];
  if (ab?.icon) return `<span class="ic s${size}">${cdnImg(ab.icon, size, size)}</span>`;
  return m.abilHero[a] ? pixTile(m.abilHero[a], size) : badge(ab?.name ?? '?', size, 'souv');
};
/**
 * A souvenir's picture: the hero's ability it works on; else the regular Dota
 * ability or item it repeats (scripts/balagan/import.mjs); else the hero's icon.
 */
const souvIcon = (m, key, size = 40) => {
  const s = m.data.souvenirs[key];
  const on = m.abilOf[key];
  const ab = on && m.data.abilities[on.ability];
  // the souvenir's own picture (an item-shaped one, as in the game) first
  if (s?.own) return `<span class="ic souv item s${size}">${cdnImg(s.icon, Math.round(size * 1.375), size)}</span>`;
  if (ab?.icon) return `<span class="ic souv abil s${size}">${cdnImg(ab.icon, size, size)}</span>`;
  if (s?.icon) return `<span class="ic souv abil s${size}">${cdnImg(s.icon, s.icon.startsWith('items/') ? Math.round(size * 1.375) : size, size)}</span>`;
  if (on) return pixTile(on.hero, size, ' souv');
  return badge(s?.name ?? '?', size, 'souv');
};
const relicIcon = (m, key, size = 40) => {
  // size 48 is drawn as 66 × 48
  const r = m.data.antiques[key];
  return r?.icon ? `<span class="ic item s${size}">${cdnImg(r.icon, Math.round(size * 1.375), size)}</span>` : badge(r?.name ?? '?', size, 'relic item');
};
const heroPix = (h, lang) => `<img src="/heroes/icons/${esc(h.key)}.png" alt="${esc(heroName(h, lang))}" title="${esc(heroName(h, lang))}" width="24" height="24" loading="lazy" decoding="async" />`;
// Hero names stay in English in both languages (the Russian client keeps them English); Russian names only feed search.
const heroName = (h, _lang) => h.name;
/** "Legion Commander" or, in Russian, "Легион Коммандер (Legion Commander)" where they differ. */
// the page title carries the Russian name too (that is what Russian searches use); the text keeps English names
const heroFull = (h, lang) => (lang === 'ru' && h.ru && h.ru !== h.name ? `${h.name} (${h.ru})` : h.name);
const heroHref = (h, lang) => pageUrl(`${BALAGAN}/${h.slug}`, lang);
/** «1 забегу», «3 забегам», «25 забегам» — after «по». */
const runsRu = (n) => `${Number(n).toLocaleString('ru-RU')} ${n % 10 === 1 && n % 100 !== 11 ? 'забегу' : 'забегам'}`;
/** «1 забег», «3 забега», «25 забегов». */
const runsWord = (n) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? 'забег' : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 'забега' : 'забегов'; };
const num = (n, lang) => Number(n).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US');

function blocksHtml(t, lang) {
  const attr = t.en && lang === 'ru' ? ' lang="en"' : '';
  return `<div class="bz-text"${attr}>${t.blocks.map((b) => `${b.h ? `<span class="h">${esc(b.h)}</span>` : ''}${b.t.split('\n').map((p) => p.trim()).filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join('')}`).join('')}</div>`;
}
const plain = (t) => t.blocks.map((b) => `${b.h ? `${b.h}. ` : ''}${b.t.replace(/\s+/g, ' ')}`).join(' ').trim();

function statsHtml(r, lang) {
  if (!r.stats?.length) return '';
  const clean = (x) => String(x).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  return `<ul class="bz-stats">${r.stats.map((s) => `<li><b>${esc(s.v)}</b> ${esc(clean(lang === 'ru' ? s.ru : s.en))}</li>`).join('')}</ul>`;
}

/** "item_pelt_of_the_old_wolf" → "Pelt of the Old Wolf": a recipe part the item list has no name for. */
const keyName = (k) => k.replace(/^item_/, '').split('_').map((w, i) => (i && /^(of|the|and|a)$/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');

function recipeHtml(m, key, lang) {
  const r = m.data.antiques[key] ?? m.data.items[key];
  if (!r?.variants?.length) return '';
  const part = (c) => {
    const it = m.data.items[c] ?? m.data.antiques[c];
    const icon = m.data.antiques[c] ? relicIcon(m, c, 24) : itemIcon(it, 24);
    return `<span class="part">${icon}<span>${esc(/^[a-z0-9_]+$/.test(it?.name ?? '_') ? keyName(c) : it.name)}</span></span>`;
  };
  const fee = r.fee ? `<span class="plus">+</span><span class="fee">${esc(num(r.fee, lang))} ${esc(T[lang].gold)}</span>` : '';
  const or = lang === 'ru' ? 'или' : 'or';
  return `<div class="bz-recipe">${r.variants.map((v, i) => `${i ? `<span class="or">${or}</span>` : ''}<div class="row">${v.map(part).join('<span class="plus">+</span>')}${fee}</div>`).join('')}</div>`;
}

/** Every part an item or relic is made from, down to the basics. */
export function partsOf(D, key, seen = new Set()) {
  for (const v of (D.antiques[key] ?? D.items[key])?.variants ?? []) for (const c of v) if (!seen.has(c)) { seen.add(c); partsOf(D, c, seen); }
  return seen;
}

const cardId = (k) => `c-${k.replace(/^item_/, '')}`;
const souvCardId = (k) => `cs-${k.replace(/^item_dark_carnival_relic_/, '')}`;
/** Bonuses a relic card shows before "and N more" (the rest in the opened card). */
export const RELIC_STATS = 5;
export function clampStats(html, n, lang) {
  if (n <= RELIC_STATS) return html;
  let i = 0;
  const marked = html.replace(/<span class="bz-stats">([\s\S]*)<\/span>$/, (all, inner) => `<span class="bz-stats">${inner.replace(/<span>/g, () => (++i > RELIC_STATS ? '<span class="ex">' : '<span>'))}`
    + `<span class="mo">${esc(lang === 'ru' ? `ещё ${n - RELIC_STATS} ${plural(n - RELIC_STATS, ['бонус', 'бонуса', 'бонусов'])}` : `${n - RELIC_STATS} more`)}</span></span>`);
  return marked;
}
const plural = (n, [one, few, many]) => (n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many);
const statsSpan = (r, lang) => statsHtml(r, lang).replace('<ul class="bz-stats">', '<span class="bz-stats">').replace('</ul>', '</span>').replace(/<li>/g, '<span>').replace(/<\/li>/g, '</span>');

/** What the card of an item or relic shows (the same as an open relic): icon, name, price, bonuses, then the recipe and the effect. */
function cardHtml(m, key, lang) {
  const D = m.data, ru = lang === 'ru';
  const r = D.antiques[key] ?? D.items[key];
  const tx = m.text(key, lang);
  const rec = recipeHtml(m, key, lang);
  const body = (rec ? `<div><div class="bz-sub">${esc(ru ? 'Рецепт' : 'Recipe')}</div>${rec}</div>` : '') + (tx.blocks.length ? `<div><div class="bz-sub">${esc(ru ? 'Эффект' : 'Effect')}</div>${blocksHtml(tx, lang)}</div>` : '');
  return `<div class="bz-mtop"><span class="hd">${D.antiques[key] ? relicIcon(m, key, 48) : itemIcon(r, 48)}<span class="nm"><b>${esc(r.name)}</b>${r.cost ? `<small class="gold">${esc(num(r.cost, lang))} ${esc(T[lang].gold)}</small>` : ''}</span></span>${statsSpan(r, lang)}</div>${body ? `<div class="bz-relic-body${rec && tx.blocks.length ? '' : ' one'}">${body}</div>` : ''}`;
}

function whoHtml(m, set, lang, all = false) {
  const keys = [...(set ?? [])].map((k) => m.hero.get(k)).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  if (!keys.length) return '';
  if (all && keys.length === m.list.length) return `<div class="bz-who"><span class="lbl">${lang === 'ru' ? 'Выпадает всем героям' : 'Offered to every hero'}</span></div>`;
  return `<div class="bz-who"><span class="lbl">${lang === 'ru' ? 'Кому:' : 'Heroes:'}</span>${keys.map((h) => `<a href="${heroHref(h, lang)}">${heroPix(h, lang)}</a>`).join('')}</div>`;
}

/** A souvenir in the card over the page (hero pages): picture, name, price and what it works on, the effect, the heroes it is offered to. */
function souvenirModal(m, key, lang) {
  const s = m.data.souvenirs[key], ru = lang === 'ru';
  const on = m.abilOf[key];
  const tags = [
    on ? `<span class="tag">${esc(m.data.abilities[on.ability].name)}</span>` : `<span class="tag">${esc(ru ? 'общий' : 'shared')}</span>`,
    s.melee === true ? `<span class="tag melee">${esc(T[lang].melee)}</span>` : s.melee === false ? `<span class="tag ranged">${esc(T[lang].ranged)}</span>` : '',
  ].filter(Boolean).join('');
  const t = m.text(key, lang);
  return `<div class="bz-mtop"><span class="hd">${souvIcon(m, key, 48)}<span class="nm"><b>${esc(s.name)}</b>${s.cost ? `<small class="gold">${esc(num(s.cost, lang))} ${esc(T[lang].gold)}</small>` : ''}</span></span><div class="meta-line">${tags}</div></div><div class="bz-relic-body one"><div><div class="bz-sub">${esc(ru ? 'Эффект' : 'Effect')}</div>${blocksHtml(t, lang)}${whoHtml(m, m.souvOf[key], lang, true)}</div></div>`;
}

function souvenirCard(m, key, lang, { who = false, link = true } = {}) {
  const s = m.data.souvenirs[key];
  if (!s) return '';
  const t = m.text(key, lang);
  const on = m.abilOf[key];
  const tags = [
    s.cost ? `<span class="gold">${esc(num(s.cost, lang))} ${esc(T[lang].gold)}</span>` : '',
    on ? `<span class="tag">${esc(m.data.abilities[on.ability].name)}</span>` : '',
    s.melee === true ? `<span class="tag melee">${esc(T[lang].melee)}</span>` : s.melee === false ? `<span class="tag ranged">${esc(T[lang].ranged)}</span>` : '',
  ].filter(Boolean).join('');
  const search = [s.name, plain(t), on ? m.data.abilities[on.ability].name : ''].join(' ').toLowerCase();
  const heroes = [...(m.souvOf[key] ?? [])].join(' ');
  return `<article class="bz-item" id="${esc(key.replace(/^item_dark_carnival_relic_/, 's-'))}" data-s="${esc(search)}" data-h="${esc(heroes)}"${on ? ' data-a="1"' : ''}>${souvIcon(m, key, 40)}<div class="body"><h3>${esc(s.name)}</h3><div class="meta-line">${tags}</div>${blocksHtml(t, lang)}${who ? whoHtml(m, m.souvOf[key], lang, true) : ''}</div></article>`;
}

function relicCard(m, key, lang, { who = false } = {}) {
  const r = m.data.antiques[key];
  if (!r) return '';
  const t = m.text(key, lang);
  const search = [r.name, plain(t)].join(' ').toLowerCase();
  return `<article class="bz-item" id="${esc(key.replace(/^item_(dc_)?/, 'r-'))}" data-s="${esc(search)}" data-h="${esc([...(m.relicOf[key] ?? [])].join(' '))}">${relicIcon(m, key, 40)}<div class="body"><h3>${esc(r.name)}</h3><div class="meta-line">${r.cost ? `<span class="gold">${esc(num(r.cost, lang))} ${esc(T[lang].gold)}</span>` : ''}</div>${statsHtml(r, lang)}${t.blocks.length ? blocksHtml(t, lang) : ''}${recipeHtml(m, key, lang)}${who ? whoHtml(m, m.relicOf[key], lang) : ''}</div></article>`;
}

function augValue(row, v) {
  if (v === '0') return '—';
  const neg = String(v).startsWith('-');
  return `${neg ? '−' : row.pct ? '' : '+'}${String(v).replace(/^-/, '')}${row.pct ? '%' : ''}`;
}

function augTable(m, a, lang) {
  const rows = m.data.augments[a];
  if (!rows?.length) return '';
  const ab = m.data.abilities[a];
  const R = T[lang].rarity;
  return `<div class="bz-augwrap"><table class="bz-aug"><caption>${abilIcon(m, a, 24)}${esc(ab.name)}</caption><thead><tr><th scope="col">${lang === 'ru' ? 'Что усиливает' : 'Bonus'}</th>${R.map((r, i) => `<th scope="col" class="r${i}">${esc(r)}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr><td>${esc(m.label(row, lang))}</td>${row.by.map((v, i) => `<td class="r${i}">${esc(augValue(row, v))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

/** A relic, or an item of the hero's shop, opens as a card over the dimmed page (a modal <dialog>), not as a drop-down that moves the grid; a click outside the card, × or Esc closes it. Relics come from their <details> (which open in place without JS), items from a <template>. */
const RELIC_JS = `<script>(function(){var rs=document.querySelectorAll('.bz-relic'),bs=document.querySelectorAll('[data-card]');if((!rs.length&&!bs.length)||!window.HTMLDialogElement)return;var H=document.documentElement,ru=H.lang==='ru',last=null;H.classList.add('bz-dlg');
var d=document.createElement('dialog');d.className='bz-modal';d.setAttribute('aria-labelledby','bz-modal-t');document.body.appendChild(d);
d.addEventListener('click',function(e){if(e.target===d||e.target.closest('.x'))d.close();});
d.addEventListener('close',function(){H.classList.remove('bz-lock');if(last)last.focus();});
function show(c,from){last=from;c.className='bz-relic bz-modal-card';var b=c.querySelector('.hd b');if(b)b.id='bz-modal-t';
var x=document.createElement('button');x.type='button';x.className='x';x.setAttribute('aria-label',ru?'Закрыть':'Close');x.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';c.appendChild(x);[].forEach.call(c.querySelectorAll('img'),function(i){i.loading='eager';});
d.replaceChildren(c);H.classList.add('bz-lock');d.showModal();x.focus();}
[].forEach.call(rs,function(r){var s=r.querySelector('summary');s.addEventListener('click',function(e){e.preventDefault();
var c=document.createElement('div'),top=document.createElement('div');top.className='bz-mtop';
var hd=r.querySelector('.hd').cloneNode(true),ch=hd.querySelector('.chev');if(ch)ch.remove();top.appendChild(hd);
var st=r.querySelector('.bz-stats');if(st)top.appendChild(st.cloneNode(true));c.appendChild(top);c.appendChild(r.querySelector('.bz-relic-body').cloneNode(true));show(c,s);});});
[].forEach.call(bs,function(b){var t=document.getElementById(b.getAttribute('data-card'));if(!t)return;b.addEventListener('click',function(e){e.preventDefault();var c=document.createElement('div');c.appendChild(t.content.cloneNode(true));show(c,b);});});})();</script>`;

/** The build switcher: one panel at a time, the choice kept in the URL's #b-<ability>. Without JS every panel shows. */
const PICK_JS = `<script>(function(){var bs=[].slice.call(document.querySelectorAll('.bz-pick [role=tab]'));if(!bs.length)return;document.documentElement.classList.add('bz-js');
function show(id,push){var ok=false;bs.forEach(function(b){var on=b.getAttribute('aria-controls')===id;if(on)ok=true;b.setAttribute('aria-selected',on?'true':'false');b.tabIndex=on?0:-1;document.getElementById(b.getAttribute('aria-controls')).hidden=!on;});if(ok&&push)history.replaceState(null,'','#'+id);return ok;}
bs.forEach(function(b,i){b.addEventListener('click',function(){show(b.getAttribute('aria-controls'),true);});b.addEventListener('keydown',function(e){var d=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;if(!d)return;e.preventDefault();var n=bs[(i+d+bs.length)%bs.length];n.focus();n.click();});});
var h=location.hash.slice(1);if(!(h&&h.indexOf('b-')===0&&show(h)))show(bs[0].getAttribute('aria-controls'));})();</script>`;

/**
 * Strips that scroll sideways, for a mouse (a touchpad or a finger scrolls them already): the wheel scrolls them
 * sideways until an end, then the page; a drag scrolls them (no click at its end); the souvenir picker gets arrows.
 */
export const SCROLL_JS = `<script>(function(){if(!matchMedia('(hover:hover) and (pointer:fine)').matches)return;
[].forEach.call(document.querySelectorAll('.bz-pick,.bz-tabs,.bz-others'),function(el){
el.addEventListener('wheel',function(e){if(e.ctrlKey||Math.abs(e.deltaX)>=Math.abs(e.deltaY))return;var max=el.scrollWidth-el.clientWidth,l=el.scrollLeft;if(max<2||(e.deltaY<0&&l<=0)||(e.deltaY>0&&l>=max-1))return;e.preventDefault();el.scrollLeft=l+e.deltaY*(e.deltaMode===1?32:e.deltaMode===2?el.clientWidth:1);},{passive:false});
var down=false,moved=false,x0=0,l0=0;
el.addEventListener('dragstart',function(e){e.preventDefault();});
el.addEventListener('pointerdown',function(e){if(e.pointerType!=='mouse'||e.button!==0||el.scrollWidth-el.clientWidth<2)return;down=true;moved=false;x0=e.clientX;l0=el.scrollLeft;});
addEventListener('pointermove',function(e){if(!down)return;var dx=e.clientX-x0;if(!moved&&Math.abs(dx)>6){moved=true;el.classList.add('bz-drag');}if(moved)el.scrollLeft=l0-dx;});
addEventListener('pointerup',function(){if(!down)return;down=false;if(!moved)return;el.classList.remove('bz-drag');var k=function(ev){ev.stopPropagation();ev.preventDefault();};el.addEventListener('click',k,true);setTimeout(function(){el.removeEventListener('click',k,true);},0);});
if(!el.classList.contains('bz-pick'))return;
var w=document.createElement('div');w.className='bz-scroll';el.parentNode.insertBefore(w,el);w.appendChild(el);
var ar=[-1,1].map(function(d){var b=document.createElement('button');b.type='button';b.className='bz-arr '+(d<0?'l':'r');b.tabIndex=-1;b.setAttribute('aria-hidden','true');b.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18"><path d="'+(d<0?'M15 5l-7 7 7 7':'M9 5l7 7-7 7')+'" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';b.addEventListener('click',function(){el.scrollBy({left:d*Math.max(200,el.clientWidth*.8),behavior:'smooth'});});w.appendChild(b);return b;});
var upd=function(){var max=el.scrollWidth-el.clientWidth;ar[0].classList.toggle('on',el.scrollLeft>2);ar[1].classList.toggle('on',el.scrollLeft<max-2);};
el.addEventListener('scroll',upd,{passive:true});addEventListener('resize',upd);upd();});})();</script>`;

/**
 * The animated background of the guide's pages, as the app's (src/index.css
 * .bg-fx) in the carnival's colours: purple and amber light drifting, the
 * diamond grid sliding, small lights in turn. CSS only; still on phones and
 * for reduced motion.
 */
const BG_FX = '<div class="bg-fx" aria-hidden="true"><div class="bg-glow a"></div><div class="bg-glow b"></div><div class="bg-glow c"></div><div class="bg-grid"></div><i class="bg-spark"></i><i class="bg-spark"></i><i class="bg-spark"></i><i class="bg-spark"></i><i class="bg-spark"></i></div>';

/**
 * The guide's pages, at the end of each one (not on top: the header's own
 * "Midway" item leads to the guide, and the page starts with its content).
 */
const tabs = (lang, current) => `<nav class="bz-tabs" aria-label="${esc(T[lang].mode)}">${[BALAGAN, ...SUBS].map((s) => { const slug = s === BALAGAN ? BALAGAN : `${BALAGAN}/${s}`; return `<a href="${pageUrl(slug, lang)}"${s === current ? ' aria-current="page"' : ''}>${esc(T[lang].tabs[s])}</a>`; }).join('')}</nav>`;

function crumbsLd(lang, trail) {
  return { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'LastPick', item: `${SITE}${pageUrl(null, lang)}` }, ...trail.map(([name, slug], i) => ({ '@type': 'ListItem', position: i + 2, name, item: absUrl(slug, lang) }))] };
}
const faqLd = (faq) => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
const faqHtml = (lang, faq) => `<section><h2>${lang === 'ru' ? 'Частые вопросы' : 'Questions'}</h2><dl class="faq">${faq.map(([q, a]) => `<dt>${esc(q)}</dt><dd>${esc(a)}</dd>`).join('')}</dl></section>`;
const pageLd = (lang, slug, title, description) => ({ '@context': 'https://schema.org', '@type': 'WebPage', name: title, description, url: absUrl(slug, lang), inLanguage: lang, isPartOf: { '@type': 'WebSite', name: 'LastPick', url: `${SITE}/` } });

/** A list filter: search text, a hero, a flag; items carry data-s (text), data-h (heroes), data-a (flag). */
const FILTER_JS = `<script>(function(){var f=document.querySelector('.bz-find');if(!f)return;var q=f.querySelector('input[type=search]'),h=f.querySelector('select'),a=f.querySelector('input[type=checkbox]'),items=[].slice.call(document.querySelectorAll('[data-s]')),n=document.querySelector('.bz-count b');
var p=new URLSearchParams(location.search);if(h&&p.get('hero'))h.value=p.get('hero');
function run(){var t=(q.value||'').trim().toLowerCase(),hv=h?h.value:'',av=a&&a.checked,c=0;items.forEach(function(el){var ok=(!t||el.getAttribute('data-s').indexOf(t)>=0||(el.getAttribute('data-n')||'').indexOf(t)>=0)&&(!hv||(' '+el.getAttribute('data-h')+' ').indexOf(' '+hv+' ')>=0)&&(!av||el.hasAttribute('data-a'));el.hidden=!ok;if(ok)c++;});if(n)n.textContent=c;}
q.addEventListener('input',run);if(h)h.addEventListener('change',function(){var u=new URL(location.href);if(h.value)u.searchParams.set('hero',h.value);else u.searchParams.delete('hero');history.replaceState(null,'',u);run();});if(a)a.addEventListener('change',run);run();})();</script>`;

const heroSelect = (m, lang) => `<select aria-label="${lang === 'ru' ? 'Герой' : 'Hero'}"><option value="">${lang === 'ru' ? 'Все герои' : 'All heroes'}</option>${m.list.map((h) => `<option value="${esc(h.key)}">${esc(heroName(h, lang))}</option>`).join('')}</select>`;

/* ------------------------------------------------------------------ */
/* /balagan                                                           */
/* ------------------------------------------------------------------ */

export function renderBalaganHub(m, lang) {
  const t = T[lang];
  const ru = lang === 'ru';
  const free = m.list.filter((h) => h.free);
  const title = ru ? 'Балаган безумия Dota 2 — гайд: сборки, сувениры, реликвии, прокачка' : 'Midway of Madness (Dota 2) guide — builds, souvenirs, antiques, upgrades';
  const description = ru
    ? `Гайд по «Балагану безумия» (Тёмный карнавал): что брать за каждого из ${m.list.length} героев — сувениры под способности, реликвии с рецептами, примочки — и планировщик прокачки «Странного обмена». По файлам игры.`
    : `A Midway of Madness guide (The Dark Carnival): what to take on each of the ${m.list.length} heroes — souvenirs by ability, antiques with recipes, augments — and a planner for the Strange Exchange upgrades. From the game files.`;
  const facts = [
    [m.list.length, ru ? 'героев' : 'heroes'],
    [free.length, ru ? 'бесплатных' : 'free'],
    [Object.keys(m.data.souvenirs).length, ru ? 'сувениров' : 'souvenirs'],
    [Object.keys(m.data.antiques).length, ru ? 'реликвий' : 'antiques'],
    [m.data.tree.nodes.length, ru ? 'улучшений' : 'upgrades'],
    m.totals ? [big(m.totals.n, lang), ru ? `забегов с ${dayName(m.totals.from, lang)}` : `runs since ${dayName(m.totals.from, lang)}`] : [m.data.rounds.length, ru ? 'раундов' : 'rounds'],
  ];
  const cards = [
    ['upgrades', ru ? 'Планировщик «Странного обмена»' : 'Strange Exchange planner', ru ? 'Распредели очки по 8 веткам до матча и поделись ссылкой' : 'Spend your points across the 8 branches and share the link'],
    ['souvenirs', ru ? `Все сувениры (${Object.keys(m.data.souvenirs).length})` : `Every souvenir (${Object.keys(m.data.souvenirs).length})`, ru ? 'Поиск по эффекту, фильтр по герою и способности' : 'Search by effect, filter by hero and ability'],
    ['relics', ru ? `Реликвии героя (${Object.keys(m.data.antiques).length})` : `Antiques (${Object.keys(m.data.antiques).length})`, ru ? 'Рецепты, характеристики и у кого они в наборе' : 'Recipes, stats and which heroes get them'],
    ['guide', ru ? 'Как играть' : 'How to play', ru ? 'Раунды, сложности, лавка и термины режима за 2 минуты' : 'Rounds, difficulties, the shop and the terms in 2 minutes'],
  ];
  const faq = ru ? [
    ['Что такое «Балаган безумия»?', `Кооперативный roguelike-режим Dota 2 для 4 игроков из события «Тёмный карнавал»: команда проходит ${m.data.rounds.length} раундов с боссами и в финале сражается с Кольяччи.`],
    ['Какие герои бесплатные?', `${free.map((h) => h.name).join(', ')}. Остальные открываются за шестерёнки — по 100 за героя.`],
    ['Что брать в «Балагане безумия»?', 'Сувенир под способность, которую качаешь первой, реликвии героя из его набора и примочки на эту же способность. На странице каждого героя это собрано на одном экране.'],
    ['Откуда данные?', t.src(m.build)],
  ] : [
    ['What is Midway of Madness?', `A four-player co-op roguelike mode of Dota 2's Dark Carnival event: the team goes through ${m.data.rounds.length} rounds with bosses and faces Cogliacci in the finale.`],
    ['Which heroes are free?', `${free.map((h) => h.name).join(', ')}. The others are unlocked with Cogs, 100 per hero.`],
    ['What should I take?', 'The souvenir for the ability you level first, your hero\'s antiques and augments for that ability. Each hero page puts it on one screen.'],
    ['Where does the data come from?', t.src(m.build)],
  ];
  const rate = (h) => heroRate(m, h);
  const heroes = [...m.list].sort((a, b) => heroName(a, lang).localeCompare(heroName(b, lang), lang)).map((h, i) => {
    const r = rate(h);
    return `<a class="bz-hero" href="${heroHref(h, lang)}" data-n="${esc(h.find)}" data-f="${h.free ? 'free ' : ''}${h.melee ? 'melee' : 'ranged'}" data-i="${i}" data-wr="${r ? r.wr.toFixed(4) : ''}"><span class="art"><img src="/heroes/${esc(h.key)}.webp" alt="" width="256" height="144" loading="lazy" decoding="async" />${h.free ? `<em class="fr">${esc(t.free)}</em>` : ''}${r ? `<em class="wr${r.cls}" title="${esc(ru ? `${num(r.n, lang)} забегов за сутки` : `${num(r.n, lang)} runs in the last day`)}">${Math.round(r.wr * 100)}%</em>` : ''}</span><span class="nm">${esc(heroName(h, lang))}</span><span class="sub${h.free ? ' free' : ''}">${esc(h.free ? (h.melee ? t.melee : t.ranged) : t.cogs(h.cost))}${h.chapter2 ? ` · ${esc(t.ch2)}` : ''}</span></a>`;
  }).join('');
  // the five heroes that win most right now (enough runs only)
  const best = m.list.map((h) => [h, rate(h)]).filter(([, r]) => r).sort((a, b) => b[1].wr - a[1].wr).slice(0, 5);
  const collage = (best.length >= 3 ? best.map(([h]) => h) : free).slice(0, 3);
  const bestHtml = best.length >= 3 ? `<section class="bz-best"><h2>${esc(ru ? 'Чаще всех побеждают сейчас' : 'Winning most right now')}</h2><ol class="bz-podium">${best.map(([h, r], i) => `<li><a href="${heroHref(h, lang)}"><b class="pl">${i + 1}</b><img src="/heroes/${esc(h.key)}.webp" alt="" width="256" height="144" loading="lazy" decoding="async" /><span class="nm">${esc(heroName(h, lang))}</span><span class="wr">${Math.round(r.wr * 100)}%<small>${esc(ru ? 'побед за сутки' : 'wins, last day')}</small></span></a></li>`).join('')}</ol></section>` : '';
  const chips = [['', ru ? 'Все' : 'All'], ['free', ru ? 'Бесплатные' : 'Free'], ['melee', ru ? 'Ближние' : 'Melee'], ['ranged', ru ? 'Дальние' : 'Ranged']];
  const body = `<main class="wrap wide">
<div class="hero bz-banner bz-banner-hub">
<div class="bz-banner-tx">
<p class="eyebrow">${esc(t.act)}</p>
<h1>${esc(ru ? 'Балаган безумия: гайд по героям, сувенирам и прокачке' : 'Midway of Madness: heroes, souvenirs and upgrades')}</h1>
<p class="lead">${esc(ru ? 'Выбери героя — и на одном экране увидишь, какие сувениры брать под каждую способность, какие реликвии собирать и из чего, и какие примочки сильнее всего. Плюс планировщик прокачки перед матчем.' : 'Pick a hero to see, on one screen, which souvenir to take for each ability, which antiques to build and from what, and which augments matter most. Plus a planner for the pre-match upgrades.')}</p>
<div class="bz-cta"><a class="btn" href="#heroes">${esc(ru ? 'Выбрать героя' : 'Pick a hero')}</a><a class="btn ghost" href="${pageUrl(`${BALAGAN}/upgrades`, lang)}">${esc(ru ? 'Планировщик прокачки' : 'Upgrade planner')}</a></div>
</div>
<div class="bz-collage" aria-hidden="true">${collage.map((h) => `<img src="/heroes/${esc(h.key)}.webp" alt="" width="256" height="144" decoding="async" />`).join('')}</div>
<div class="bz-facts">${facts.map(([n, l]) => `<div><b>${esc(String(n))}</b><span>${esc(l)}</span></div>`).join('')}</div>
</div>
${bestHtml}
${dotaCta(null, lang)}
<section id="heroes">
<h2>${esc(ru ? 'Кем играешь?' : 'Who are you playing?')}</h2>
<div class="bz-find" data-only="heroes"><input type="search" placeholder="${esc(ru ? 'Найти героя' : 'Find a hero')}" aria-label="${esc(ru ? 'Найти героя' : 'Find a hero')}" autocomplete="off" /><div class="bz-chips" role="group" aria-label="${esc(ru ? 'Фильтр' : 'Filter')}">${chips.map(([v, l], i) => `<button type="button" data-v="${v}" aria-pressed="${i ? 'false' : 'true'}">${esc(l)}</button>`).join('')}</div>${best.length >= 3 ? `<select aria-label="${esc(ru ? 'Порядок' : 'Order')}"><option value="az">${esc(ru ? 'По алфавиту' : 'A–Z')}</option><option value="wr">${esc(ru ? 'По доле побед' : 'By win rate')}</option></select>` : ''}</div>
<div class="bz-heroes">${heroes}</div>
</section>
<section>
<h2>${esc(ru ? 'Ещё в гайде' : 'More in the guide')}</h2>
<div class="bz-cards">${cards.map(([s, b, d]) => `<a href="${pageUrl(`${BALAGAN}/${s}`, lang)}" class="k-${s}"><i aria-hidden="true">${CARD_ICON[s]}</i><b>${esc(b)}</b><span>${esc(d)}</span></a>`).join('')}</div>
</section>
${faqHtml(lang, faq)}
<p class="bz-src">${esc(t.src(m.build))}</p>
${tabs(lang, BALAGAN)}
${BG_FX}
</main>`;
  // the hero search: by English and Russian name
  // the hero search (English and Russian name), the filter chips and the order
  const script = `<script>(function(){var f=document.querySelector('.bz-find'),q=f.querySelector('input'),s=f.querySelector('select'),g=document.querySelector('.bz-heroes'),c=[].slice.call(g.children),v='';
function run(){var t=q.value.trim().toLowerCase();c.forEach(function(a){a.hidden=(!!t&&a.getAttribute('data-n').indexOf(t)<0)||(!!v&&(' '+a.getAttribute('data-f')+' ').indexOf(' '+v+' ')<0);});}
q.addEventListener('input',run);[].forEach.call(f.querySelectorAll('.bz-chips button'),function(b){b.addEventListener('click',function(){v=b.getAttribute('data-v');[].forEach.call(f.querySelectorAll('.bz-chips button'),function(x){x.setAttribute('aria-pressed',x===b?'true':'false');});run();});});
if(s)s.addEventListener('change',function(){var w=s.value==='wr';c.slice().sort(function(a,b){return w?(+b.getAttribute('data-wr')||0)-(+a.getAttribute('data-wr')||0)||a.getAttribute('data-i')-b.getAttribute('data-i'):a.getAttribute('data-i')-b.getAttribute('data-i');}).forEach(function(a){g.appendChild(a);});});
document.documentElement.classList.add('bz-js');})();</script>`;
  return frame({ lang, slug: BALAGAN, section: null, title: `${title} | LastPick`, description, body, extraHead: HEAD, script, ld: [pageLd(lang, BALAGAN, title, description), crumbsLd(lang, [[t.mode, BALAGAN]]), faqLd(faq)] });
}

/* ------------------------------------------------------------------ */
/* /balagan/<hero>                                                    */
/* ------------------------------------------------------------------ */

/**
 * From the event to the rest of the site: most visitors come from search for
 * the event, and the event ends — the same hero in regular Dota (its counters
 * and build), the draft and the match analysis. h = null: the hub's version.
 */
function dotaCta(h, lang) {
  const ru = lang === 'ru';
  const name = h ? heroName(h, lang) : '';
  const links = h ? [
    [pageUrl(`heroes/${h.slug}`, lang), ru ? `${name}: контрпики и сборка` : `${name}: counters and build`, ''],
    ...(h.id != null ? [[appLink(`/?enemy=${h.id}`, lang), ru ? `Кем контрить ${name}` : `Who counters ${name}`, ' ghost']] : []),
    [pageUrl('match-analysis', lang), ru ? 'Разобрать свой матч' : 'Analyze your match', ' ghost'],
  ] : [
    [appLink('/', lang), ru ? 'Подобрать контрпик' : 'Find a counter pick', ''],
    [pageUrl('heroes', lang), ru ? 'Мета и винрейт героев' : 'Meta and hero win rates', ' ghost'],
    [pageUrl('match-analysis', lang), ru ? 'Разобрать свой матч' : 'Analyze your match', ' ghost'],
  ];
  const title = h ? (ru ? `${name} в обычной Dota 2` : `${name} in regular Dota 2`) : (ru ? 'Не только Балаган' : 'Not just this event');
  const text = h
    ? (ru ? 'Тот же герой в рейтинге: кто его контрит, что собирать против конкретных врагов и какой у него винрейт на вашем ранге. Обновляется каждый день.' : 'The same hero in ranked: its counters, what to build against the enemy draft and its win rate at your rank. Updated daily.')
    : (ru ? 'LastPick помогает и в обычной Dota 2: контрпики под драфт врага, мета и винрейт героев по рангам, разбор ваших матчей. Бесплатно и без регистрации.' : 'LastPick helps in regular Dota 2 too: counter picks for the enemy draft, the meta and hero win rates by rank, and an analysis of your matches. Free, no sign-up.');
  return `<section class="bz-plancta bz-dota">
<div><h2>${esc(title)}</h2>
<p>${esc(text)}</p></div>
<div class="bz-dota-go">${links.map(([href, label, cls]) => `<a class="btn${cls}" href="${esc(href)}">${esc(label)}</a>`).join('')}</div>
</section>`;
}

export function renderBalaganHero(m, key, lang) {
  const h = m.hero.get(key);
  const t = T[lang];
  const ru = lang === 'ru';
  const slug = `${BALAGAN}/${h.slug}`;
  const D = m.data;
  const withSouv = h.abilities.filter((a) => h.byAbility[a]?.length);
  const ownOther = h.souvenirs.filter((s) => !m.abilOf[s] || m.abilOf[s].hero !== h.key);
  const relics = [...h.antiques].sort((a, b) => (D.antiques[b].cost ?? 0) - (D.antiques[a].cost ?? 0));
  const abilNames = withSouv.map((a) => D.abilities[a].name);
  const title = ru ? `${heroFull(h, lang)} в Балагане безумия — сборка, сувениры, реликвии` : `${h.name} in Midway of Madness — build, souvenirs, antiques`;
  const description = ru
    ? `Что брать за ${h.name} в «Балагане безумия»: сувениры под ${abilNames.slice(0, 3).join(', ')}, ${relics.length} реликвий с рецептами (${relics.slice(0, 3).map((r) => D.antiques[r].name).join(', ')}…), предметы из лавки и примочки. ${h.free ? 'Герой бесплатный.' : `Открывается за ${h.cost} шестерёнок.`}`
    : `What to take on ${h.name} in Midway of Madness: souvenirs for ${abilNames.slice(0, 3).join(', ')}, ${relics.length} antiques with recipes (${relics.slice(0, 3).map((r) => D.antiques[r].name).join(', ')}…), shop items and augments. ${h.free ? 'The hero is free.' : `Unlocked for ${h.cost} Cogs.`}`;

  const R = t.rarity;
  const st = h.st;
  const pct = (x) => `${Math.round(x * 100)}%`;
  const step = (n, label) => `<div class="bz-step"><i>${n}</i>${esc(label)}</div>`;
  // the builds, best first: by win rate where there are enough runs, then by how often they are picked
  const order = [...withSouv].sort((x, y) => (x === st.top ? -1 : y === st.top ? 1 : 0) || ((st.builds[y].rate.n >= MIN_RUNS ? st.builds[y].rate.wr : -1) - (st.builds[x].rate.n >= MIN_RUNS ? st.builds[x].rate.wr : -1)) || st.builds[y].rate.n - st.builds[x].rate.n);
  // an item or relic with something to show opens a card (CARD_JS); its content waits in a <template> at the end of the page
  const cards = new Set();
  // a souvenir opens as the same card (its link to the souvenirs page stays for no JS and for search engines)
  const souvCards = new Set();
  const souvCard = (k) => (m.data.souvenirs[k] ? (souvCards.add(k), ` data-card="${esc(souvCardId(k))}" aria-haspopup="dialog"`) : '');
  const hasCard = (k) => { const r = D.antiques[k] ?? D.items[k]; return !!(r && (r.stats?.length || r.en?.length || r.variants?.length)); };
  const tile = (k, it, note) => {
    const inner = `${D.antiques[k] ? relicIcon(m, k, 40) : itemIcon(it, 40)}<span><b>${esc(it?.name ?? keyName(k))}</b>${note}</span>`;
    if (!hasCard(k)) return `<div class="bz-buy">${inner}</div>`;
    cards.add(k);
    return `<button type="button" class="bz-buy" data-card="${esc(cardId(k))}" aria-haspopup="dialog">${inner}</button>`;
  };
  const itemTile = (x) => {
    const it = m.itemInfo(x.k);
    const note = x.pct != null ? `<small class="pct" title="${esc(x.byWin ? (ru ? 'доля победителей с этим предметом в конце забега' : 'share of winners holding it at the end of the run') : (ru ? 'доля забегов сборки с этим предметом в конце' : 'share of the build\'s runs ending with it'))}">${esc(pct(x.pct))}</small>` : it?.cost ? `<small class="gold">${esc(num(it.cost, lang))}</small>` : '';
    return tile(x.k, it, note);
  };
  const levelGrid = (a) => {
    const slots = st.builds[a].slots;
    if (st.builds[a].n < 10 || slots.length < 6) return '';
    const rows = h.abilities.filter((x) => slots.includes(x));
    return `<div class="bz-lvl" style="--cols:${slots.length}">${rows.map((x) => `<div class="row">${abilIcon(m, x, 24)}${slots.map((sl, i) => `<span${sl === x ? ' class="on"' : ''}>${sl === x ? i + 1 : ''}</span>`).join('')}</div>`).join('')}</div>`;
  };
  const panels = order.map((a) => {
    const ab = D.abilities[a];
    const B = st.builds[a];
    const rows = D.augments[a] ?? [];
    const forA = h.forAbility?.[a] ?? h.byAbility[a];
    const souv = `<p class="dim bz-tk">${esc(ru ? `Усиливают ${ab.name} — её эта сборка качает первой.` : `They power up ${ab.name}, the ability this build maxes first.`)}</p>${forA.map((s, i) => `<div class="bz-souv">${souvIcon(m, s, 48)}<div><b>${esc(D.souvenirs[s].name)}</b><small class="dim">${esc(i ? (ru ? `тоже про ${ab.name}` : `also for ${ab.name}`) : (ru ? `сборка через ${ab.name}` : `build around ${ab.name}`))}</small>${blocksHtml(m.text(s, lang), lang)}</div></div>`).join('')}`;
    // shared souvenirs that suit the build (by what its runs end with), not those the replays already list below
    const KIND = ru ? { atk: 'на атаку', spell: 'на способности', tank: 'на живучесть', sup: 'на союзников' } : { atk: 'attack', spell: 'abilities', tank: 'survival', sup: 'allies' };
    const shared = sharedFor(m, h, B.style ?? h.styles?.share ?? {}, B.takes?.list?.map((x) => x.k) ?? []);
    const sharedHtml = shared.length ? `<p class="dim bz-tk">${esc(ru ? 'Если своих не выпало, из общих (их предлагают всем героям) подойдут:' : 'If yours don\'t come up, of the shared ones (offered to every hero) these suit it:')}</p><div class="bz-msouvs">${shared.map((x) => `<a class="bz-msouv" href="${pageUrl(`${BALAGAN}/souvenirs`, lang)}#${esc(x.k.replace(/^item_dark_carnival_relic_/, 's-'))}"${souvCard(x.k)}>${souvIcon(m, x.k, 32)}<span><b>${esc(D.souvenirs[x.k].name)}</b><small>${esc(KIND[x.kind] ?? '')}</small></span></a>`).join('')}</div>` : '';
    // what runs that took this souvenir first took after it (the replays' metadata); without enough of them, the souvenirs that suit the build
    const tk = B.takes;
    const souvLink = (s, note) => `<a class="bz-msouv" href="${pageUrl(`${BALAGAN}/souvenirs`, lang)}#${esc(s.replace(/^item_dark_carnival_relic_/, 's-'))}"${souvCard(s)}>${souvIcon(m, s, 32)}<span><b>${esc(D.souvenirs[s]?.name ?? s)}</b><small>${note}</small></span></a>`;
    const takes = tk ? (tk.list.length
      ? `<p class="dim bz-tk">${esc(ru ? `После ${D.souvenirs[h.byAbility[a][0]].name} чаще всего добирают эти, и с ними побеждают не реже:` : `After ${D.souvenirs[h.byAbility[a][0]].name}, runs most often add these, and win with them no less:`)}</p><div class="bz-msouvs">${tk.list.map((x) => souvLink(x.k, `${esc(ru ? 'берут' : 'taken')} <b>${esc(pct(x.pct))}</b> · <span class="${x.wr >= tk.wins / tk.runs + 0.02 ? 'up' : x.wr <= tk.wins / tk.runs - 0.02 ? 'down' : ''}">${esc(ru ? 'побед' : 'wins')} ${esc(pct(x.wr))}</span>`)).join('')}</div>`
      : `<p class="dim bz-tk">${esc(ru ? `К ${D.souvenirs[h.byAbility[a][0]].name} нет сувенира, который стоит брать: другие после него берут редко или с ними проигрывают чаще.` : `No souvenir is worth adding to ${D.souvenirs[h.byAbility[a][0]].name}: runs rarely take one after it, or lose more with it.`)}</p>`) : '';
    const more = tk ? '' : B.more.filter((s) => !(h.forAbility?.[a] ?? []).includes(s)).map((s) => { const on = m.abilOf[s]; return `<a class="bz-msouv" href="${pageUrl(`${BALAGAN}/souvenirs`, lang)}#${esc(s.replace(/^item_dark_carnival_relic_/, 's-'))}"${souvCard(s)}>${souvIcon(m, s, 32)}<span><b>${esc(D.souvenirs[s]?.name ?? s)}</b><small>${esc(on ? D.abilities[on.ability].name : (ru ? 'сувенир героя' : 'hero souvenir'))}</small></span></a>`; }).join('');
    const augs = rows.length
      ? `<table class="bz-aug mini"><thead><tr><th scope="col">${esc(ru ? 'Что усиливает' : 'Bonus')}</th>${R.map((r, j) => `<th scope="col" class="r${j}">${esc(r)}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr><td>${esc(m.label(row, lang))}</td>${row.by.map((v, j) => `<td class="r${j}">${esc(augValue(row, v))}</td>`).join('')}</tr>`).join('')}</tbody></table>`
      : `<p class="dim">${esc(ru ? 'Примочек на эту способность нет.' : 'No augments for this ability.')}</p>`;
    // the substitutes are other ways to spend the gold: not a part of a main item (Dragon Lance of Hydra's Breath) nor made from one (Treads of Ermacor from Power Treads)
    const main = B.items.slice(0, 6);
    const near = new Set(main.flatMap((x) => [...partsOf(D, x.k)]));
    const alt = B.items.slice(6).filter((x) => !near.has(x.k) && !main.some((y) => partsOf(D, x.k).has(y.k))).slice(0, 3);
    const lvl = levelGrid(a);
    const ord = B.orders[0] && B.n >= 10 ? `<p class="bz-ord">${B.orders[0].o.map((x) => `${abilIcon(m, x, 24)}<span>${esc(D.abilities[x]?.name ?? x)}</span>`).join('<i>›</i>')}</p>` : '';
    let n = 0;
    return `<section class="bz-panel" id="b-${esc(a)}" role="tabpanel" aria-labelledby="t-${esc(a)}">
<div class="bz-pgrid">
<div class="bz-pcol">
${step(++n, ru ? 'Сувениры под эту сборку' : 'Souvenirs for this build')}${souv}${sharedHtml}
${takes ? `${step(++n, ru ? 'Если выпадут — бери' : 'If they come up, take')}${takes}` : more ? `${step(++n, ru ? 'Ещё сувениры к сборке' : 'More souvenirs for the build')}<p class="dim bz-tk">${esc(ru ? 'К этой сборке подходят по способностям:' : 'These suit the build\'s abilities:')}</p><div class="bz-msouvs">${more}</div>` : ''}
${ord || lvl ? `${step(++n, ru ? 'Прокачка способностей' : 'Skill order')}${ord}${lvl}` : ''}
</div>
<div class="bz-pcol">
${step(++n, ru ? 'Что покупать' : 'What to buy')}<div class="bz-shop six">${main.map(itemTile).join('')}</div>
${alt.length ? `<div class="bz-sub">${esc(ru ? 'Если этих нет в лавке — замены:' : 'If the shop lacks those, instead:')}</div><div class="bz-shop six alt">${alt.map(itemTile).join('')}</div>` : ''}
${step(++n, ru ? `Примочки на ${ab.name}` : `Augments for ${ab.name}`)}<div class="bz-augwrap">${augs}</div>
</div>
</div>
</section>`;
  }).join('\n');
  const statLine = (a) => {
    const B = st.builds[a].rate;
    // a win rate on every build that has runs (paler under MIN_RUNS); counts only at the top of the page
    if (st.souvOnly && B.n < MIN_RUNS) {
      // the hero's own win rate (the last day's, else the sample's) and why the build has none
      const r = heroRate(m, h);
      const wr = r ? r.wr : st.wins / st.runs;
      return `<span class="wr thin" title="${esc(ru ? 'общий процент побед героя' : "the hero's win rate")}">${esc(ru ? 'герой: побед' : 'hero wins')} <b>${esc(pct(wr))}</b></span><span class="pk">${esc(ru ? 'сборку видно только по сувениру' : 'build seen only by its souvenir')}</span>`;
    }
    // a handful of runs is one or two players: no numbers at all, not a "0% won, 0% picked"
    if (B.n < FEW_RUNS) return '';
    if (B.n) return `<span class="wr${B.n < MIN_RUNS ? ' thin' : ''}">${esc(ru ? 'побед' : 'wins')} <b>${esc(pct(B.wr))}</b></span><span class="pk">${esc(ru ? 'берут' : 'picked')} ${esc(pct(B.pick))}</span>`;
    return `<span class="pk">${esc(st.sampled ? (ru ? 'нет забегов' : 'no runs') : (ru ? 'нет статистики' : 'no stats yet'))}</span>`;
  };
  const picker = `<div class="bz-pick bz-souvpick" role="tablist" aria-label="${esc(ru ? 'Сувениры героя' : 'Hero souvenirs')}">${order.map((a, i) => { const s = h.byAbility[a][0]; return `<button type="button" role="tab" id="t-${esc(a)}" aria-controls="b-${esc(a)}" aria-selected="${i ? 'false' : 'true'}">${a === st.top ? `<em class="top">TOP</em>` : ''}${souvIcon(m, s, 48)}<span class="tx"><b>${esc(D.souvenirs[s].name)}</b><small>${esc(D.abilities[a].name)}</small><span class="st">${statLine(a)}</span></span></button>`; }).join('')}</div>`;

  const shopKeys = [...h.items].sort((x, y) => ((D.items[y] ?? D.antiques[y])?.cost ?? 0) - ((D.items[x] ?? D.antiques[x])?.cost ?? 0));
  const shop = shopKeys.map((k) => { const it = D.items[k] ?? D.antiques[k]; return tile(k, it, it?.cost ? `<small class="gold">${esc(num(it.cost, lang))}</small>` : ''); }).join('');
  // one size for every antique: the icon, the name, the price and the bonuses; a click opens the recipe and the effect, the whole row wide
  const relicTile = (k) => {
    const r = D.antiques[k];
    const tx = m.text(k, lang);
    // the card shows the first RELIC_STATS bonuses (one long list would stretch the whole row); all of them on a click
    const stats = clampStats(statsSpan(r, lang), r.stats?.length ?? 0, lang);
    // the footer shows what it is made of (the first recipe), so the card reads without opening it
    const parts = (r.variants?.[0] ?? []).map((c) => { const it = D.items[c] ?? D.antiques[c]; return it ? `<span class="pt" title="${esc(it.name)}">${D.antiques[c] ? relicIcon(m, c, 24) : itemIcon(it, 24)}</span>` : ''; }).join('<i aria-hidden="true">+</i>');
    return `<details class="bz-relic" id="${esc(k.replace(/^item_(dc_)?/, 'r-'))}"><summary><span class="hd">${relicIcon(m, k, 48)}<span class="nm"><b>${esc(r.name)}</b>${r.cost ? `<small class="gold">${esc(num(r.cost, lang))} ${esc(t.gold)}</small>` : ''}</span><i class="chev" aria-hidden="true"></i></span>${stats}<span class="more">${parts ? `<span class="parts" aria-hidden="true">${parts}</span>` : ''}<span class="go">${esc(ru ? 'Рецепт и эффект' : 'Recipe and effect')}</span></span></summary><div class="bz-relic-body"><div><div class="bz-sub">${esc(ru ? 'Рецепт' : 'Recipe')}</div>${recipeHtml(m, k, lang)}</div>${tx.blocks.length ? `<div><div class="bz-sub">${esc(ru ? 'Эффект' : 'Effect')}</div>${blocksHtml(tx, lang)}</div>` : ''}</div></details>`;
  };
  const augs = h.abilities.map((a) => augTable(m, a, lang)).filter(Boolean).join('\n');
  const others = m.list.filter((x) => x.key !== h.key).map((x) => `<a href="${heroHref(x, lang)}"><img src="/heroes/${esc(x.key)}.webp" alt="" width="256" height="144" loading="lazy" decoding="async" /><span>${esc(heroName(x, lang))}</span></a>`).join('');
  const unlock = h.free ? `<span class="bz-chip free">${esc(t.free)}</span>` : `<span class="bz-chip cogs">${esc(t.cogs(h.cost))}</span>`;

  const faq = ru ? [
    [`Какие сувениры брать за ${h.name}?`, withSouv.map((a) => `под ${D.abilities[a].name} — ${h.byAbility[a].map((s) => D.souvenirs[s].name).join(', ')}`).join('; ') + '.'],
    [`Какие реликвии может собрать ${h.name}?`, `${relics.map((r) => D.antiques[r].name).join(', ')}. Лавка предлагает только реликвии из набора героя.`],
    [`Как открыть ${h.name} в «Балагане безумия»?`, h.free ? 'Герой доступен бесплатно.' : `За ${h.cost} шестерёнок — их дают за звёзды раундов и победы над Кольяччи.${h.chapter2 ? ' Герой появился со второй главой второго акта.' : ''}`],
  ] : [
    [`Which souvenirs should ${h.name} take?`, withSouv.map((a) => `for ${D.abilities[a].name}: ${h.byAbility[a].map((s) => D.souvenirs[s].name).join(', ')}`).join('; ') + '.'],
    [`Which antiques can ${h.name} build?`, `${relics.map((r) => D.antiques[r].name).join(', ')}. The shop only offers antiques from the hero's set.`],
    [`How do I unlock ${h.name}?`, h.free ? 'The hero is free.' : `For ${h.cost} Cogs, earned with round stars and wins over Cogliacci.${h.chapter2 ? ' The hero arrived with chapter 2 of Act II.' : ''}`],
  ];

  const body = `<main class="wrap wide">
<div class="hero bz-banner bz-head" style="--art:url('/heroes/${esc(h.key)}.webp')">
<div class="bz-por"><span class="bz-hat" aria-hidden="true"></span><img src="/heroes/${esc(h.key)}.webp" alt="${esc(h.name)}" width="256" height="144" fetchpriority="high" decoding="async" /></div>
<div class="bz-banner-tx">
<p class="eyebrow">${esc(t.mode)}</p>
<h1>${esc(ru ? `${h.name} в Балагане безумия: сборка и что покупать` : `${h.name} in Midway of Madness: build and what to buy`)}</h1>
<div class="bz-top">${unlock}${h.chapter2 ? `<span class="bz-chip new">${esc(t.ch2)}</span>` : ''}<span class="bz-chip">${esc(h.melee ? t.melee : t.ranged)}</span>${heroWr(m, h, lang)}</div>
<nav class="bz-jump" aria-label="${esc(ru ? 'На странице' : 'On this page')}"><a href="#build">${esc(ru ? 'Сборка' : 'Build')}</a><a href="#relics">${esc(ru ? 'Реликвии' : 'Antiques')}</a>${augs ? `<a href="#augments">${esc(ru ? 'Примочки' : 'Augments')}</a>` : ''}<a href="#souvenirs">${esc(ru ? 'Сувениры' : 'Souvenirs')}</a></nav>
</div>
</div>
${miniPlan(m, h, lang)}
<section id="build" class="bz-buildsec">
<h2>${esc(ru ? 'Выбери сувенир — под него сборка' : 'Pick a souvenir — the build follows')}</h2>
<p class="dim">${esc(st.souvOnly ? (ru ? `Сувенир усиливает одну способность. ${h.name} качает сферы, а не заклинания, поэтому у сборок показан общий процент побед героя.` : `A souvenir boosts one ability. ${h.name} levels his orbs, not his spells, so the builds show the hero's own win rate.`) : st.bySouv || st.sampled ? (ru ? `Сувенир усиливает одну способность — ту, что качают первой. TOP — сборка с самой большой долей побед.` : `A souvenir boosts one ability, the one maxed first. TOP is the build with the highest win rate.`) : (ru ? 'Сувенир усиливает одну способность — ту, что качают первой.' : 'A souvenir boosts one ability, the one maxed first.'))}</p>
${picker}
${panels}
</section>
<section id="relics">
<h2>${esc(ru ? `Реликвии героя (${relics.length})` : `Antiques (${relics.length})`)}</h2>
<p class="dim">${esc(ru ? 'Лавка предлагает только реликвии из набора героя: купи готовую или собери из предметов по рецепту. Нажми на реликвию — откроются рецепт и эффект.' : 'The shop only offers antiques from the hero\'s set: buy one ready or build it from items. Open one for its recipe and effect.')}</p>
<div class="bz-relics">${relics.map(relicTile).join('')}</div>
<details class="bz-more"><summary>${esc(ru ? `Все предметы лавки героя (${h.items.length})` : `Every item in the hero's shop (${h.items.length})`)}</summary><div class="bz-shop">${shop}</div></details>
</section>
${augs ? `<section id="augments"><h2>${esc(ru ? 'Все примочки по способностям' : 'All augments by ability')}</h2><p class="dim">${esc(ru ? 'Сколько добавляет примочка каждой редкости. Чем выше редкость, тем реже она выпадает.' : 'What an augment of each rarity adds. The higher the rarity, the rarer it is.')}</p><details class="bz-more"><summary>${esc(ru ? 'Показать таблицы' : 'Show the tables')}</summary>${augs}</details></section>` : ''}
<section id="souvenirs">
<h2>${esc(ru ? `Другие сувениры ${h.name} (${ownOther.length})` : `Other ${h.name} souvenirs (${ownOther.length})`)}</h2>
<p class="dim">${esc(ru ? 'Не привязаны к способности: их тоже предлагают в забеге.' : 'Not tied to an ability; they come up in a run too.')}</p>
<details class="bz-more"><summary>${esc(ru ? 'Показать сувениры героя' : 'Show the hero\'s souvenirs')}</summary><div class="bz-list">${ownOther.map((s) => souvenirCard(m, s, lang)).join('')}</div></details>
<details class="bz-more"><summary>${esc(ru ? `Общие сувениры (${h.flex.length})` : `Shared souvenirs (${h.flex.length})`)}</summary><div class="bz-list">${h.flex.map((s) => souvenirCard(m, s, lang)).join('')}</div></details>
</section>
<section class="bz-plancta">
<div><h2>${esc(ru ? 'Прокачка перед матчем' : 'Before the match')}</h2>
<p>${esc(ru ? '«Странный обмен» — общее для всех героев дерево улучшений за шестерёнки: 8 веток, 64 узла. Спланируй его в планировщике и сохрани ссылку.' : 'The Strange Exchange is one upgrade tree for every hero, bought with Cogs: 8 branches, 64 nodes. Plan it and keep the link.')}</p></div>
<a class="btn" href="${pageUrl(`${BALAGAN}/upgrades`, lang)}">${esc(ru ? 'Открыть планировщик' : 'Open the planner')}</a>
</section>
${dotaCta(h, lang)}
${faqHtml(lang, faq)}
<section><h2>${esc(ru ? 'Другие герои' : 'Other heroes')}</h2><div class="bz-others">${others}</div></section>
<p class="bz-src">${esc(t.src(m.build))}</p>
${m.stats ? `<p class="bz-src">${esc(statsNote(m, lang))}</p>` : ''}
${tabs(lang, BALAGAN)}
${BG_FX}
${[...cards].map((k) => `<template id="${esc(cardId(k))}">${cardHtml(m, k, lang)}</template>`).join('')}${[...souvCards].map((k) => `<template id="${esc(souvCardId(k))}">${souvenirModal(m, k, lang)}</template>`).join('')}
</main>`;
  return frame({ lang, slug, section: null, title: `${title} | LastPick`, description, body, extraHead: HEAD, script: PICK_JS + SCROLL_JS + MINI_JS + RELIC_JS, image: `${SITE}/heroes/${h.key}.webp`, imageAlt: h.name, ld: [pageLd(lang, slug, title, description), crumbsLd(lang, [[t.mode, BALAGAN], [heroName(h, lang), slug]]), faqLd(faq)] });
}

/* ------------------------------------------------------------------ */
/* /balagan/souvenirs, /balagan/relics                                */
/* ------------------------------------------------------------------ */

export function renderBalaganSouvenirs(m, lang) {
  const t = T[lang];
  const ru = lang === 'ru';
  const slug = `${BALAGAN}/souvenirs`;
  const keys = Object.keys(m.data.souvenirs).sort((a, b) => m.data.souvenirs[a].name.localeCompare(m.data.souvenirs[b].name));
  const n = keys.length;
  const title = ru ? `Все сувениры Балагана безумия (${n}) — эффекты и герои` : `Every Midway of Madness souvenir (${n}) — effects and heroes`;
  const description = ru ? `Все ${n} сувениров «Балагана безумия» с эффектами и числами из игры: какие усиливают способности героев, какие выпадают всем. Поиск по эффекту и фильтр по герою.` : `All ${n} Midway of Madness souvenirs with their effects and numbers from the game: which ones work on a hero's ability and which anyone can get. Search and filter by hero.`;
  const body = `<main class="wrap wide">
<div class="hero bz-banner"><p class="eyebrow">${esc(t.mode)}</p><h1>${esc(ru ? `Сувениры (${n})` : `Souvenirs (${n})`)}</h1>
<p class="lead">${esc(ru ? 'Сувенир действует до конца забега. Первый — бесплатный, на выбор из трёх, до начала забега; ещё — после боссов и в ограниченных предложениях лавки. У каждого героя свой набор: по сувениру на способность, свои и общие.' : 'A souvenir lasts for the whole run. The first one is free, a pick of three before the run; more come after the bosses and as limited offers in the shop. Each hero has a set: one for each ability, their own and shared ones.')}</p></div>
<div class="bz-find"><input type="search" placeholder="${esc(ru ? 'Поиск: название или эффект (вампиризм, барьер, крит…)' : 'Search: a name or an effect (lifesteal, barrier, crit…)')}" aria-label="${esc(ru ? 'Поиск сувенира' : 'Search souvenirs')}" autocomplete="off" />${heroSelect(m, lang)}<label class="bz-check"><input type="checkbox" /> ${esc(ru ? 'Только под способности' : 'Ability souvenirs only')}</label></div>
<p class="bz-count">${esc(ru ? 'Найдено:' : 'Found:')} <b>${n}</b></p>
<div class="bz-list">${keys.map((k) => souvenirCard(m, k, lang, { who: true })).join('')}</div>
<p class="bz-src">${esc(t.src(m.build))}</p>
${tabs(lang, 'souvenirs')}
${BG_FX}
</main>`;
  return frame({ lang, slug, section: null, title: `${title} | LastPick`, description, body, extraHead: HEAD, script: FILTER_JS, ld: [pageLd(lang, slug, title, description), crumbsLd(lang, [[t.mode, BALAGAN], [t.tabs.souvenirs, slug]])] });
}

export function renderBalaganRelics(m, lang) {
  const t = T[lang];
  const ru = lang === 'ru';
  const slug = `${BALAGAN}/relics`;
  const keys = Object.keys(m.data.antiques).sort((a, b) => (m.data.antiques[a].cost ?? 0) - (m.data.antiques[b].cost ?? 0));
  const n = keys.length;
  const title = ru ? `Все реликвии Балагана безумия (${n}): рецепты, эффекты, у каких героев` : `All Midway of Madness antiques (${n}): recipes, effects, which heroes`;
  const description = ru ? `Все ${n} реликвий «Балагана безумия»: из каких предметов собирать, сколько стоит рецепт, что дают и у каких героев они в наборе. Фильтр по герою.` : `All ${n} Midway of Madness antiques: what to build them from, the recipe cost, what they give and which heroes get them. Filter by hero.`;
  const body = `<main class="wrap wide">
<div class="hero bz-banner"><p class="eyebrow">${esc(t.mode)}</p><h1>${esc(ru ? `Все реликвии Балагана безумия (${n})` : `All Midway of Madness antiques (${n})`)}</h1>
<p class="lead">${esc(ru ? 'Реликвии — предметы события из набора героя: лавка предлагает только их. Покупай готовой или собирай по рецепту из обычных предметов и доплаты. У части реликвий несколько рецептов на выбор.' : 'Antiques are the event\'s items from a hero\'s set: the shop only offers those. Buy one ready or build it from regular items plus a fee; some have several recipes to choose from.')}</p></div>
<div class="bz-find"><input type="search" placeholder="${esc(ru ? 'Поиск по названию или эффекту' : 'Search by name or effect')}" aria-label="${esc(ru ? 'Поиск реликвии' : 'Search antiques')}" autocomplete="off" />${heroSelect(m, lang)}</div>
<p class="bz-count">${esc(ru ? 'Найдено:' : 'Found:')} <b>${n}</b></p>
<div class="bz-list">${keys.map((k) => relicCard(m, k, lang, { who: true })).join('')}</div>
<p class="bz-src">${esc(t.src(m.build))}</p>
${tabs(lang, 'relics')}
${BG_FX}
</main>`;
  return frame({ lang, slug, section: null, title: `${title} | LastPick`, description, body, extraHead: HEAD, script: FILTER_JS, ld: [pageLd(lang, slug, title, description), crumbsLd(lang, [[t.mode, BALAGAN], [t.tabs.relics, slug]])] });
}

/* ------------------------------------------------------------------ */
/* /balagan/upgrades                                                  */
/* ------------------------------------------------------------------ */

/**
 * The tree's branches: `rows` as the game shows them (Power on top, Fortune at
 * the bottom), `order` the node order of a plan link's ?u= bits (kept as it
 * was, so old links still open the same plan).
 */
function planBase(m) {
  const tr = m.data.tree;
  const N = new Map(tr.nodes.map((n) => [n.key, n]));
  const rows = [...tr.branches].sort((a, b) => N.get(a.start).y - N.get(b.start).y);
  const order = [...rows].reverse().flatMap((b) => b.nodes);
  const byEn = Object.fromEntries(rows.map((b) => [b.en, b.start]));
  return { tr, N, rows, order, byEn };
}

/**
 * How much each branch gets in a way of playing, from what the hero's runs end
 * with (heroStyles' share): a hero who ends with attack items gets more of
 * Attack, one with armor more of Survival, so no two heroes get one plan.
 * Branch → weight; the points go where spent / weight is lowest.
 */
export function styleWeights(S, st, all = false) {
  const sh = S.share;
  const top = Math.max(sh.atk, sh.spell, 0.01);
  const a = sh.atk / top, sp = sh.spell / top, t = Math.min(1, sh.tank * 2.5), u = Math.min(1, sh.sup * 2.5);
  const w = st === 'tank' ? { Survival: 1, Resources: 0.5, Power: 0.45, Attack: 0.35 * a, Spells: 0.35 * sp }
    : st === 'sup' ? { Spells: 0.3 + 0.4 * sp, Survival: 0.5, Resources: 0.6, Shop: 0.25 + 0.2 * u, Discounts: 0.2 }
    : { Attack: a, Spells: sp, Power: 0.35 + 0.15 * Math.max(a, sp), Resources: 0.25, Survival: 0.45 * t };
  return Object.fromEntries(Object.entries(w).map(([k, v]) => [k, Math.round(v * 100) / 100]).filter(([, v]) => all || v >= 0.12));
}

/**
 * Where the rest goes, once the plan's branches are full or a point is left
 * over: the most useful for this hero first — the way of playing's weight
 * where it has one, else how much the branch usually helps (REST_WEIGHTS) —
 * so the points never sit unspent while something useful can be bought.
 */
export function restWeights(S, st) {
  const own = styleWeights(S, st, true);
  return Object.fromEntries(Object.entries(REST_WEIGHTS).map(([en, base]) => [en, Math.round((0.7 * (own[en] ?? 0) + 0.3 * base) * 100) / 100]));
}

/** Where the points go once the plan's own branches are full, or when a point is left over: every branch, by how much it usually helps. */
const REST_WEIGHTS = { Power: 0.6, Resources: 0.55, Survival: 0.5, Attack: 0.45, Spells: 0.45, Fortune: 0.3, Shop: 0.3, Discounts: 0.25 };

/** Why a hero has fewer than three ways: «На Sniper играют только в урон» and where that comes from. */
function styleNote(h, lang) {
  const ru = lang === 'ru';
  const S = h.styles;
  const name = h.name;
  const W = ru ? { dmg: 'урон', tank: 'выживание', sup: 'саппорт' } : { dmg: 'damage', tank: 'survival', sup: 'support' };
  const missing = ['tank', 'sup'].filter((x) => !S.list.includes(x));
  if (!missing.length) return '';
  const src = S.by === 'runs' ? '' : (ru ? ' — по ролям героя' : ' — by the hero\'s roles');
  const has = S.list.map((x) => W[x]);
  return ru
    ? `На ${name} играют только ${has.length === 1 ? 'в урон' : `в ${has.join(' и ')}`}: ${missing.map((x) => W[x]).join(' и ')} на нём почти не собирают${src}.`
    : `${name} is played for ${has.join(' and ')} only: hardly anyone builds ${missing.map((x) => W[x]).join(' or ')} on it${src}.`;
}

/** "атака 48%, выживание 25%": what the plan is built from, in words. */
function shareText(S, lang) {
  const ru = lang === 'ru';
  const W = ru ? { atk: 'атака', spell: 'заклинания', tank: 'выживание', sup: 'поддержка' } : { atk: 'attack', spell: 'spells', tank: 'survival', sup: 'support' };
  return Object.entries(S.share).filter(([, x]) => x >= 0.05).sort((x, y) => y[1] - x[1]).map(([k, x]) => `${W[k]} ${Math.round(x * 100)}%`).join(', ');
}

/** The runs' Strange Exchange points: the usual number and the win rate by how many. */
function pointsLine(h, lang) {
  const P = h.points;
  if (!P) return '';
  const ru = lang === 'ru';
  const rng = (r) => (r.hi > 150 ? `${r.lo}+` : r.lo ? `${r.lo}–${r.hi}` : (ru ? `до ${r.hi + 1}` : `under ${r.hi + 1}`));
  const best = P.ranges.length > 1 ? Math.max(...P.ranges.map((r) => r.wr)) : -1;
  return `<p class="bz-pts">${esc(ru ? `На ${h.name} обычно вложено около ${P.median} очков.` : `${h.name} runs usually have about ${P.median} points in.`)}${P.ranges.length ? ` ${esc(ru ? 'Побед' : 'Wins')}: ${P.ranges.map((r) => `<span${r.wr === best ? ' class="best"' : ''}>${esc(rng(r))} — <b>${Math.round(r.wr * 100)}%</b></span>`).join(' · ')}` : ''} </p>`;
}

/**
 * The tree at the top of a hero page, compact and in the game's order. A way
 * to play (those the hero is played with) fills it from the hero's own runs
 * (styleWeights); every node can be clicked to make the plan one's own, and
 * what it gives is summed under the tree. The link opens the same plan in the
 * planner.
 */
function miniPlan(m, h, lang) {
  const ru = lang === 'ru';
  const P = planBase(m);
  const total = P.tr.nodes.reduce((a, n) => a + n.cost, 0);
  const S = h.styles;
  const L = ru ? { dmg: 'Урон', tank: 'Выживание', sup: 'Саппорт' } : { dmg: 'Damage', tank: 'Survival', sup: 'Support' };
  const js = {
    order: P.order,
    nodes: Object.fromEntries(P.order.map((k) => { const n = P.N.get(k); return [k, { c: n.cost, v: n.value, t: n.type }]; })),
    seq: Object.fromEntries(P.rows.map((b) => [b.start, b.nodes])),
    color: Object.fromEntries(P.rows.map((b) => [b.start, b.color])),
    types: Object.fromEntries(Object.entries(P.tr.types).map(([k, v]) => [k, { n: v[lang].name, d: v[lang].desc }])),
    presets: Object.fromEntries(S.list.map((st) => [st, Object.fromEntries(Object.entries(styleWeights(S, st)).map(([en, w]) => [P.byEn[en], w]).filter(([b]) => b))])),
    rest: Object.fromEntries(S.list.map((st) => [st, Object.fromEntries(Object.entries(restWeights(S, st)).map(([en, w]) => [P.byEn[en], w]).filter(([b]) => b))])),
    lang,
    url: pageUrl(`${BALAGAN}/upgrades`, lang),
    text: ru ? { spent: ['потрачено', 'из', 'осталось'], none: 'Ничего не выбрано', all: 'куплено всё дерево', dear: 'не на что: каждый следующий узел дороже' } : { spent: ['spent', 'of', 'left'], none: 'Nothing picked', all: 'the whole tree is bought', dear: 'nothing to spend on: every next node costs more' },
  };
  const tree = P.rows.map((b) => `<div class="tr" data-b="${esc(b.start)}" style="--c:${esc(b.color)}"><span class="nm">${esc(ru ? b.ru : b.en)}</span><span class="ln">${b.nodes.map((k) => {
    const n = P.N.get(k);
    return `<button type="button" class="n${n.size > 5 ? ' big' : ''}" data-k="${esc(k)}" title="${esc(`${P.tr.types[n.type][lang].name}: ${n[lang]} (${n.cost})`)}" aria-pressed="false">${n.cost}</button>`;
  }).join('')}</span><b class="cnt"></b></div>`).join('');
  const note = styleNote(h, lang);
  const from = S.by === 'runs'
    ? (ru ? `Заготовки — по предметам, с которыми ${h.name} заканчивает забеги: ${shareText(S, lang)}. Нажимай на узлы, чтобы собрать свой план.` : `The starting plans follow the items ${h.name} ends runs with: ${shareText(S, lang)}. Click the nodes to make it yours.`)
    : (ru ? `Заготовки — по ролям ${h.name}. Нажимай на узлы, чтобы собрать свой план.` : `The starting plans follow ${h.name}'s roles. Click the nodes to make it yours.`);
  return `<div class="bz-mini" data-total="${total}">
<div class="bz-mini-side"><b class="ttl">${esc(ru ? 'Странный обмен' : 'Strange Exchange')}</b><small class="dim">${esc(ru ? `Прокачка перед матчем под ${h.name}` : `Upgrades before the match for ${h.name}`)}</small>
<span class="lbl">${esc(ru ? 'Заготовка' : 'Start from')}</span>
<span class="seg" role="radiogroup" aria-label="${esc(ru ? 'Заготовка' : 'Start from')}">${S.list.map((st, i) => `<button type="button" role="radio" data-p="${st}" aria-checked="${i ? 'false' : 'true'}">${esc(L[st])}</button>`).join('')}</span>
${note ? `<p class="note">${esc(note)}</p>` : ''}
<p class="note">${esc(from)}</p>
${pointsLine(h, lang)}
<label>${esc(ru ? 'Мои очки' : 'My points')} <input type="number" class="have" min="0" max="${total}" inputmode="numeric" value="${h.points ? Math.min(total, h.points.median) : 8}" /> <span class="spent"></span></label>
<a class="open" href="${pageUrl(`${BALAGAN}/upgrades`, lang)}">${esc(ru ? 'Открыть в планировщике →' : 'Open in the planner →')}</a></div>
<div class="bz-mini-main"><div class="bz-tree" aria-live="polite">${tree}</div>
<div class="bz-msum-wrap"><b class="bz-sub">${esc(ru ? 'Что даёт план' : 'What the plan gives')}</b><ul class="bz-msum"></ul></div></div>
<script type="application/json" class="bz-mini-data">${JSON.stringify(js).replace(/</g, '\\u003c').replace(/\{(?=[a-z])/g, '\\u007b')}</script></div>`;
}

/**
 * The mini planner: a starting plan spends the points where a branch has had
 * the least for its weight; a click on a node buys it (and the ones before it
 * in its branch) or removes it (and the ones after); the sums of the plan
 * under the tree; the link opens the same plan.
 */
const MINI_JS = `<script>(function(){var w=document.querySelector('.bz-mini');if(!w)return;var D=JSON.parse(w.querySelector('.bz-mini-data').textContent),have=w.querySelector('.have'),open=w.querySelector('.open'),sp=w.querySelector('.spent'),sum=w.querySelector('.bz-msum'),p=Object.keys(D.presets)[0],on={},br={};
Object.keys(D.seq).forEach(function(b){D.seq[b].forEach(function(k,i){br[k]={b:b,i:i};});});
try{var hv=localStorage.getItem('lp.bz.have');if(hv)have.value=hv;}catch(e){}
function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;');}
function pl(t,n){return t.replace(/\\{([a-z_]+), plural, ((?:[^{}]*\\{[^{}]*\\})+)\\}/g,function(m,k,f){var o={},r=/(=?\\w+)\\{([^{}]*)\\}/g,x;while((x=r.exec(f)))o[x[1]]=x[2];if(o['='+n]!==undefined)return o['='+n];var c=new Intl.PluralRules(D.lang).select(n);return o[c]!==undefined?o[c]:(o.other||'');}).replace(/\\{s:instance_amount\\}/g,String(Math.round(n*100)/100)).replace(/\\{[a-z]:[a-z_]+\\}/g,'').trim();}
function enc(){var b=[],i;for(i=0;i<D.order.length;i+=6){var v=0,j;for(j=0;j<6;j++)if(on[D.order[i+j]])v|=1<<j;b.push('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[v]);}return b.join('').replace(/A+$/,'');}
function cap(){return Math.max(0,parseInt(have.value,10)||0);}
function grow(st,W,skip){for(;;){var best=null,bs=1e9;Object.keys(W).forEach(function(b){if(b===skip)return;var k=D.seq[b][st.idx[b]];if(!k||D.nodes[k].c>st.left)return;var sc=(st.got[b]+D.nodes[k].c)/W[b];if(sc<bs){bs=sc;best=b;}});if(!best)return;var k=D.seq[best][st.idx[best]];st.left-=D.nodes[k].c;st.got[best]+=D.nodes[k].c;st.idx[best]++;}}
function copy(st){return{left:st.left,idx:Object.assign({},st.idx),got:Object.assign({},st.got)};}
function fill(){var st={left:cap(),idx:{},got:{}},R=D.rest[p];Object.keys(D.seq).forEach(function(b){st.idx[b]=0;st.got[b]=0;});grow(st,D.presets[p]);grow(st,R);
// a point left over: give back the last node of the least useful branch if the points then buy more elsewhere
for(var t=0;t<6&&st.left>0;t++){var done=false;Object.keys(D.seq).sort(function(a,b){return (R[a]||0)-(R[b]||0);}).some(function(b){if(!st.idx[b])return false;var x=copy(st),k=D.seq[b][x.idx[b]-1];x.idx[b]--;x.left+=D.nodes[k].c;x.got[b]-=D.nodes[k].c;grow(x,R,b);if(x.left<st.left){st=x;done=true;}return done;});if(!done)break;}
on={};Object.keys(D.seq).forEach(function(b){for(var i=0;i<st.idx[b];i++)on[D.seq[b][i]]=1;});}
function cheapest(){var m=1e9;Object.keys(D.seq).forEach(function(b){var k=D.seq[b].filter(function(x){return !on[x];})[0];if(k&&D.nodes[k].c<m)m=D.nodes[k].c;});return m;}
function draw(){var c=cap(),s=0;for(var k in on)s+=D.nodes[k].c;
w.querySelectorAll('.tr').forEach(function(r){var b=r.getAttribute('data-b'),n=0;r.querySelectorAll('.n').forEach(function(x){var o=!!on[x.getAttribute('data-k')];x.classList.toggle('on',o);x.setAttribute('aria-pressed',o?'true':'false');if(o)n++;});r.classList.toggle('lit',n>0);r.querySelector('.cnt').textContent=n?n+'/'+D.seq[b].length:'';});
var l=c-s,ch=cheapest();sp.textContent=D.text.spent[0]+' '+s+' '+D.text.spent[1]+' '+c+(l>0?', '+D.text.spent[2]+' '+l+(ch>l?' — '+(ch===1e9?D.text.all:D.text.dear):''):'');sp.classList.toggle('over',s>c);
var tot={},ord=[];D.order.forEach(function(k){if(!on[k])return;var n=D.nodes[k];if(!tot[n.t]){tot[n.t]={v:0,b:br[k].b};ord.push(n.t);}tot[n.t].v+=n.v;});
sum.innerHTML=ord.length?ord.map(function(t){return '<li style="--c:'+D.color[tot[t].b]+'"><i></i><span>'+esc(pl(D.types[t].d,tot[t].v))+'</span></li>';}).join(''):'<li class="empty">'+esc(D.text.none)+'</li>';
var e=enc();open.href=D.url+(e?'?u='+e:'');}
function pick(x){p=x;w.querySelectorAll('[data-p]').forEach(function(b){b.setAttribute('aria-checked',b.getAttribute('data-p')===x?'true':'false');});}
w.querySelectorAll('[data-p]').forEach(function(b){b.addEventListener('click',function(){pick(b.getAttribute('data-p'));fill();draw();});});
w.querySelector('.bz-tree').addEventListener('click',function(ev){var el=ev.target.closest('.n');if(!el)return;var k=el.getAttribute('data-k'),b=br[k],seq=D.seq[b.b],i;
if(on[k]){for(i=b.i;i<seq.length;i++)delete on[seq[i]];}else{for(i=0;i<=b.i;i++)on[seq[i]]=1;}pick(null);draw();});
have.addEventListener('input',function(){try{localStorage.setItem('lp.bz.have',have.value);}catch(e){}if(p)fill();draw();});fill();draw();})();</script>`;

export function renderBalaganUpgrades(m, lang) {
  const t = T[lang];
  const ru = lang === 'ru';
  const slug = `${BALAGAN}/upgrades`;
  const tr = m.data.tree;
  const N = new Map(tr.nodes.map((n) => [n.key, n]));
  const total = tr.nodes.reduce((a, n) => a + n.cost, 0);
  // the rows as in the game (Power on top); a plan link's bits keep the old order (Fortune first)
  const branches = [...tr.branches].sort((a, b) => N.get(b.start).y - N.get(a.start).y);
  const shown = [...branches].reverse();
  const title = ru ? 'Странный обмен — планировщик прокачки Балагана безумия' : 'Strange Exchange — Midway of Madness upgrade planner';
  const description = ru ? `Спланируй «Странный обмен» перед матчем: ${tr.nodes.length} улучшений в 8 ветках (Лавка, Ресурсы, Мощь, Скидки, Везение, Выживание, Атака, Заклинания), итоговые бонусы и ссылка на свой план.` : `Plan the Strange Exchange before a match: ${tr.nodes.length} upgrades in 8 branches, the total bonuses and a link to your plan.`;
  const rows = shown.map((b) => `<div class="bz-branch" style="--c:${esc(b.color)}"><h3><i></i>${esc(ru ? b.ru : b.en)} <small>${esc(String(b.nodes.reduce((a, k) => a + N.get(k).cost, 0)))} ${esc(ru ? 'очк.' : 'pts')}</small></h3><div class="bz-nodes">${b.nodes.map((k) => {
    const n = N.get(k);
    const ty = tr.types[n.type][lang];
    return `<button type="button" class="bz-node${n.size > 5 ? ' big' : ''}" data-k="${esc(k)}" aria-pressed="false" aria-label="${esc(`${ty.name}: ${n[lang]} (${n.cost})`)}"><span class="dot">${n.cost}</span><span class="nm">${esc(ty.name)}</span></button>`;
  }).join('')}</div></div>`).join('\n');
  // the planner's data: node order, branch, cost, text; type templates for the totals
  const order = branches.flatMap((b) => b.nodes);
  const js = {
    order,
    nodes: Object.fromEntries(order.map((k) => { const n = N.get(k); return [k, { c: n.cost, v: n.value, t: n.type, x: n[lang] }]; })),
    branch: Object.fromEntries(branches.flatMap((b) => b.nodes.map((k, i) => [k, { b: b.start, i }]))),
    seq: Object.fromEntries(branches.map((b) => [b.start, b.nodes])),
    color: Object.fromEntries(branches.map((b) => [b.start, b.color])),
    types: Object.fromEntries(Object.entries(tr.types).map(([k, v]) => [k, { n: v[lang].name, d: v[lang].desc }])),
    lang,
    text: ru
      ? { pick: 'Нажми на узел, чтобы купить его. Узлы покупаются по порядку слева направо; повторное нажатие отменяет узел и всё, что после него.', none: 'Пока ничего не выбрано', copied: 'Ссылка скопирована', of: 'из', over: 'Не хватает очков: ' }
      : { pick: 'Tap a node to buy it. Nodes are bought left to right; tapping again removes it and everything after it.', none: 'Nothing picked yet', copied: 'Link copied', of: 'of', over: 'Not enough points: ' },
  };
  const presets = ru
    ? [['eco', 'Экономика', ['Лавка', 'Скидки', 'Везение', 'Ресурсы']], ['fight', 'Урон', ['Атака', 'Заклинания', 'Мощь']], ['tank', 'Выживание', ['Выживание', 'Мощь', 'Ресурсы']]]
    : [['eco', 'Economy', ['Shop', 'Discounts', 'Fortune', 'Resources']], ['fight', 'Damage', ['Attack', 'Spells', 'Power']], ['tank', 'Survival', ['Survival', 'Power', 'Resources']]];
  const byName = Object.fromEntries(branches.map((b) => [ru ? b.ru : b.en, b.start]));
  js.presets = Object.fromEntries(presets.map(([k, , names]) => [k, names.map((x) => byName[x]).filter(Boolean)]));
  // then every branch, so no point is left while something can be bought
  const byEnAll = Object.fromEntries(branches.map((b) => [b.en, b.start]));
  js.rest = Object.keys(REST_WEIGHTS).map((en) => byEnAll[en]).filter(Boolean);
  const body = `<main class="wrap wide">
<div class="hero bz-banner"><p class="eyebrow">${esc(t.mode)}</p><h1>${esc(ru ? 'Странный обмен: планировщик прокачки' : 'Strange Exchange: upgrade planner')}</h1>
<p class="lead">${esc(ru ? `Улучшения покупаются до матча за очки и действуют во всех забегах, на любом герое. Всего ${tr.nodes.length} узлов на ${total} очков — на всё не хватит, поэтому важно выбрать ветки. Очки покупаются за шестерёнки; каждое следующее дороже.` : `Upgrades are bought before a match with points and work in every run, on any hero. ${tr.nodes.length} nodes cost ${total} points in all — more than you will have, so pick your branches. Points are bought with Cogs, each one dearer than the last.`)}</p></div>
<div class="bz-plan">
<div class="bz-plan-bar"><span class="pts"><b class="spent">0</b> / <span class="cap">${total}</span></span><label>${esc(ru ? 'Мои очки' : 'My points')} <input type="number" class="have" min="0" max="${total}" inputmode="numeric" placeholder="${total}" /></label><span class="sp"></span><button type="button" class="reset">${esc(ru ? 'Сбросить' : 'Reset')}</button><button type="button" class="primary share">${esc(ru ? 'Ссылка на план' : 'Link to the plan')}</button></div>
<div class="bz-presets"><span>${esc(ru ? 'Начать с:' : 'Start from:')}</span>${presets.map(([k, l]) => `<button type="button" data-p="${k}">${esc(l)}</button>`).join('')}</div>
<div class="bz-info" aria-live="polite">${esc(js.text.pick)}</div>
${rows}
<section><h2>${esc(ru ? 'Что даёт план' : 'What the plan gives')}</h2><ul class="bz-sum"><li class="empty">${esc(js.text.none)}</li></ul></section>
</div>
<section><h2>${esc(ru ? 'Ветки' : 'Branches')}</h2><dl class="bz-terms">${shown.map((b) => `<div><dt>${esc(ru ? b.ru : b.en)}</dt><dd>${esc([...new Set(b.nodes.map((k) => tr.types[N.get(k).type][lang].name))].join(', '))}</dd></div>`).join('')}</dl></section>
<p class="bz-src">${esc(t.src(m.build))}</p>
${tabs(lang, 'upgrades')}
${BG_FX}
</main>`;
  const script = `<script>window.__BZ=${JSON.stringify(js).replace(/</g, '\\u003c')};</script><script>${PLANNER_JS}</script>`;
  return frame({ lang, slug, section: null, title: `${title} | LastPick`, description, body, extraHead: HEAD, script, ld: [pageLd(lang, slug, title, description), crumbsLd(lang, [[t.mode, BALAGAN], [t.tabs.upgrades, slug]])] });
}

/**
 * The planner: a node is bought when every node before it in its branch is;
 * removing one removes the rest of its branch. The plan is the address
 * (?u=<bits of the nodes in page order, base64url>), so a link restores it.
 */
const PLANNER_JS = `(function(){var D=window.__BZ,sel=null,on={};
function pl(t,n){return t.replace(/\\{([a-z_]+), plural, ((?:[^{}]*\\{[^{}]*\\})+)\\}/g,function(m,k,f){var o={},r=/(=?\\w+)\\{([^{}]*)\\}/g,x;while((x=r.exec(f)))o[x[1]]=x[2];if(o['='+n]!==undefined)return o['='+n];var c=new Intl.PluralRules(D.lang).select(n);return o[c]!==undefined?o[c]:(o.other||'');}).replace(/\\{s:instance_amount\\}/g,String(Math.round(n*100)/100)).replace(/\\{[a-z]:[a-z_]+\\}/g,'').trim();}
function enc(){var b=[],i;for(i=0;i<D.order.length;i+=6){var v=0,j;for(j=0;j<6;j++)if(on[D.order[i+j]])v|=1<<j;b.push('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[v]);}return b.join('').replace(/A+$/,'');}
function dec(s){var a='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';on={};for(var i=0;i<s.length;i++){var v=a.indexOf(s[i]);if(v<0)return;for(var j=0;j<6;j++)if(v&(1<<j)&&D.order[i*6+j])on[D.order[i*6+j]]=1;}
// keep only what can be bought: a prefix of each branch
Object.keys(D.seq).forEach(function(b){var ok=true;D.seq[b].forEach(function(k){if(!on[k])ok=false;else if(!ok)delete on[k];});});}
var have=document.querySelector('.have'),info=document.querySelector('.bz-info'),sum=document.querySelector('.bz-sum');
function spent(){var s=0;for(var k in on)s+=D.nodes[k].c;return s;}
function draw(){var s=spent(),cap=parseInt(have.value,10);document.querySelector('.spent').textContent=s;var pts=document.querySelector('.pts');pts.classList.toggle('over',cap>=0&&s>cap);
[].forEach.call(document.querySelectorAll('.bz-node'),function(el){var k=el.getAttribute('data-k'),b=D.branch[k],prev=b.i?D.seq[b.b][b.i-1]:null;el.classList.toggle('on',!!on[k]);el.classList.toggle('can',!on[k]&&(!prev||!!on[prev]));el.classList.toggle('sel',sel===k);el.setAttribute('aria-pressed',on[k]?'true':'false');});
var tot={},ord=[];D.order.forEach(function(k){if(!on[k])return;var n=D.nodes[k];if(!tot[n.t]){tot[n.t]={v:0,c:0,b:D.branch[k].b};ord.push(n.t);}tot[n.t].v+=n.v;tot[n.t].c+=n.c;});
sum.innerHTML=ord.length?ord.map(function(t){var x=D.types[t];return '<li style="--c:'+D.color[tot[t].b]+'"><i></i><span><b>'+esc(x.n)+'</b> — '+esc(pl(x.d,tot[t].v))+'</span></li>';}).join(''):'<li class="empty">'+esc(D.text.none)+'</li>';
var u=new URL(location.href),e=enc();if(e)u.searchParams.set('u',e);else u.searchParams.delete('u');history.replaceState(null,'',u);}
function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;');}
document.addEventListener('click',function(ev){var el=ev.target.closest&&ev.target.closest('.bz-node');if(!el)return;var k=el.getAttribute('data-k'),b=D.branch[k],seq=D.seq[b.b];sel=k;
if(on[k]){for(var i=b.i;i<seq.length;i++)delete on[seq[i]];}else{for(var j=0;j<=b.i;j++)on[seq[j]]=1;}
var n=D.nodes[k];info.innerHTML='<b>'+esc(D.types[n.t].n)+'</b> — '+esc(n.x)+' <span style="opacity:.7">('+n.c+')</span>';draw();});
document.querySelector('.reset').addEventListener('click',function(){on={};sel=null;info.textContent=D.text.pick;draw();});
[].forEach.call(document.querySelectorAll('[data-p]'),function(btn){btn.addEventListener('click',function(){on={};var cap=parseInt(have.value,10),left=cap>=0?cap:1e9,bs=D.presets[btn.getAttribute('data-p')];
// fill the branches in turn, node by node, while the points last
var idx={},more=true;Object.keys(D.seq).forEach(function(b){idx[b]=0;});[bs].concat(cap>=0?[D.rest]:[]).forEach(function(L){more=true;while(more){more=false;L.forEach(function(b){var k=D.seq[b][idx[b]];if(k&&D.nodes[k].c<=left){on[k]=1;left-=D.nodes[k].c;idx[b]++;more=true;}});}});
draw();});});
have.addEventListener('input',function(){try{localStorage.setItem('lp.bz.have',have.value);}catch(e){}draw();});
try{var hv=localStorage.getItem('lp.bz.have');if(hv)have.value=hv;}catch(e){}
document.querySelector('.share').addEventListener('click',function(){var l=location.href;if(navigator.clipboard)navigator.clipboard.writeText(l).then(function(){info.textContent=D.text.copied;},function(){window.prompt('',l);});else window.prompt('',l);});
var q=new URLSearchParams(location.search).get('u');if(q)dec(q);draw();})();`;

/* ------------------------------------------------------------------ */
/* /balagan/guide                                                     */
/* ------------------------------------------------------------------ */

export function renderBalaganGuide(m, lang) {
  const t = T[lang];
  const ru = lang === 'ru';
  const slug = `${BALAGAN}/guide`;
  const D = m.data;
  const title = ru ? 'Как играть в Балаган безумия: раунды, сложности, лавка, термины' : 'How to play Midway of Madness: rounds, difficulties, shop, terms';
  const description = ru ? `Правила «Балагана безумия» коротко: ${D.rounds.length} раундов в 3 этапах, 6 сложностей от «Клоуна» до «Безумия», сувениры, реликвии, примочки и шестерёнки — что есть что.` : `Midway of Madness in short: ${D.rounds.length} rounds in 3 stages, 6 difficulties from Clown to Insanity, and what souvenirs, antiques, augments and Cogs are.`;
  // the rounds in three stages (each ends with its finale or the encore)
  const stages = [];
  let cur = [];
  for (const r of D.rounds) { cur.push(r); if (/sideshow|encore/.test(r.key)) { stages.push(cur); cur = []; } }
  if (cur.length) stages.push(cur);
  const boss = (r) => /finale|grandfinale|encore/.test(r.key);
  const diffs = D.difficulties.map((d, i) => `<div><b class="n">${d.key === 'infinite_nolevel' ? '∞' : i}</b><b>${esc(ru ? d.ru : d.en)}</b><span>${esc(ru ? d.modRu : d.modEn)}</span></div>`).join('');
  const terms = ru ? [
    ['Сувенир', 'Эффект на весь забег. Первый — бесплатный, на выбор из трёх, ещё — после боссов и в лавке. Сильнейшие — те, что усиливают способность героя.', 'souvenirs'],
    ['Реликвия', 'Предмет события из набора героя. Покупается готовой или собирается по рецепту из обычных предметов.', 'relics'],
    ['Примочка', 'Улучшение способности, предмета или сувенира: обычная, необычная, редкая, легендарная и выше. Вставляется в ячейку предмета.', null],
    ['Шестерёнки', 'Валюта режима: открывают героев (по 100) и покупают очки «Странного обмена». Даются за звёзды раундов и победы над Кольяччи, больше — на высоких сложностях.', 'upgrades'],
    ['Странный обмен', `Дерево из ${D.tree.nodes.length} улучшений в 8 ветках, общее для всех героев. Действует во всех следующих забегах.`, 'upgrades'],
    ['Жуткие враги и примочки', 'Со сложности «Шут» появляются жуткие примочки и сувениры с негативными эффектами, а враги получают опасные свойства.', null],
  ] : [
    ['Souvenir', 'An effect for the whole run. The first one is free, a pick of three; more come after the bosses and in the shop. The strongest work on one of the hero\'s abilities.', 'souvenirs'],
    ['Antique', 'An event item from the hero\'s set. Bought ready or built from regular items by a recipe.', 'relics'],
    ['Augment', 'An upgrade for an ability, an item or a souvenir: Common, Uncommon, Rare, Legendary and up. It goes into an item\'s socket.', null],
    ['Cogs', 'The mode\'s currency: unlocks heroes (100 each) and buys Strange Exchange points. Earned with round stars and wins over Cogliacci, more on higher difficulties.', 'upgrades'],
    ['Strange Exchange', `A tree of ${D.tree.nodes.length} upgrades in 8 branches, shared by every hero. It works in every later run.`, 'upgrades'],
    ['Eldritch enemies and augments', 'From Jester difficulty on, Eldritch augments and souvenirs with downsides appear, and enemies get dangerous modifiers.', null],
  ];
  const faq = ru ? [
    ['Сколько игроков в «Балагане безумия»?', 'Четыре, кооператив. Можно искать игру одному — подбор соберёт команду — или с друзьями.'],
    ['Сколько раундов в забеге?', `${D.rounds.length}: три этапа с боссом в конце каждого и сайдшоу между ними, финал шоу с Кольяччи и выход на бис.`],
    ['Как открыть следующую сложность?', 'Одолеть Кольяччи на текущей. Последняя — «Безумие»: с каждой победой она растёт бесконечно.'],
  ] : [
    ['How many players?', 'Four, co-op. Queue alone and matchmaking fills the team, or with friends.'],
    ['How many rounds?', `${D.rounds.length}: three stages with a boss at the end of each and a sideshow between them, the grand finale with Cogliacci and the encore.`],
    ['How do I unlock the next difficulty?', 'Beat Cogliacci on the current one. The last, Insanity, grows endlessly with each win.'],
  ];
  const body = `<main class="wrap wide">
<div class="hero bz-banner"><p class="eyebrow">${esc(t.act)}</p><h1>${esc(ru ? 'Как играть в «Балаган безумия»' : 'How to play Midway of Madness')}</h1>
<p class="lead">${esc(ru ? 'Кооперативный roguelike для 4 игроков: команда проходит раунды с врагами и боссами, между раундами закупается в лавке за кулисами и собирает сувениры, реликвии и примочки. Цель — одолеть Кольяччи, Короля кукол.' : 'A four-player co-op roguelike: the team fights through rounds of enemies and bosses, shops backstage between rounds and collects souvenirs, antiques and augments. The goal: defeat Cogliacci, the Puppet King.')}</p></div>
<section><h2>${esc(ru ? `Забег: ${D.rounds.length} раундов` : `The run: ${D.rounds.length} rounds`)}</h2>
<div class="bz-rounds">${stages.map((s) => `<ol>${s.map((r) => `<li${boss(r) ? ' class="boss"' : ''}>${esc(ru ? r.ru : r.en)}</li>`).join('')}</ol>`).join('')}</div>
<p class="dim">${esc(ru ? 'Финалы этапов — бои с боссами. Смерти в сайдшоу не отнимают жизни.' : 'Each stage ends with a boss. Deaths in a sideshow do not cost lives.')}</p></section>
<section><h2>${esc(ru ? 'Сложности' : 'Difficulties')}</h2><p class="dim">${esc(ru ? 'Каждая открывается победой над Кольяччи на предыдущей; изменения каждой сложности переходят на следующие.' : 'Each one unlocks with a win over Cogliacci on the one before; every difficulty keeps the changes of the earlier ones.')}</p><div class="bz-diff">${diffs}</div></section>
<section><h2>${esc(ru ? 'Термины режима' : 'Terms')}</h2><dl class="bz-terms">${terms.map(([a, b, l]) => `<div><dt>${l ? `<a href="${pageUrl(`${BALAGAN}/${l}`, lang)}">${esc(a)}</a>` : esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl></section>
<section><h2>${esc(ru ? 'С чего начать' : 'Where to start')}</h2><ol><li>${esc(ru ? `Возьми бесплатного героя: ${m.list.filter((h) => h.free).map((h) => h.name).join(', ')}.` : `Take a free hero: ${m.list.filter((h) => h.free).map((h) => h.name).join(', ')}.`)}</li><li>${esc(ru ? 'Открой его страницу в гайде и выбери сборку через способность — под неё бери сувенир у Помятыша.' : 'Open the hero\'s page here and pick a build around one ability — take its souvenir from Crumpy.')}</li><li>${esc(ru ? 'Шестерёнки за первые забеги вложи в «Странный обмен» — начни с экономики.' : 'Spend the first Cogs on the Strange Exchange — economy first.')}</li></ol><p><a class="btn" href="${pageUrl(BALAGAN, lang)}">${esc(ru ? 'Выбрать героя' : 'Pick a hero')}</a></p></section>
${faqHtml(lang, faq)}
<p class="bz-src">${esc(t.src(m.build))}</p>
${tabs(lang, 'guide')}
${BG_FX}
</main>`;
  return frame({ lang, slug, section: null, title: `${title} | LastPick`, description, body, extraHead: HEAD, ld: [pageLd(lang, slug, title, description), crumbsLd(lang, [[t.mode, BALAGAN], [t.tabs.guide, slug]]), faqLd(faq)] });
}
