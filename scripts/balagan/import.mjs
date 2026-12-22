#!/usr/bin/env node
/**
 * Midway of Madness («Балаган безумия», the Dark Carnival's co-op mode) from
 * the game's own files → scripts/balagan/data.json, the source of the
 * /balagan pages.
 *
 * Every fact comes from the client build mirrored on GitHub:
 * SteamDatabase/GameTracking-Dota2 (the mode's scripts and English text) and
 * dotabuff/d2vpkr (the Russian text of the mode, the regular heroes and
 * items). Nothing is typed in by hand, so a game update is one rerun:
 *   node scripts/balagan/import.mjs
 * The Russian descriptions of souvenirs and relics are not public (only the
 * English ones are); scripts/balagan/ru.json holds ours, keyed by the English
 * text's hash: a souvenir whose English changed is listed as untranslated.
 *
 * Names of items, souvenirs and abilities stay English: the Russian client
 * shows them in English too.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { locTokens, parseKV1, parseKV3 } from './kv.mjs';
import { fetchRetry } from './net.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GT = 'https://raw.githubusercontent.com/SteamDatabase/GameTracking-Dota2/master/';
const VPK = 'https://raw.githubusercontent.com/dotabuff/d2vpkr/master/';
const CDN = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react';
const ADDON = 'game/dota_addons/dark_carnival/';

const FILES = {
  pool: GT + 'game/dota/pak01_dir/scripts/dark_carnival_game_mode_item_pool.vdata',
  tree: GT + 'game/dota/pak01_dir/scripts/events/dark_carnival/blessings.vdata',
  relics: GT + ADDON + 'scripts/npc/npc_items_relics.txt',
  custom: GT + ADDON + 'scripts/npc/npc_items_custom.txt',
  affixes: GT + ADDON + 'scripts/npc/npc_items_affixes.txt',
  heroesCustom: GT + ADDON + 'scripts/npc/npc_heroes_custom.txt',
  herolist: GT + ADDON + 'scripts/npc/herolist.txt',
  addonEn: GT + ADDON + 'resource/addon_english.txt',
  steamInf: GT + 'game/dota/steam.inf',
  modeEn: VPK + 'dota/resource/localization/dark_carnival_game_mode_english.txt',
  modeRu: VPK + 'dota/resource/localization/dark_carnival_game_mode_russian.txt',
  abilEn: VPK + 'dota/resource/localization/abilities_english.txt',
  abilRu: VPK + 'dota/resource/localization/abilities_russian.txt',
  items: VPK + 'dota/scripts/npc/items.txt',
};

/** A file's text, kept in BALAGAN_CACHE (a folder) between runs when it is set. */
async function get(url) {
  const dir = process.env.BALAGAN_CACHE;
  const file = dir && path.join(dir, url.replace(/^https:\/\/raw\.githubusercontent\.com\//, '').replace(/[^a-z0-9._-]+/gi, '_'));
  if (file && existsSync(file)) return readFileSync(file, 'utf8');
  // tried again on a network error, 5xx or 429; a failure stops the import before data.json is written
  const r = await fetchRetry(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  const text = await r.text();
  if (file) { mkdirSync(dir, { recursive: true }); writeFileSync(file, text); }
  return text;
}

/**
 * Whether the game's CDN has a picture (items/…, abilities/…), checked once per name.
 * Only a real answer counts: a picture the CDN could not be asked about (no
 * answer after the retries) stops the import, so a CDN hiccup never drops
 * icons from the pages — yesterday's data.json stays.
 */
async function exists(paths) {
  const out = new Map();
  const queue = [...new Set(paths)];
  await Promise.all(Array.from({ length: 12 }, async () => {
    for (let p; (p = queue.shift()) !== undefined;) {
      const r = await fetchRetry(`${CDN}/${p}`, { method: 'HEAD' }, { timeoutMs: 15_000 });
      if (r.status >= 500 || r.status === 429) throw new Error(`CDN ${r.status} for ${p}`);
      out.set(p, r.ok);
    }
  }));
  return out;
}

/* ------------------------------------------------------------------ */
/* Values and text                                                     */
/* ------------------------------------------------------------------ */

const num = (s) => {
  const n = Number(s);
  if (!Number.isFinite(n)) return String(s);
  return String(Math.round(n * 100) / 100);
};

/** An ability's values: "10 20 30" → "10/20/30"; { value } objects → their value. */
export function values(block) {
  const out = {};
  const put = (k, v) => {
    const raw = typeof v === 'object' && v ? v.value : v;
    if (raw === undefined || raw === null || typeof raw === 'object') return;
    const parts = String(raw).trim().split(/\s+/).map(num);
    out[k.toLowerCase()] = parts.every((p) => p === parts[0]) ? parts[0] : parts.join('/');
  };
  for (const [k, v] of Object.entries(block ?? {})) {
    if (k === 'AbilityValues' || k === 'AbilitySpecial') continue;
    if (typeof v === 'string') put(k, v);
  }
  for (const [k, v] of Object.entries(block?.AbilityValues ?? {})) put(k, v);
  return out;
}

/**
 * A tooltip with its values: %name% → the value, %name%%% → the value and "%",
 * %% → "%". <h1> starts a titled block, <br> is a line break, other tags are
 * dropped. → [{ h?, t }]
 */
export function fill(text, vals) {
  if (!text) return [];
  const s = text
    .replace(/%([a-z0-9_]+)%(%%)?/gi, (m, k, pct) => {
      const v = vals[k.toLowerCase()];
      if (v === undefined) return m;
      return String(v).replace(/^-/, '−') + (pct ? '%' : '');
    })
    // a value the game's files don't have (Gleipnir's %active_damage%): the sentence goes, not the raw name
    .replace(/[^.\n<>]*%[a-z][a-z0-9_]*%[^.\n<>]*\.?/gi, '')
    .replace(/%%/g, '%')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/\\n/g, '\n');
  const blocks = [];
  const re = /<h1>([\s\S]*?)<\/h1>/gi;
  let last = 0, head = null, m;
  const push = (h, t) => { const clean = t.replace(/<[^>]+>/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim(); if (clean || h) blocks.push(h ? { h, t: clean } : { t: clean }); };
  while ((m = re.exec(s))) {
    push(head, s.slice(last, m.index));
    head = m[1].replace(/<[^>]+>/g, '').trim();
    last = re.lastIndex;
  }
  push(head, s.slice(last));
  return blocks.filter((b) => b.h || b.t);
}

/** ICU-ish plurals of the mode's texts: {x_count, plural, one{…} few{…} other{…}} / =1{…}. */
function plural(text, n, lang) {
  return text.replace(/\{([a-z_]+), plural, ((?:[^{}]*\{[^{}]*\})+)\}/g, (m, _k, forms) => {
    const f = {};
    for (const x of forms.matchAll(/(=?\w+)\{([^{}]*)\}/g)) f[x[1]] = x[2];
    if (f[`=${n}`] !== undefined) return f[`=${n}`];
    const cat = new Intl.PluralRules(lang).select(n);
    return f[cat] ?? f.other ?? '';
  });
}

/**
 * Stat lines of an item: [{ v, en, ru }]. The game writes them three ways:
 * "+$all" (a value + a shared label), "%+$lifesteal" (the same with "%") and
 * "%+Slow Resistance" (the label spelled out; Russian from the shared label
 * with that English text, when there is one).
 */
export function stats(key, vals, en, abilEn, abilRu) {
  const out = [];
  const byText = new Map();
  for (const [k, v] of abilEn) if (k.startsWith('dota_ability_variable_') && !byText.has(v.trim().toLowerCase())) byText.set(v.trim().toLowerCase(), k);
  // a spelled-out label no shared one has: the same line of a regular item ("%+Spell Amplification" of Kaya)
  for (const [k, v] of abilEn) {
    const t = /^%?[+-]([A-Za-z][A-Za-z '\-]*)$/.exec(v.trim())?.[1]?.trim().toLowerCase();
    if (t && !byText.has(t) && /^[%+-]*\s*[^$%]/.test(abilRu.get(k) ?? '$')) byText.set(t, k);
  }
  for (const [k, v] of en) {
    if (!k.startsWith(`dota_tooltip_ability_${key}_`)) continue;
    const m = /^(%)?([+-]?)(?:\$([a-z_]+)|([A-Za-z][A-Za-z '\-]*))$/.exec(v.trim());
    if (!m) continue;
    const name = k.slice(`dota_tooltip_ability_${key}_`.length);
    const val = vals[name];
    if (val === undefined || val === '0' || val === 0) continue;
    const varKey = m[3] ? `dota_ability_variable_${m[3]}` : byText.get(m[4].trim().toLowerCase());
    const enLabel = m[3] ? abilEn.get(varKey) : m[4].trim();
    if (!enLabel) continue;
    const ruLabel = ((varKey && abilRu.get(varKey)) || enLabel).replace(/^[%+\-\s]+/, '').trim();
    out.push({ v: `${m[2] || '+'}${val}${m[1] ? '%' : ''}`, en: enLabel, ru: ruLabel });
  }
  return out;
}

export const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12);
const short = (k) => k.replace(/^npc_dota_hero_/, '');

/* ------------------------------------------------------------------ */

async function main() {
  const txt = Object.fromEntries(await Promise.all(Object.entries(FILES).map(async ([k, u]) => [k, await get(u)])));
  const pool = parseKV3(txt.pool);
  const tree = parseKV3(txt.tree);
  const relics = parseKV1(txt.relics).DOTAAbilities;
  const custom = parseKV1(txt.custom).DOTAAbilities;
  const vanilla = parseKV1(txt.items).DOTAAbilities;
  const heroesCustom = parseKV1(txt.heroesCustom).DOTAHeroes;
  const herolist = Object.keys(parseKV1(txt.herolist).CustomHeroList);
  // the regular heroes' abilities: one file per hero in the client
  const npcHeroes = Object.assign({}, ...(await Promise.all(herolist.map(async (h) => parseKV1(await get(`${VPK}dota/scripts/npc/heroes/${h}.txt`)).DOTAHeroes ?? {}))));
  const addonEn = locTokens(txt.addonEn);
  const modeEn = locTokens(txt.modeEn);
  const modeRu = locTokens(txt.modeRu);
  const abilEn = locTokens(txt.abilEn);
  const abilRu = locTokens(txt.abilRu);
  const build = /ClientVersion=(\d+)/.exec(txt.steamInf)?.[1] ?? null;
  const version = /PatchVersion=([\d.]+)/.exec(txt.steamInf)?.[1] ?? null;

  const nameOf = (key) => addonEn.get(`dota_tooltip_ability_${key}`) ?? abilEn.get(`dota_tooltip_ability_${key}`) ?? null;
  const descOf = (key) => addonEn.get(`dota_tooltip_ability_${key}_description`) ?? abilEn.get(`dota_tooltip_ability_${key}_description`) ?? '';
  const defOf = (key) => relics[key] ?? custom[key] ?? vanilla[key] ?? null;

  /* heroes and their abilities */
  const unlocks = new Map(tree.m_vecHeroUnlocks.map((u) => [u.strHero, u]));
  const heroes = [];
  const abilities = {};
  for (const full of herolist) {
    const k = short(full);
    const p = pool[k];
    if (!p) throw new Error(`no item pool for ${k}`);
    const base = npcHeroes[full] ?? {};
    const over = heroesCustom[`${full}_dc`] ?? {};
    // the six slots are shown; later ones (Invoker's spells, Kez's second stance…) only when a souvenir names them
    const slots = [];
    const extra = [];
    for (let i = 1; i <= 30; i++) {
      const a = over[`Ability${i}`] ?? base[`Ability${i}`];
      if (!a || a === 'generic_hidden' || a.startsWith('special_bonus')) continue;
      const name = nameOf(a);
      if (!name) continue;
      (i <= 6 ? slots : extra).push(a);
      abilities[a] ??= { name, base: a.replace(/_dc$/, '').replace(/^darkcarnival_/, '').replace(/_dc_/, '_') };
    }
    const u = unlocks.get(k);
    heroes.push({
      key: k,
      free: !u,
      cost: u?.nCost ?? 0,
      chapter2: !!u?.bRequiresAct2Chapter2,
      abilities: slots,
      extra,
      items: p.m_Items?.m_vecItemNames ?? [],
      antiques: p.m_Antiques?.m_vecItemNames ?? [],
      souvenirs: p.m_Souvenirs?.m_vecItemNames ?? [],
      flex: p.m_FlexSouvenirPool?.m_vecItemNames ?? [],
    });
  }

  /* souvenirs: everything a hero can be offered */
  const souvenirs = {};
  for (const h of heroes) for (const key of [...h.souvenirs, ...h.flex]) {
    if (souvenirs[key]) continue;
    const def = relics[key];
    if (!def) { console.warn(`souvenir without a definition: ${key}`); continue; }
    if (def.RelicDisabled === '1') continue;
    const vals = values(def);
    const en = descOf(key);
    souvenirs[key] = {
      name: nameOf(key) ?? key,
      cost: Number(def.ItemCost) || null,
      melee: def.RelicRestriction === 'Melee' ? true : def.RelicRestriction === 'Ranged' ? false : null,
      active: def.RelicActivatable === '1',
      en: fill(en, vals),
      src: hash(en + JSON.stringify(vals)),
    };
  }
  // which of a hero's souvenirs work on which ability: the ability named in its text
  for (const h of heroes) {
    h.byAbility = {};
    for (const key of h.souvenirs) {
      const s = souvenirs[key];
      if (!s) continue;
      const text = s.en.map((b) => `${b.h ?? ''} ${b.t}`).join(' ').toLowerCase();
      // the ability named first in the text (a souvenir may mention two)
      const a = [...h.abilities, ...h.extra].map((x) => [x, text.indexOf(abilities[x].name.toLowerCase().replace(/\s*\(.*\)$/, ''))]).filter(([, i]) => i >= 0).sort((x, y) => x[1] - y[1])[0]?.[0];
      if (a) (h.byAbility[a] ??= []).push(key);
    }
    h.abilities = [...h.abilities, ...h.extra.filter((a) => h.byAbility[a])];
    delete h.extra;
  }
  for (const a of Object.keys(abilities)) if (!heroes.some((h) => h.abilities.includes(a))) delete abilities[a];

  /* relics (antiques): recipes, stats, text */
  const antiques = {};
  const items = {};
  const itemRef = (key) => {
    if (items[key] || antiques[key]) return;
    const def = defOf(key);
    items[key] = { name: nameOf(key) ?? key.replace(/^item_/, ''), cost: Number(def?.ItemCost) || null };
  };
  for (const h of heroes) {
    h.items.forEach(itemRef);
    for (const key of h.antiques) {
      if (antiques[key]) continue;
      const def = defOf(key);
      const vals = values(def);
      const en = descOf(key);
      const recipe = custom[key.replace(/^item_/, 'item_recipe_')];
      const variants = Object.values(recipe?.ItemRequirements ?? {}).map((r) => String(r).split(';').map((x) => x.trim().replace(/\*$/, '')).filter(Boolean));
      variants.flat().forEach((c) => { if (!c.startsWith('item_dc_') || !defOf(c)?.ItemRecipe) itemRef(c); });
      antiques[key] = {
        name: nameOf(key) ?? key,
        cost: Number(def?.ItemCost) || null,
        fee: Number(recipe?.ItemCost) || 0,
        variants,
        stats: stats(key, vals, addonEn.has(`dota_tooltip_ability_${key}`) ? addonEn : abilEn, abilEn, abilRu),
        en: fill(en, vals),
        src: hash(en + JSON.stringify(vals)),
      };
    }
  }
  // a component that is itself a relic is listed as one, not as an item
  for (const k of Object.keys(items)) if (antiques[k]) delete items[k];
  // a regular item's recipe (the mode's own if it has one), stats and text, as for relics; its parts too, down to the basics,
  // so a page can tell that Dragon Lance goes into Hydra's Breath. The Russian text is the client's own.
  const itemDetail = (key) => {
    const v = items[key];
    if (!v || v.variants) return;
    const def = defOf(key);
    const vals = values(def);
    const rk = key.replace(/^item_/, 'item_recipe_');
    const recipe = custom[rk] ?? vanilla[rk];
    v.fee = Number(recipe?.ItemCost) || 0;
    v.variants = Object.values(recipe?.ItemRequirements ?? {}).map((r) => String(r).split(';').map((x) => x.trim().replace(/\*$/, '')).filter(Boolean)).filter((x) => x.length);
    v.stats = stats(key, vals, addonEn.has(`dota_tooltip_ability_${key}`) ? addonEn : abilEn, abilEn, abilRu);
    v.en = fill(descOf(key), vals);
    // the mode's own text (its numbers differ from the client's) has no Russian: ours in ru.json, keyed by its hash, as for souvenirs
    if (addonEn.has(`dota_tooltip_ability_${key}_description`)) v.src = hash(descOf(key) + JSON.stringify(vals));
    else { const ru = abilRu.get(`dota_tooltip_ability_${key}_description`); if (ru) v.ru = fill(ru, vals); }
    for (const c of v.variants.flat()) { if (!antiques[c]) { itemRef(c); itemDetail(c); } }
  };
  for (const k of Object.keys(items)) itemDetail(k);

  /* augments («примочки») of each ability: the bonus at Common, Uncommon, Rare, Legendary */
  const AUG_LABEL = {
    additional_levels: { en: 'Extra ability levels', ru: 'Дополнительные уровни способности' },
    abilitycooldown: { en: 'Cooldown reduction', ru: 'Снижение перезарядки', pct: true },
    abilitymanacost: { en: 'Mana cost reduction', ru: 'Снижение расхода маны', pct: true },
    abilitycastrange: { en: 'Cast range', ru: 'Дальность применения' },
    abilitychargerestoretime: { en: 'Faster charge restore', ru: 'Ускорение восстановления зарядов', pct: true },
  };
  const label = (t, a, k) => t.get(`dota_tooltip_ability_${a}_${k}`) ?? t.get(`dota_tooltip_ability_${abilities[a]?.base}_${k}`);
  const clean = (x) => x.replace(/<[^>]+>/g, '').replace(/\{s:[a-z_]+\}/gi, '').replace(/[:：]\s*$/, '').replace(/^[%+$]+/, '').trim();
  const augments = {};
  const owner = new Map(); // a regular ability's key → the hero's (maybe _dc) ability key
  for (const a of Object.keys(abilities)) { owner.set(a, a); owner.set(abilities[a].base, a); }
  for (const [key, def] of Object.entries(parseKV1(txt.affixes).DOTAAbilities ?? {})) {
    if (!key.startsWith('item_dark_carnival_affix_') || typeof def !== 'object') continue;
    for (const [ab, vals] of Object.entries(def.AbilityValues ?? {})) {
      const a = owner.get(ab);
      if (!a || typeof vals !== 'object') continue;
      for (const [k, v] of Object.entries(vals)) {
        const by = String(typeof v === 'object' ? v.value : v).trim().split(/\s+/).map(num);
        if (by.length !== 4 || by.every((x) => x === '0')) continue;
        const lk = k.toLowerCase();
        const own = AUG_LABEL[lk];
        const en = own?.en ?? (label(addonEn, ab, lk) ?? label(abilEn, ab, lk));
        if (!en) continue;
        const ru = own?.ru ?? label(abilRu, ab, lk);
        const row = { k: lk, en: clean(en), ru: ru ? clean(ru) : null, pct: own?.pct ?? /^%/.test(en), by };
        const list = (augments[a] ??= []);
        if (!list.some((r) => r.k === row.k)) list.push(row);
      }
    }
  }

  /* pictures on the game's CDN */
  // relics that are old items under another name keep that item's picture
  const PIC_ALIAS = { item_necronomicon_4: 'book_of_the_dead', item_necronomicon_3: 'necronomicon_3', item_dc_khanda: 'angels_demise', item_dc_devils_will: 'dagon_5', item_dc_vermillion_robe: 'radiance' };
  // a regular item with the same English name (Arcanist's Armor is the old item_force_field)
  const itemByName = new Map();
  for (const [k, v] of abilEn) { const m = /^dota_tooltip_ability_item_([a-z0-9_]+)$/.exec(k); if (m && !itemByName.has(v.trim().toLowerCase())) itemByName.set(v.trim().toLowerCase(), m[1]); }
  const pics = (key, name) => [`items/${PIC_ALIAS[key] ?? key.replace(/^item_(dc_)?/, '')}.png`, ...(itemByName.has(name?.toLowerCase()) ? [`items/${itemByName.get(name.toLowerCase())}.png`] : [])];
  const abilPic = (a) => `abilities/${abilities[a].base}.png`;
  // the mode's own abilities have no picture on the CDN: the closest regular one
  const ABIL_PIC = {
    legion_commander_gladiators_unite: 'abilities/legion_commander_duel.png', muerta_spectral_blast: 'abilities/muerta_pierce_the_veil.png',
    venomancer_snakekiss: 'abilities/venomancer_poison_sting.png', arc_warden_summon_runes: 'items/bottle.png',
  };
  /*
   * A souvenir's picture (the game's own are not public): the regular Dota
   * ability or item it repeats — by its key (relic_counter_helix →
   * axe_counter_helix) or, for the ones named after cosmetics, the ability
   * its text describes (SOUV_PIC). Souvenirs for one of the hero's abilities
   * show that ability (the pages do it).
   */
  const SOUV_PIC = {
    strygwyrs_tooth: 'abilities/bloodseeker_blood_bath', eldwurms_heart: 'abilities/dragon_knight_elder_dragon_form', admirals_cutlass: 'abilities/kunkka_tidebringer',
    aggrons_lucky_tibia: 'items/refresher', gummy_vitamin: 'abilities/undying_tombstone', veil_of_avernus: 'abilities/abaddon_aphotic_shield', gorgons_gem: 'abilities/medusa_mana_shield',
    proximity_mine: 'abilities/techies_land_mines', sun_beam: 'abilities/phoenix_sun_ray', dark_rift_scythe: 'items/bfury', chaotic_sacrifice: 'abilities/warlock_rain_of_chaos',
    gatling_core: 'abilities/troll_warlord_fervor', jaw_of_the_vile: 'items/vladmir', side_gunner: 'abilities/gyrocopter_flak_cannon', spectral_prowlers: 'abilities/spectre_spectral_dagger',
    clasureme_cloak: 'items/manta', stormcrafters_armor: 'items/blade_mail', shopkeepers_favor: 'items/hand_of_midas', trample_hooves: 'abilities/centaur_stampede',
    wild_raptors: 'abilities/beastmaster_call_of_the_wild_hawk', mark: 'abilities/bounty_hunter_track', nishai_totem: 'abilities/earthshaker_aftershock', oyo_malt_draught: 'abilities/brewmaster_drunken_brawler',
    old_pebble: 'abilities/tiny_grow', curse_whistle: 'abilities/bex_shriek', froglings: 'items/ward_observer', healing_hammer: 'abilities/omniknight_hammer_of_purity', trick_hatchets: 'abilities/troll_warlord_whirling_axes_ranged',
  };
  const vanillaAbil = [...abilEn.keys()].map((k) => /^dota_tooltip_ability_([a-z0-9_]+)$/.exec(k)?.[1]).filter((k) => k && !k.includes('relic') && !k.startsWith('special_bonus') && !k.startsWith('item_'));
  const souvPics = (key) => {
    const suf = key.replace(/^item_dark_carnival_relic_/, '');
    return [...(SOUV_PIC[suf] ? [`${SOUV_PIC[suf]}.png`] : []), ...vanillaAbil.filter((a) => a === suf || a.endsWith(`_${suf}`)).map((a) => `abilities/${a}.png`), `items/${suf}.png`];
  };
  const have = await exists([
    ...Object.keys(items).flatMap((k) => pics(k, items[k].name)), ...Object.keys(antiques).flatMap((k) => pics(k, antiques[k].name)),
    ...Object.keys(abilities).map(abilPic), ...Object.values(ABIL_PIC), ...Object.keys(souvenirs).flatMap(souvPics),
  ]);
  const first = (list) => list.find((p) => have.get(p)) ?? null;
  for (const [k, v] of Object.entries(items)) v.icon = first(pics(k, v.name));
  for (const [k, v] of Object.entries(antiques)) v.icon = first(pics(k, v.name));
  for (const [k, v] of Object.entries(abilities)) v.icon = have.get(abilPic(k)) ? abilPic(k) : (have.get(ABIL_PIC[v.base]) ? ABIL_PIC[v.base] : null);
  for (const [k, v] of Object.entries(souvenirs)) v.icon = first(souvPics(k));

  /* the upgrade tree («Странный обмен») */
  const nodes = Object.entries(tree.m_mapBlessings).map(([key, n]) => ({
    key, cost: n.nCost, value: n.flValue, start: !!n.bStartNode, x: n.vecPos[0], y: n.vecPos[1], type: n.BlessingType, size: n.flSize ?? 4,
    title: n.strLocPathTitle ? n.strLocPathTitle.replace(/^#/, '').toLowerCase() : null,
  }));
  const edges = tree.m_vecPaths.map((p) => [p.Node1, p.Node2]);
  const next = new Map();
  for (const [a, b] of edges) { (next.get(a) ?? next.set(a, []).get(a)).push(b); (next.get(b) ?? next.set(b, []).get(b)).push(a); }
  const branches = [];
  for (const s of nodes.filter((n) => n.start)) {
    const color = tree.m_mapBlessings[s.key].color;
    const order = [];
    const seen = new Set([s.key]);
    for (let cur = [s.key]; cur.length;) { order.push(...cur); cur = cur.flatMap((x) => next.get(x) ?? []).filter((x) => !seen.has(x) && seen.add(x)); }
    branches.push({ start: s.key, nodes: order, color: `rgb(${color.join(',')})`, en: modeEn.get(s.title) ?? s.key, ru: modeRu.get(s.title) ?? modeEn.get(s.title) ?? s.key });
  }
  const types = {};
  for (const n of nodes) {
    const t = n.type.toLowerCase();
    const name = (m) => m.get(`dota_labyrinthblessing_${t}_name:f`) ?? m.get(`dota_labyrinthblessing_${t}_name`);
    const desc = (m) => m.get(`dota_labyrinthblessing_${t}_desc:f`) ?? m.get(`dota_labyrinthblessing_${t}_desc`);
    if (!name(modeEn)) console.warn(`tree node without a name: ${n.type}`);
    types[n.type] ??= { en: { name: name(modeEn) ?? n.type, desc: desc(modeEn) ?? '' }, ru: { name: name(modeRu) ?? name(modeEn) ?? n.type, desc: desc(modeRu) ?? desc(modeEn) ?? '' } };
  }
  const nodeText = (n, lang) => plural(types[n.type][lang].desc, n.value, lang).replace(/\{s:instance_amount\}/g, num(n.value)).replace(/\{s:instance_cost\}/g, String(n.cost)).replace(/\{[a-z]:[a-z_]+\}/g, '').trim();
  for (const n of nodes) { n.en = nodeText(n, 'en'); n.ru = nodeText(n, 'ru'); delete n.title; }

  /* difficulties */
  const difficulties = [];
  for (const [k, v] of modeEn) {
    const m = /^dota_darkcarnivalgamemode_ascensionname_(\w+)$/.exec(k);
    if (!m || !/^(\d+|infinite_nolevel)$/.test(m[1])) continue;
    const mod = `dota_darkcarnivalgamemode_ascensionmodifier_${m[1] === 'infinite_nolevel' ? 'infinite' : m[1]}`;
    difficulties.push({ key: m[1], en: v, ru: modeRu.get(k) ?? v, modEn: modeEn.get(mod) ?? '', modRu: modeRu.get(mod) ?? modeEn.get(mod) ?? '' });
  }
  /* the run: its rounds in the game's order */
  const rounds = [...modeEn].filter(([k]) => k.startsWith('darkcarnival_roundname_')).map(([k, v]) => ({ key: k.slice('darkcarnival_roundname_'.length), en: v, ru: modeRu.get(k) ?? v }));

  const data = {
    source: { build, version, mode: { en: modeEn.get('dota_eventgamename_darkcarnivalgamemode') ?? 'Midway of Madness', ru: modeRu.get('dota_eventgamename_darkcarnivalgamemode') ?? 'Балаган безумия' } },
    heroes,
    abilities,
    souvenirs,
    antiques,
    items,
    augments,
    tree: { nodes, edges, branches, types, levelBase: tree.m_nBlessingLevelBaseCost, levelStep: tree.m_nBlessingLevelCostPerLevel, partyPct: tree.m_nPartyBonusPctPerMember },
    difficulties,
    rounds,
  };
  writeFileSync(path.join(HERE, 'data.json'), JSON.stringify(data, null, 1) + '\n');

  const ru = existsSync(path.join(HERE, 'ru.json')) ? JSON.parse(readFileSync(path.join(HERE, 'ru.json'), 'utf8')) : {};
  const missing = [...Object.entries(souvenirs), ...Object.entries(antiques), ...Object.entries(items).filter(([, v]) => v.src && v.en.length)].filter(([k, v]) => ru.texts?.[k]?.src !== v.src).map(([k]) => k);
  console.log(`balagan: build ${build}, ${heroes.length} heroes, ${Object.keys(souvenirs).length} souvenirs, ${Object.keys(antiques).length} relics, ${Object.keys(items).length} items, ${nodes.length} upgrades; ${missing.length} without a Russian text`);
  if (missing.length && process.argv.includes('--missing')) console.log(missing.join('\n'));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main().catch((e) => { console.error(e); process.exit(1); });
