import type { Build, FinalInventory } from '../data/dataset';
import type { ItemSuggestion } from './itemRules';
import type { TeamNeed } from './teamNeeds';
import { itemHasRole } from '../data/itemTags';

/**
 * "Ideal build" for your hero: boots + 6 slots in buying order.
 *
 *  1. Core — what this hero buys in ≥ 35% of games at this position/rank.
 *  2. Draft — up to 3 items for the enemy draft, only from what this hero
 *     buys (itemRules already filters that), with the reason. They may take
 *     the place of a weak core item (35–50%), never of solid core (≥ 50%).
 *     An asked-for upgrade takes its component's place (Orchid → Bloodthorn).
 *  3. Team — up to 2 of the remaining slots for what your team lacks
 *     (teamNeeds.ts: damage / control / saves), from what this hero buys.
 *  4. Situational — the hero's next most popular items fill the rest, the
 *     ones the team needs first.
 *
 * Components most players complete are replaced by the finished item (Yasha
 * → Manta, Perseverance → Battle Fury, Crystalys → Daedalus): a component
 * leaves the list when its upgrade is bought in at least half as many games.
 * Two upgrades of the same intermediate (Hurricane Pike and Hydra's Breath
 * both need Dragon Lance) are alternatives: only the more popular one stays —
 * unless winners hold both (FinalInventory.pairs): in ≥ 10% of games, or the
 * rarer one mostly together with the other.
 * So are the farming items (Radiance / Maelstrom-Mjollnir / Battle Fury) —
 * see FARM_ALTERNATIVES.
 * Aghanim's Shard / Blessing and boots do not take a slot; the shard is
 * reported separately (shown after the slots as "no slot"). Order = typical purchase minute.
 *
 * What may take a slot is decided by the item, not by the minute (itemStage):
 * cheap laning items (under 1000 gold: Wand, Bracer…) never; items bought for
 * the early game and usually sold later (Mask of Madness, Midas, Soul Ring…)
 * go to a separate "early game" row; bare parts of bigger items (Perseverance,
 * Oblivion Staff, Crystalys…) never stand in the final six on their own. A key
 * item bought early (Blink on Earthshaker at minute 11, Kaya and Meteor Hammer
 * on Invoker) is a slot like any other.
 *
 * What winners end with (FinalInventory: the six main slots at the end of won
 * high-rank games, when known): an item is core when it is bought OR held in
 * ≥ 35% of games (Mjollnir on Razor: bought 32%, held by 50% of winners);
 * items compete by purchases and holding together; an "early game" item that
 * most winners keep is a slot (Mask of Madness on Sven, Soul Ring on
 * Earthshaker); a slot shows the upgrade winners hold more often than the item
 * itself (Blink → Swift Blink); and items the purchase statistics do not track
 * (new ones: Starforge, Sabatons of Mordiggian) enter from the inventories.
 */
export type SlotKind = 'core' | 'draft' | 'team' | 'situational';

export interface IdealSlot {
  id: number;
  key: string;
  pct: number;
  minute: number;
  kind: SlotKind;
  suggestion?: ItemSuggestion;
  /** For kind 'team': the team need it answers. */
  need?: TeamNeed;
  /** Share of won high-rank games that end with it in the main slots (when known). */
  held?: number;
  /** Not in the purchase statistics — known only from the final inventories (minute estimated). */
  fromFinals?: boolean;
  /** A leveled item (Dagon 1–5): the level most of its buyers reach, and when. */
  upTo?: { level: number; minute: number; pct: number };
}

export interface IdealBuild {
  boots: { id: number; pct: number; minute: number } | null;
  /** Bought for the early game and usually sold or replaced later (MoM, Midas…): shown before the slots. */
  early: { id: number; key: string; pct: number; minute: number }[];
  /** Counter items this hero buys that this draft does not call for (shown
   *  apart with their condition, not in a slot). */
  onDemand: { id: number; key: string; pct: number; minute: number }[];
  slots: IdealSlot[];
  shard: { id: number; pct: number; minute: number } | null;
}

export const IDEAL = { finalMinGames: 50, finalNewMinPct: 0.1, finalUpgradeMinPct: 0.1, finalUpgradeMinutes: 4, effectPrior: 2000, effectCap: 10, effectScale: 20, slots: 6, corePct: 0.35, solidCorePct: 0.5, laningMinute: 12, laningCost: 1000, earlyMinPct: 0.2, earlyMax: 3, draftSlots: 3, teamSlots: 2, teamMinPct: 0.05, upgradeRatio: 0.5, shardMinPct: 0.1, onDemandMinPct: 0.05, togetherMinPct: 0.1, togetherRarePct: 0.04, togetherRareShare: 0.5 } as const;

/** Bought for the early game and usually sold or replaced once the core is done. */
export const TRANSITIONAL = new Set([
  'mask_of_madness', 'hand_of_midas', 'soul_ring', 'falcon_blade', 'essence_distiller', 'orb_of_corrosion',
  'urn_of_shadows', 'vanguard',
]);

/** Parts of bigger items: bought on the way, never a finished slot on their own. */
export const PARTS = new Set([
  'pers', 'oblivion_staff', 'lesser_crit', 'headdress', 'buckler', 'point_booster', 'soul_booster', 'ultimate_orb',
  'mystic_staff', 'reaver', 'eagle', 'relic', 'hyperstone', 'demon_edge', 'platemail', 'ogre_axe', 'blade_of_alacrity',
  'staff_of_wizardry', 'talisman_of_evasion', 'javelin', 'mithril_hammer', 'blitz_knuckles', 'vitality_booster',
  'energy_booster', 'cornucopia', 'tiara_of_selemene', 'ring_of_tarrasque', 'voodoo_mask', 'shadow_amulet', 'void_stone',
  'ring_of_health', 'broadsword', 'claymore', 'quarterstaff', 'chainmail', 'specialists_array', 'diadem', 'crown',
  'helm_of_iron_will', 'belt_of_strength', 'boots_of_elves', 'robe', 'gloves', 'lifesteal', 'blight_stone', 'wind_lace',
]);

/**
 * How much an item's effect (BuildItem[4]: win-rate points vs same-price
 * buyers at the same minute, scripts/stratz/builds.mjs) moves its popularity
 * when items compete: shrunk by the number of games (2 000 games count half),
 * capped at ±10 points, at most ×1.5 / ×0.5. It only nudges — it is a
 * correlation, and reactive items (BKB) look worse than they are — so core
 * (≥ 35%) stays decided by popularity alone.
 */
export function effectFactor(effect: number | undefined, games: number): number {
  if (effect == null || !(games > 0)) return 1;
  const shrunk = (effect * games) / (games + IDEAL.effectPrior);
  return 1 + Math.max(-IDEAL.effectCap, Math.min(IDEAL.effectCap, shrunk)) / IDEAL.effectScale;
}

/**
 * Where an item belongs in the ideal build:
 *   laning  cheap (under 1000 gold) — not a slot
 *   early   bought for the early game, sold later — the "early game" row
 *   part    a component of a bigger item — never a slot on its own
 *   main    may take one of the six slots
 * Without a known cost (an old index) the old rule stands: bought before
 * minute 12 = laning.
 */
export type ItemStage = 'laning' | 'early' | 'part' | 'main';
export function itemStage(key: string, cost: number | undefined, minute: number): ItemStage {
  if (PARTS.has(key)) return 'part';
  if (TRANSITIONAL.has(key)) return 'early';
  if (cost != null && cost > 0) return cost < IDEAL.laningCost ? 'laning' : 'main';
  return minute < IDEAL.laningMinute ? 'laning' : 'main';
}

const NO_SLOT = new Set(['aghanims_shard', 'ultimate_scepter_2']);

/** First big farming item: heroes go one way (Radiance OR Maelstrom/Mjollnir
 *  OR Battle Fury), rarely two. The data only has each item's own share, not
 *  how often they are bought together, so a non-core one of these is dropped
 *  when a more popular one is in the build. Two core ones (≥ 35%) both stay. */
/**
 * Items bought only as an answer to a specific enemy (MKB vs evasion, Pipe vs
 * magic burst, Spirit Vessel vs heals…). Unless the hero buys one in ≥ 35% of
 * games (core), it takes a slot only when the draft rules ask for it — never
 * as a filler — and is otherwise listed under "on demand" with its condition.
 * The value is the condition's string key (build.when.*).
 */
export const COUNTER_ONLY: Record<string, string> = {
  monkey_king_bar: 'evasion', nullifier: 'dispel', ghost: 'physical', heavens_halberd: 'physical',
  crimson_guard: 'physical', pipe: 'magic', lotus_orb: 'targeted', spirit_vessel: 'heal', mage_slayer: 'magic',
  aeon_disk: 'burst', sphere: 'targeted', gem: 'invis', dust: 'invis', ward_sentry: 'invis',
  // Break: worth its slot against heroes on passives (Bristleback, PA, Spectre…), not as a filler
  silver_edge: 'break',
};

export const FARM_ALTERNATIVES = new Set(['radiance', 'maelstrom', 'mjollnir', 'gleipnir', 'bfury']);

/**
 * Levels of one item (Dagon → dagon_2 … dagon_5): the same name, the key
 * with "_<n>". They are one slot upgraded in place, not new items — unlike
 * Boots of Travel 2 or Aghanim's Blessing, which have names of their own.
 * Returns the base key and the level, or null.
 */
export function itemLevel(key: string, itemOf: (id: number) => [string, string, string[]?] | undefined, idOfKey: (k: string) => number | undefined): { base: string; level: number } | null {
  const m = /^(.+)_([2-9])$/.exec(key);
  if (!m) return null;
  const baseId = idOfKey(m[1]);
  const selfId = idOfKey(key);
  if (baseId == null || selfId == null) return null;
  return itemOf(baseId)?.[1] === itemOf(selfId)?.[1] ? { base: m[1], level: Number(m[2]) } : null;
}

/** Final shares with the levels of an item (dagon_2…) added to its base (dagon). */
function heldByBase(final: FinalInventory, itemOf: (id: number) => [string, string, string[]?] | undefined, build: Build): Map<number, number> {
  const ids = [...build.items.map((x) => x[0]), ...final.items.map((x) => x[0])];
  const idOfKey = (k: string) => ids.find((id) => itemOf(id)?.[0] === k);
  const out = new Map<number, number>();
  for (const [id, h] of final.items) {
    const lv = itemLevel(itemOf(id)?.[0] ?? '', itemOf, idOfKey);
    const to = lv ? idOfKey(lv.base) ?? id : id;
    out.set(to, Math.min(1, (out.get(to) ?? 0) + h));
  }
  return out;
}

export function idealBuild(
  build: Build,
  /** itemId → [key, name, components?] (builds index). */
  itemOf: (id: number) => [string, string, string[]?] | undefined,
  suggestions: ItemSuggestion[] = [],
  /** What your team lacks (teamNeeds.ts): up to 2 slots go to items for it. */
  needs: TeamNeed[] = [],
  /** itemId → gold cost (builds index); unknown → the old minute rule. */
  costOf: (id: number) => number | undefined = () => undefined,
  /** What winners of this hero/position end with; too few games → ignored. */
  final?: FinalInventory,
): IdealBuild {
  const key = (id: number) => itemOf(id)?.[0] ?? '';
  const comps = (id: number) => itemOf(id)?.[2] ?? [];
  // Levels of one item (Dagon 3, Dagon 5) are held as separate ids: they
  // count for the base item, which is what the build lists.
  const heldMap = final && final.n >= IDEAL.finalMinGames ? heldByBase(final, itemOf, build) : null;
  const held = (id: number) => heldMap?.get(id) ?? 0;
  const stage = (x: Build['items'][number]) => {
    const s = itemStage(key(x[0]), costOf(x[0]), x[2]);
    // bought for the early game, but most winners still have it at the end
    return s === 'early' && held(x[0]) >= IDEAL.corePct ? 'main' : s;
  };
  // popularity nudged by the item's effect, and — when known — averaged with
  // how often winners hold it at the end: decides between alternatives
  const score = (x: Build['items'][number]) => {
    const bought = x[1] * effectFactor(x[4], x[1] * build.m);
    return heldMap ? (bought + held(x[0])) / 2 : bought;
  };
  // core / solid core: bought or held by that many
  const share = (x: Build['items'][number]) => Math.max(x[1], held(x[0]));
  // Items winners hold that the purchase statistics do not have (new items
  // STRATZ does not track yet): their share is the held share, the minute an
  // estimate — a few minutes after the latest of their components.
  const bought = new Set([...build.items, ...build.boots].map((x) => x[0]));
  const fromFinals: Build['items'] = [...(heldMap ?? [])]
    .filter(([id, s]) => s >= IDEAL.finalNewMinPct && !bought.has(id) && itemOf(id) && (costOf(id) ?? 0) >= IDEAL.laningCost)
    .map(([id, s]) => {
      const after = comps(id).map((c) => build.items.find((x) => key(x[0]) === c)?.[2] ?? build.boots.find((x) => key(x[0]) === c)?.[2] ?? 0);
      const minute = Math.max(0, ...after);
      return [id, s, minute ? minute + IDEAL.finalUpgradeMinutes : Math.round(Math.max(...build.items.map((x) => x[2]), 30)), 0];
    });
  const synthetic = new Set(fromFinals.map((x) => x[0]));
  // Levels of one item take one slot: the base row stays (first purchase,
  // its share), the levels go into `upTo` — the highest level at least half
  // of its buyers reach.
  const idOfKey = (k: string) => build.items.find((x) => key(x[0]) === k)?.[0];
  const levels = new Map<string, { level: number; pct: number; minute: number }[]>();
  const items = [...build.items, ...fromFinals].filter((x) => {
    const lv = itemLevel(key(x[0]), itemOf, idOfKey);
    if (!lv) return true;
    levels.set(lv.base, [...(levels.get(lv.base) ?? []), { level: lv.level, pct: x[1], minute: x[2] }]);
    return false;
  });
  const upToOf = (id: number) => {
    const row = build.items.find((x) => x[0] === id);
    const ls = levels.get(key(id));
    if (!row || !ls) return undefined;
    const reached = ls.filter((l) => l.pct >= row[1] * IDEAL.upgradeRatio).sort((a, b) => b.level - a.level)[0];
    return reached ? { level: reached.level, minute: reached.minute, pct: reached.pct } : undefined;
  };
  const allLater = items.filter((x) => (stage(x) === 'main' || stage(x) === 'part') && !NO_SLOT.has(key(x[0])));
  // Intermediate items: bought on their own here and part of another recipe
  // (Dragon Lance, Maelstrom, Yasha, Kaya…). Cheap parts are not: buying a
  // second Perseverance for Linken's after Battle Fury is normal.
  const boughtKeys = new Set(allLater.filter((x) => !PARTS.has(key(x[0]))).map((x) => key(x[0])));
  // …and any item that has a recipe of its own, however cheap: Urn of Shadows
  // (875 gold, a laning item) goes into Spirit Vessel OR Essence Distiller.
  const known = [...build.start, ...build.items, ...build.boots, ...fromFinals].map((x) => x[0]);
  const recipeKeys = new Set(known.filter((id) => comps(id).some(Boolean) && !PARTS.has(key(id))).map(key));
  const intermediate = (c: string) => boughtKeys.has(c) || recipeKeys.has(c);
  // …unless winners do hold both (Manta with Sange and Yasha: a second Yasha
  // is bought): then each is an item of its own.
  const together = new Map((heldMap ? final?.pairs ?? [] : []).flatMap(([a, b, sh]) => [[`${a},${b}`, sh], [`${b},${a}`, sh]]));
  // Both: in ≥ 10% of games (Chen: Vladmir's with Arcane Boots 13%), or a
  // rarer item that is mostly held with the other (Dawnbreaker: Abyssal 11%,
  // 10% of games with Harpoon too).
  const heldTogether = (a: number, b: number) => {
    const t = together.get(`${a},${b}`) ?? 0;
    return t >= IDEAL.togetherMinPct || (t >= IDEAL.togetherRarePct && t >= IDEAL.togetherRareShare * Math.min(held(a), held(b)));
  };
  /** Both are built from the same intermediate: one of them, not both. */
  const rivals = (a: number, b: number) => a !== b && comps(a).some((c) => intermediate(c) && comps(b).includes(c)) && !heldTogether(a, b);
  // Alternative upgrades of one intermediate (Dragon Lance → Hurricane Pike
  // OR Hydra's Breath) need it twice to have both: keep the stronger one —
  // popularity nudged by the effect (effectFactor).
  const later = allLater.filter((x) => !allLater.some((y) => y !== x
    && (score(y) > score(x) || (score(y) === score(x) && y[0] < x[0]))
    && rivals(x[0], y[0])));

  // Drop a component when its upgrades together are bought by at least half
  // as many: Dragon Lance 86% → Pike 42% + Hydra 28% = 70% (each alone is
  // under half). Upgrades left out as alternatives count too — Specialist's
  // Array leads to Hydra's Breath, and without Hydra it is a path not taken.
  const isCompleted = (k: string, pct: number) => allLater
    .filter((y) => comps(y[0]).includes(k))
    .reduce((sum, y) => sum + y[1], 0) >= pct * IDEAL.upgradeRatio;
  const finished = later.filter((x) => !isCompleted(key(x[0]), x[1]));
  const farm = finished.filter((x) => FARM_ALTERNATIVES.has(key(x[0])));
  // A component that stayed (its upgrade is rare: Skull Basher 41% vs Abyssal
  // 19%) already fills that slot — the upgrade is the same slot later, not
  // another item, so it does not get a slot of its own.
  // A bare part (Crystalys without Daedalus) is no slot: then its upgrade,
  // however rare, is what the slot is for.
  const keptKeys = new Set(finished.filter((x) => !PARTS.has(key(x[0]))).map((x) => key(x[0])));
  const pool = finished.filter((x) => !PARTS.has(key(x[0])))
    .filter((x) => !FARM_ALTERNATIVES.has(key(x[0])) || share(x) >= IDEAL.corePct
    || !farm.some((y) => y !== x && (score(y) > score(x) || (score(y) === score(x) && y[0] < x[0]))))
    .filter((x) => !comps(x[0]).some((c) => keptKeys.has(c)));

  // What the draft asks for (itemRules: only items this hero buys). It is
  // looked up in everything bought later, not only in `pool`: an upgrade the
  // hero rarely completes (Bloodthorn 10% after Orchid 24%) is left out of
  // `pool` because its component "holds the slot" — but when the draft asks
  // for the upgrade, the upgrade is what goes into the slot, and its
  // components leave the build (the slot is the same item, finished).
  const coreMinutes = pool.filter((x) => share(x) >= IDEAL.corePct).map((x) => x[2]).sort((a, b) => a - b);
  const coreMinute = coreMinutes.length ? coreMinutes[Math.floor(coreMinutes.length / 2)] : 25;
  const draft = suggestions
    .map((s) => ({
      s,
      // the item itself; else the upgrade this hero completes it into (Force
      // Staff → Hurricane Pike already is a Force Staff); else the rare upgrade itself
      x: pool.find((p) => key(p[0]) === s.key)
        ?? pool.find((p) => comps(p[0]).includes(s.key))
        ?? allLater.find((p) => key(p[0]) === s.key)
        // an item this hero's build lacks (MKB on Razor vs evasion): no share,
        // its minute the middle of the core's
        ?? (s.rare && s.id != null && itemOf(s.id) ? ([s.id, 0, coreMinute, 0] as (typeof pool)[number]) : undefined),
    }))
    .filter((d): d is { s: ItemSuggestion; x: (typeof pool)[number] } => !!d.x)
    .filter((d, i, all) => all.findIndex((o) => o.x[0] === d.x[0]) === i)
    .slice(0, IDEAL.draftSlots);
  const replacedByDraft = new Set(draft.flatMap((d) => comps(d.x[0])));
  // An item built from the same intermediate as a draft item is its
  // alternative (Essence Distiller when the draft asks for Spirit Vessel —
  // both need the Urn): the draft item takes that slot.
  const draftRival = (x: (typeof pool)[number]) => draft.some((d) => rivals(x[0], d.x[0]));

  const chosen = new Map<number, IdealSlot>();
  const add = (x: (typeof pool)[number], kind: SlotKind, suggestion?: ItemSuggestion, need?: TeamNeed) => {
    if (chosen.size >= IDEAL.slots || chosen.has(x[0])) return;
    if (kind !== 'draft' && (replacedByDraft.has(key(x[0])) || draftRival(x))) return;
    chosen.set(x[0], {
      id: x[0], key: key(x[0]), pct: x[1], minute: x[2], kind, suggestion, need, upTo: upToOf(x[0]),
      ...(heldMap ? { held: held(x[0]) } : {}), ...(synthetic.has(x[0]) ? { fromFinals: true } : {}),
    });
  };
  const needOf = (x: (typeof pool)[number]) => needs.find((n) => itemHasRole(key(x[0]), n.role));

  const byPct = [...pool].filter((x) => !replacedByDraft.has(key(x[0])) && !draftRival(x)).sort((a, b) => share(b) - share(a) || b[1] - a[1]);
  const core = byPct.filter((x) => share(x) >= IDEAL.corePct);
  // Solid core (≥ 50%: BKB, the main damage) is never displaced; draft items
  // take the free slots and then those of the weakest core (35–50%).
  const solid = core.filter((x) => share(x) >= IDEAL.solidCorePct);
  const room = Math.max(0, IDEAL.slots - solid.length);
  const draftFit = draft.slice(0, room);
  solid.forEach((x) => add(x, 'core'));
  core.filter((x) => share(x) < IDEAL.solidCorePct).slice(0, room - draftFit.length).forEach((x) => add(x, 'core'));
  draftFit.forEach(({ s, x }) => add(x, 'draft', s));
  // Team slots: the slots left after core and draft (core is never displaced)
  // go first to items this hero buys (≥ 5%) that answer what the team lacks.
  byPct
    .filter((x) => share(x) < IDEAL.corePct && x[1] >= IDEAL.teamMinPct && needOf(x) && !(key(x[0]) in COUNTER_ONLY))
    .slice(0, IDEAL.teamSlots)
    .forEach((x) => add(x, 'team', undefined, needOf(x)));
  // the rest: popular items, the ones the team needs first
  // the rest: popular items, the ones the team needs first — never a
  // counter-only item the draft did not ask for
  const filler = (x: (typeof pool)[number]) => !(key(x[0]) in COUNTER_ONLY);
  [...byPct].filter(filler).sort((a, b) => (needOf(b) ? 1.5 : 1) * score(b) - (needOf(a) ? 1.5 : 1) * score(a)).forEach((x) => add(x, 'situational'));
  const onDemand = byPct
    .filter((x) => !filler(x) && !chosen.has(x[0]) && x[1] >= IDEAL.onDemandMinPct)
    .map((x) => ({ id: x[0], key: key(x[0]), pct: x[1], minute: x[2] }));

  // The upgrade winners end with more often than the item itself takes its
  // slot (Blink Dagger → Swift Blink): the same slot, finished.
  if (heldMap) {
    const shown = new Set([...chosen.values()].map((sl) => sl.id));
    for (const [id, sl] of [...chosen]) {
      const up = [...heldMap]
        .filter(([u, h]) => h >= IDEAL.finalUpgradeMinPct && h > held(id) && !shown.has(u) && itemOf(u) && comps(u).includes(sl.key)
          && ![...chosen.values()].some((o) => o.id !== sl.id && rivals(u, o.id)))
        .sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
      if (!up) continue;
      shown.add(up[0]);
      const row = items.find((x) => x[0] === up[0]);
      chosen.set(id, {
        ...sl, id: up[0], key: key(up[0]), pct: Math.max(row?.[1] ?? 0, up[1]), minute: Math.max(row?.[2] ?? 0, sl.minute), held: up[1], upTo: undefined,
        ...(row && !synthetic.has(up[0]) ? { fromFinals: undefined } : { fromFinals: true }),
      });
    }
  }

  const upgraded = build.boots.filter(([id]) => key(id) !== 'boots');
  const b = (upgraded.length ? upgraded : build.boots)[0];
  const shardRow = build.items.find((x) => key(x[0]) === 'aghanims_shard');

  const early = items
    // not the alternative of a slot (Essence Distiller when Spirit Vessel holds one)
    .filter((x) => stage(x) === 'early' && x[1] >= IDEAL.earlyMinPct && !NO_SLOT.has(key(x[0])) && ![...chosen.values()].some((o) => rivals(x[0], o.id)))
    .sort((a, c) => c[1] - a[1])
    .slice(0, IDEAL.earlyMax)
    .sort((a, c) => a[2] - c[2])
    .map((x) => ({ id: x[0], key: key(x[0]), pct: x[1], minute: x[2] }));

  return {
    boots: b ? { id: b[0], pct: b[1], minute: b[2] } : null,
    early,
    onDemand,
    slots: [...chosen.values()].sort((a, b) => a.minute - b.minute),
    // Purchases only: a shard from a Tormentor is free and invisible here, so
    // the real share is higher — a low bar, and the UI says so.
    shard: shardRow && shardRow[1] >= IDEAL.shardMinPct ? { id: shardRow[0], pct: shardRow[1], minute: shardRow[2] } : null,
  };
}

/** One purchase in the buying order. */
export interface BuyStep {
  id: number;
  key: string;
  minute: number;
  /** boots / early: before the core; part: an item bought on its own and upgraded later (Maelstrom);
   *  upgrade: the slot finished from that part (Mjollnir); item: a slot bought whole;
   *  shard: Aghanim's Shard (no slot), at its typical minute among the big items. */
  kind: 'boots' | 'early' | 'part' | 'upgrade' | 'item' | 'shard';
  /** For an upgrade: the part it is built from. */
  from?: number;
  /** Moved earlier for this draft (urgentItems: BKB against a lot of control). */
  urgent?: boolean;
}

/** A part is a step of its own when it is bought alone by this many of the hero's players. */
export const BUY_PART_MIN_PCT = 0.15;

/**
 * The order to buy the ideal build in: boots and early items, then the slots
 * by their typical minute — a slot whose intermediate the hero buys on its
 * own first (Maelstrom → Mjollnir, Yasha → Sange and Yasha) as two steps,
 * the part at its minute and the upgrade at the slot's. Items this draft
 * needs early (urgent: BKB against a lot of control) go right after the
 * first big purchase, and the first item is finished before the next is
 * started: Maelstrom → BKB → Mjollnir → Yasha → Sange and Yasha.
 */
export function buyOrder(
  ib: IdealBuild,
  build: Build,
  itemOf: (id: number) => [string, string, string[]?] | undefined,
  costOf: (id: number) => number | undefined = () => undefined,
  urgent: ReadonlySet<string> = new Set(),
): BuyStep[] {
  const key = (id: number) => itemOf(id)?.[0] ?? '';
  const steps: BuyStep[] = [];
  if (ib.boots) steps.push({ id: ib.boots.id, key: key(ib.boots.id), minute: ib.boots.minute, kind: 'boots' });
  for (const e of ib.early) steps.push({ id: e.id, key: e.key, minute: e.minute, kind: 'early' });
  const used = new Set<number>();
  for (const sl of ib.slots) {
    const comps = itemOf(sl.id)?.[2] ?? [];
    const part = build.items
      .filter((x) => comps.includes(key(x[0])) && !used.has(x[0]) && x[1] >= BUY_PART_MIN_PCT && x[2] < sl.minute
        && itemStage(key(x[0]), costOf(x[0]), x[2]) === 'main')
      .sort((a, b) => b[1] - a[1])[0];
    if (part) {
      used.add(part[0]);
      steps.push({ id: part[0], key: key(part[0]), minute: part[2], kind: 'part' });
      steps.push({ id: sl.id, key: sl.key, minute: sl.minute, kind: 'upgrade', from: part[0] });
    } else steps.push({ id: sl.id, key: sl.key, minute: sl.minute, kind: 'item' });
  }
  // the shard takes no slot but is a purchase like the others: in the order at its typical minute
  if (ib.shard) steps.push({ id: ib.shard.id, key: key(ib.shard.id) || 'aghanims_shard', minute: ib.shard.minute, kind: 'shard' });
  const rank = (k: BuyStep['kind']) => (k === 'early' || k === 'boots' ? 0 : 1);
  steps.sort((a, b) => rank(a.kind) - rank(b.kind) || a.minute - b.minute || (a.kind === 'part' ? -1 : b.kind === 'part' ? 1 : 0));
  // urgent items: right after the first big purchase
  const big = (x: BuyStep) => x.kind === 'part' || x.kind === 'item' || x.kind === 'upgrade';
  for (const k of urgent) {
    const i = steps.findIndex((x) => x.key === k && x.kind !== 'part');
    const first = steps.findIndex(big);
    if (i < 0 || first < 0 || i <= first + 1) continue;
    const [step] = steps.splice(i, 1);
    steps.splice(first + 1, 0, { ...step, urgent: true });
  }
  // the first big item is finished before the next one is started: its
  // upgrade comes right after it (and after what was moved up for the draft)
  const first = steps.findIndex(big);
  if (first >= 0 && steps[first].kind === 'part') {
    const u = steps.findIndex((x) => x.kind === 'upgrade' && x.from === steps[first].id);
    let at = first + 1;
    while (at < steps.length && steps[at].urgent) at++;
    if (u > at) steps.splice(at, 0, steps.splice(u, 1)[0]);
  }
  return steps;
}
