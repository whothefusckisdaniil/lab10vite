import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs build scripts
import { parseKV1, parseKV3, locTokens } from './balagan/kv.mjs';
// @ts-expect-error plain .mjs build scripts
import { fill, values, stats } from './balagan/import.mjs';
// @ts-expect-error plain .mjs build scripts
import { addPlayer, buildOf, earlyAbilities, keepSouvenirs, newDay, BUILD_RULE, sumSouvenirs, idMaps, metaSouvenirs, parseVBKV, sumDays, pointBucket, sumTotals, totalsTodo, TOTALS_FROM, encodeIds, decodeIds, stratzPlayer } from './balagan/stats.mjs';
// @ts-expect-error plain .mjs build scripts
import { sameEffectGroups, oneOfEach, levelSlots, souvStyle, sharedFor, modeShift, partsOf, balaganSlugs, heroStyles, styleWeights, restWeights, pointsOf, POINT_RUNS, loadBalagan, takesAfter, TAKE_RUNS, makeBalagan, MIN_RUNS, renderBalaganHero, renderBalaganHub, renderBalaganRelics, renderBalaganSouvenirs, renderBalaganUpgrades, renderBalaganGuide, withLocalIcons, clampStats, RELIC_STATS } from './seo/balagan.mjs';

const data = JSON.parse(readFileSync('scripts/balagan/data.json', 'utf8'));
const ru = JSON.parse(readFileSync('scripts/balagan/ru.json', 'utf8'));
const nums = (s: string) => (s.match(/\d+(\.\d+)?/g) ?? []).sort().join(',');

describe('Valve text formats', () => {
  it('reads KV1: nesting, comments, platform tags, first value wins', () => {
    const kv = parseKV1('"A"\n{\n // note\n "x" "1" [$WIN32]\n "x" "2"\n "B" { "y" "a \\"q\\"" }\n}');
    expect(kv).toEqual({ A: { x: '1', B: { y: 'a "q"' } } });
    expect(locTokens('﻿"lang"{"Tokens"{"Foo_Bar" "Baz"}}').get('foo_bar')).toBe('Baz');
  });

  it('reads KV3: objects, arrays with trailing commas, typed strings, numbers', () => {
    const kv = parseKV3('<!-- kv3 encoding:text -->\n{\n a = 1\n b = [ "x", "y", ]\n c = { d = true e = panorama:"file://p.svg" f = -2.5 }\n // c\n}');
    expect(kv).toEqual({ a: 1, b: ['x', 'y'], c: { d: true, e: 'file://p.svg', f: -2.5 } });
  });

  it('fills a tooltip with its values and splits it at headings', () => {
    const v = values({ AbilityCooldown: '3.0', AbilityValues: { dmg: { value: '10 20' }, pct: '25' } });
    expect(v).toEqual({ abilitycooldown: '3', dmg: '10/20', pct: '25' });
    expect(fill('<h1>Active: Go</h1>Deals %dmg% and %pct%%% every %AbilityCooldown%s.<br>100%% sure', v)).toEqual([{ h: 'Active: Go', t: 'Deals 10/20 and 25% every 3s.\n100% sure' }]);
  });
});

describe('the Midway of Madness data', () => {
  it('has every hero with a full set, and every reference resolves', () => {
    expect(data.heroes).toHaveLength(31);
    for (const h of data.heroes) {
      expect(h.antiques.length, h.key).toBeGreaterThanOrEqual(10);
      expect(h.souvenirs.length, h.key).toBeGreaterThanOrEqual(10);
      for (const k of h.antiques) expect(data.antiques[k], k).toBeTruthy();
      for (const k of [...h.souvenirs, ...h.flex]) expect(data.souvenirs[k], k).toBeTruthy();
      for (const a of h.abilities) expect(data.abilities[a], a).toBeTruthy();
      expect(Object.keys(h.byAbility).length, `${h.key}: souvenirs by ability`).toBeGreaterThanOrEqual(2);
    }
    expect(data.heroes.filter((h: { free: boolean }) => h.free).length).toBe(9);
    expect(data.tree.nodes).toHaveLength(64);
    expect(data.tree.branches).toHaveLength(8);
    expect(data.rounds).toHaveLength(15);
  });

  it('leaves no tooltip placeholder unfilled', () => {
    for (const [k, v] of Object.entries<{ en?: { h?: string; t: string }[] }>({ ...data.souvenirs, ...data.antiques, ...data.items })) {
      for (const b of v.en ?? []) expect(`${b.h ?? ''} ${b.t}`, k).not.toMatch(/%[a-z_]+%/i);
    }
  });

  // a text the game changed shows its English until ru.json catches up (the daily import may bring one)
  it('has a Russian text for nearly every souvenir and relic, with the same numbers', () => {
    // shop items whose text is the mode's own (its numbers differ from the client's) are ours too
    const items = Object.entries<{ src?: string; en?: { h?: string; t: string }[] }>(data.items).filter(([, v]) => v.src && v.en?.length);
    const all = [...Object.entries<{ src: string; en: { h?: string; t: string }[] }>({ ...data.souvenirs, ...data.antiques }), ...items] as [string, { src: string; en: { h?: string; t: string }[] }][];
    const current = all.filter(([k, v]) => ru.texts[k]?.src === v.src);
    expect(current.length / all.length).toBeGreaterThanOrEqual(0.9);
    for (const [k, v] of current) {
      const t = ru.texts[k];
      expect(t.ru).toHaveLength(v.en.length);
      t.ru.forEach((b: { h?: string; t: string }, i: number) => expect(nums(`${b.h ?? ''} ${b.t}`), k).toBe(nums(`${v.en[i].h ?? ''} ${v.en[i].t}`)));
    }
  });
});

describe('item stats from the game\'s tooltips', () => {
  it('reads "+$var", "%+$var" and spelled-out "%+Label" lines', () => {
    const en = new Map([['dota_tooltip_ability_item_x_bonus_damage', '+$damage'], ['dota_tooltip_ability_item_x_attack_lifesteal', '%+$lifesteal'], ['dota_tooltip_ability_item_x_slow_resistance', '%+Slow Resistance'], ['dota_tooltip_ability_item_x_zero', '+$damage']]);
    const abilEn = new Map([['dota_ability_variable_damage', 'Damage'], ['dota_ability_variable_lifesteal', 'Lifesteal'], ['dota_tooltip_ability_item_y_slow_res', '%+Slow Resistance']]);
    const abilRu = new Map([['dota_ability_variable_damage', 'к урону'], ['dota_ability_variable_lifesteal', 'к вампиризму'], ['dota_tooltip_ability_item_y_slow_res', '%+ к сопротивлению замедлениям']]);
    expect(stats('item_x', { bonus_damage: 45, attack_lifesteal: 20, slow_resistance: 30, zero: 0 }, en, abilEn, abilRu)).toEqual([
      { v: '+45', en: 'Damage', ru: 'к урону' }, { v: '+20%', en: 'Lifesteal', ru: 'к вампиризму' }, { v: '+30%', en: 'Slow Resistance', ru: 'к сопротивлению замедлениям' }]);
  });

  it('Paladin Sword shows its lifesteal', () => {
    const p = JSON.parse(readFileSync('scripts/balagan/data.json', 'utf8')).antiques.item_dc_paladin_sword;
    expect(p.stats.map((x: { v: string; ru: string }) => `${x.v} ${x.ru}`)).toContain('+20% к вампиризму');
  });
});

describe('what a hero page suggests', () => {
  it('levels only as the game allows: an ability\'s r-th point needs hero level 2r − 1', () => {
    // the most common ability at every point is A, which nobody can play
    const slots = [{ A: 9, B: 1 }, { A: 8, B: 5 }, { A: 7, C: 6 }, { A: 6, B: 2 }, { A: 9 }, { A: 5, C: 4 }];
    expect(levelSlots(slots)).toEqual(['A', 'B', 'A', 'B', 'A', 'C']);
    const m = loadBalagan('.');
    for (const h of m.list) for (const B of Object.values<{ slots: (string | null)[] }>(h.st.builds)) {
      const rank: Record<string, number> = {};
      B.slots.forEach((a, i) => { if (!a) return; rank[a] = (rank[a] ?? 0) + 1; expect(rank[a], `${h.key} point ${i + 1}`).toBeLessThanOrEqual(Math.ceil((i + 1) / 2)); });
    }
  });

  it('never suggests two items with the same effect (Vladmir\'s Offering and Satanic) or two pairs of boots', () => {
    expect(oneOfEach([{ k: 'item_satanic' }, { k: 'item_bkb' }, { k: 'item_vladmir' }, { k: 'item_lifesteal' }]).map((x) => x.k)).toEqual(['item_satanic', 'item_bkb']);
    // one way to move: two Blinks, Wind Waker and Caduceus were Invoker's build
    expect(oneOfEach([{ k: 'item_wind_waker' }, { k: 'item_arcane_blink' }, { k: 'item_overwhelming_blink' }, { k: 'item_bloodthorn' }, { k: 'item_caduceus' }]).map((x) => x.k)).toEqual(['item_wind_waker', 'item_bloodthorn']);
    const m = loadBalagan('.');
    // one Dragon Lance goes into one item: Hydra's Breath and Ballista are alternatives
    expect(oneOfEach([{ k: 'item_hydras_breath' }, { k: 'item_greater_crit' }, { k: 'item_dc_ballista' }], m.data).map((x) => x.k)).toEqual(['item_hydras_breath', 'item_greater_crit']);
    for (const h of m.list) for (const [a, B] of Object.entries<{ items: { k: string }[] }>(h.st.builds)) {
      const seen = new Map<string | number, string>();
      for (const x of B.items) for (const g of sameEffectGroups(m.data, x.k)) {
        expect(seen.get(g), `${h.key} ${a}: ${x.k} with ${seen.get(g)}`).toBeUndefined();
        seen.set(g, x.k);
      }
    }
  });

  // a build of one run showed that player's inventory (Bex: Wand of the Brine, Dagon)
  it('fills every build\'s shop, a build of a few runs with the hero\'s items', () => {
    const m = loadBalagan('.');
    for (const h of m.list) for (const [a, B] of Object.entries<{ n: number; items: { k: string }[] }>(h.st.builds)) {
      expect(B.items.length, `${h.key} ${a}`).toBeGreaterThanOrEqual(6);
    }
  });

  it('tells what a shared souvenir works on, and offers those that suit the build', () => {
    expect(souvStyle('Your attacks have a 15% chance to critically strike.')).toEqual({ atk: 1 });
    expect(souvStyle('After an ability is cast, it has a 25% chance to be refreshed.')).toEqual({ spell: 2 });
    expect(souvStyle('The first 2 shop re-rolls each stage are free.')).toEqual({});
    const m = loadBalagan('.');
    const largo = m.hero.get('largo');
    // Stomping Metronome names Frogstomp too, not only Amphibian Rhapsody
    expect(largo.forAbility.largo_frogstomp ?? Object.values(largo.forAbility).find((x: string[]) => x.includes('item_dark_carnival_relic_frogling_flippers'))).toContain('item_dark_carnival_relic_stomping_metronome');
    const atk = sharedFor(m, m.hero.get('sniper'), { atk: 1 });
    expect(atk.length).toBe(3);
    for (const x of atk) expect(x.kind).toBe('atk');
    // a melee-only souvenir is not offered to a ranged hero
    expect(sharedFor(m, m.hero.get('sniper'), { atk: 0.5, spell: 0.5 }).map((x: { k: string }) => x.k)).not.toContain('item_dark_carnival_relic_admirals_cutlass');
  });
});

describe('runs from STRATZ', () => {
  it('keeps the queue small: sorted ids as base-36 deltas', () => {
    const ids = [9141010015, 9141009960, 9141010200, 9141009960 + 36];
    const s = encodeIds(ids);
    expect(s.split(',').slice(1)).toEqual(['10', 'j', '55']);
    expect(decodeIds(s)).toEqual([...ids].sort((a, b) => a - b));
    expect(decodeIds('')).toEqual([]);
  });

  it('reads a STRATZ player as OpenDota\'s: the result, final items and leveling in time order', () => {
    const m = { didRadiantWin: false, players: [] };
    const p = { heroId: 104, isRadiant: true, item0Id: 50, item1Id: null, item2Id: 162, item3Id: 0, item4Id: 0, item5Id: 0, backpack0Id: 8, abilities: [{ abilityId: 7, time: 300, level: 3 }, { abilityId: 5, time: 10, level: 1 }, { abilityId: 6, time: 120, level: 2 }] };
    expect(stratzPlayer(m, p)).toEqual({ hero_id: 104, win: 0, item_0: 50, item_1: 0, item_2: 162, item_3: 0, item_4: 0, item_5: 0, backpack_0: 8, backpack_1: 0, backpack_2: 0, ability_upgrades_arr: [5, 6, 7] });
    expect(stratzPlayer({ didRadiantWin: true }, p).win).toBe(1);
  });
});

describe('runs since the launch', () => {
  it('fetches every complete day once, and again when it was read too soon after its end', () => {
    const day = (d: string) => Date.parse(`${d}T00:00:00Z`) / 1000;
    const now = day('2026-12-04') + 3600; // Dec 4, 01:00 UTC: Dec 1–3 are complete
    expect(TOTALS_FROM).toBe('2026-12-01');
    expect(totalsTodo({}, now)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
    const done = { n: 0, w: 0, heroes: {}, at: day('2026-12-03') + 86400 * 2 };
    const early = { n: 4, w: 2, heroes: {}, at: day('2026-12-04') + 600 }; // Dec 3 read 10 minutes after it ended
    expect(totalsTodo({ '2026-12-01': done, '2026-12-02': done, '2026-12-03': early }, now)).toEqual(['2026-12-03']);
  });

  it('sums the heroes over the days and counts a run once (4 heroes in it)', () => {
    const T = sumTotals({
      '2026-12-02': { n: 0, w: 0, heroes: {} },
      '2026-12-03': { n: 8, w: 4, heroes: { axe: [2, 1], lina: [6, 3] } },
      '2026-12-04': { n: 4, w: 0, heroes: { axe: [4, 0] } },
    });
    expect(T).toMatchObject({ n: 3, from: '2026-12-03', to: '2026-12-04', heroes: { axe: [6, 1], lina: [6, 3] } });
    expect(T.w).toBeCloseTo(4 / 12);
    expect(T.days).toEqual([{ d: '2026-12-03', n: 2, w: 0.5 }, { d: '2026-12-04', n: 1, w: 0 }]);
  });

  it('finds the day the mode got harder, and nothing in noise', () => {
    const days = ['03', '04', '05', '06', '07', '08', '09', '10', '11', '12'].map((d, i) => ({ d: `2026-12-${d}`, n: 100, w: i < 6 ? 0.56 : i === 6 ? 0.45 : 0.33 }));
    const S = modeShift(days);
    expect(S?.day).toBe('2026-12-09');
    expect(S?.before).toBeCloseTo(0.56);
    expect(S?.after).toBeCloseTo(0.33);
    expect(modeShift(days.map((x, i) => ({ ...x, w: 0.4 + (i % 2) * 0.03 })))).toBeNull();
  });
});

describe('the Midway of Madness pages', () => {
  const m = loadBalagan('.');

  it('knows what a shop item is made of, and offers no substitute that is a part of a main item or made from one', () => {
    expect([...partsOf(data, 'item_hydras_breath')]).toContain('item_dragon_lance');
    expect(partsOf(data, 'item_treads_of_ermacor').has('item_power_treads')).toBe(true);
    for (const h of m.list) {
      for (const lang of ['ru', 'en']) {
        const html: string = renderBalaganHero(m, h.key, lang);
        for (const panel of html.split('class="bz-panel"').slice(1)) {
          const keys = (part: string) => [...part.matchAll(/data-card="c-([a-z0-9_]+)"/g)].map((x) => `item_${x[1]}`);
          const [main, rest = ''] = panel.split('bz-shop six alt');
          const mainKeys = keys(main.split('bz-shop six')[1] ?? ''), altKeys = keys(rest.split('</div>')[0]);
          for (const a of altKeys) for (const k of mainKeys) {
            expect(partsOf(data, k).has(a), `${h.key}: ${a} goes into ${k}`).toBe(false);
            expect(partsOf(data, a).has(k), `${h.key}: ${a} is made from ${k}`).toBe(false);
          }
        }
        // every item that opens a card has its card on the page
        for (const id of new Set([...html.matchAll(/data-card="([^"]+)"/g)].map((x) => x[1]))) expect(html, `${h.key} ${id}`).toContain(`<template id="${id}">`);
      }
    }
  });

  it('link every hero from the hub, in both languages', () => {
    for (const lang of ['ru', 'en']) {
      const html = renderBalaganHub(m, lang);
      for (const h of m.list) expect(html).toContain(`href="${lang === 'ru' ? '/ru' : ''}/balagan/${h.slug}"`);
    }
    expect(balaganSlugs(m)).toHaveLength(5 + 31);
  });

  it('put the builds, relics and FAQ on a hero page', () => {
    const html = renderBalaganHero(m, 'legion_commander', 'ru');
    expect(html).toContain('<title>Legion Commander (');
    expect(html).toContain('<h1>Legion Commander в Балагане безумия');
    expect(html).toContain('Bronze Legion Emblem');
    expect(html).toContain('сборка через');
    expect(html).toContain('"@type":"FAQPage"');
    expect(html).toContain('<link rel="canonical" href="https://lastpick.pro/ru/balagan/legion-commander" />');
    expect(html).not.toMatch(/%[a-z_]+%|\{s:[a-z_]+\}|<font/i);
    // one panel per build, switched by tabs; the shop's items under "what to buy"
    expect(html.match(/role="tabpanel"/g)).toHaveLength(4);
    expect(html.match(/role="tab"/g)).toHaveLength(4);
    expect(html).toContain('Все предметы лавки героя (13)');
    expect(html).toContain('Pelt of the Old Wolf');
    expect(html).not.toMatch(/<span>[a-z0-9]+_[a-z0-9_]+<\/span>/);
  });

  it('show the Strange Exchange on a hero page as the game does, for the ways the hero is played', () => {
    const html = renderBalaganHero(m, 'legion_commander', 'ru');
    const mini = html.slice(html.indexOf('class="bz-mini"'), html.indexOf('</div>\n<script', html.indexOf('class="bz-mini"')));
    expect((mini.match(/class="n[ "]/g) ?? []).length).toBe(64);
    // rows top to bottom as in the game
    const rows = [...mini.matchAll(/<span class="nm">([^<]+)<\/span>/g)].map((x) => x[1]);
    expect(rows).toEqual(['Мощь', 'Ресурсы', 'Атака', 'Заклинания', 'Выживание', 'Лавка', 'Скидки', 'Везение']);
    expect(mini).toContain('data-p="dmg"');
  });

  it('tell the ways a hero is played from the items its runs end with, else from its roles', () => {
    const build = (n: number, items: Record<string, number>) => ({ builds: { a: { n, w: 0, items: Object.fromEntries(Object.entries(items).map(([k, x]) => [k, [x, 0]])), orders: {}, slots: [] } } });
    expect(heroStyles(build(40, { item_greater_crit: 30, item_satanic: 20 }))).toMatchObject({ list: ['dmg'], dmg: 'atk', by: 'runs' });
    expect(heroStyles(build(40, { item_guardian_greaves: 25, item_octarine_core: 30 }))).toMatchObject({ list: ['dmg', 'sup'], dmg: 'spell' });
    expect(heroStyles(build(40, { item_assault: 15, item_crimson_guard: 10, item_pipe: 5 })).list).toEqual(['dmg', 'tank']);
    expect(heroStyles(undefined, ['Support', 'Nuker'])).toMatchObject({ list: ['dmg', 'sup'], dmg: 'spell', by: 'roles' });
    // a damage-only hero says so
    const m2 = makeBalagan({ data, ru, heroes: JSON.parse(readFileSync('public/data/heroes.json', 'utf8')), ruNames: {}, stats: { heroes: {}, items: {}, days: { d: { runs: 1, heroes: { sniper: { n: 40, w: 20, ...build(40, { item_greater_crit: 30 }) } } } } } });
    expect(renderBalaganHero(m2, 'sniper', 'ru')).toContain('На Sniper играют только в урон: выживание и саппорт на нём почти не собирают.');
    // counts only at the top of the page: a build's or a section's few runs read as a small sample
    expect(renderBalaganHero(m2, 'sniper', 'ru')).not.toContain('по 40 забегам');
  });

  it('render the planner, the catalogs and the guide', () => {
    const up = renderBalaganUpgrades(m, 'ru');
    expect((up.match(/class="bz-node[ "]/g) ?? []).length).toBe(64);
    expect(up).toContain('window.__BZ=');
    expect((renderBalaganSouvenirs(m, 'ru').match(/<article class="bz-item"/g) ?? []).length).toBe(Object.keys(data.souvenirs).length);
    expect((renderBalaganRelics(m, 'en').match(/<article class="bz-item"/g) ?? []).length).toBe(Object.keys(data.antiques).length);
    expect(renderBalaganGuide(m, 'ru')).toContain('Король кукол');
  });

  it('are served by vercel.json in both languages', () => {
    const v = JSON.parse(readFileSync('vercel.json', 'utf8'));
    const dest = (src: string) => v.rewrites.find((r: { source: string; has?: unknown }) => r.source === src && !r.has)?.destination;
    expect(dest('/balagan')).toBe('/pages/en/balagan.html');
    expect(dest('/ru/balagan')).toBe('/pages/ru/balagan.html');
    expect(dest('/ru/balagan/:slug')).toBe('/pages/ru/balagan/:slug.html');
    expect(dest('/balagan/:slug')).toBe('/pages/en/balagan/:slug.html');
  });
});

describe('run statistics', () => {
  const LC = data.heroes.find((h: { key: string }) => h.key === 'legion_commander');
  const OO = 'legion_commander_overwhelming_odds_dc', MOC = 'legion_commander_moment_of_courage_dc', PTA = 'legion_commander_press_the_attack', GU = 'legion_commander_gladiators_unite';
  const ids = '"DOTAAbilityIDs"\n{\n"UnitAbilities"\n{\n"Locked"\n{\n"' + OO + '" "1"\n"' + MOC + '" "2"\n"' + GU + '" "4"\n}\n}\n"ItemAbilities"\n{\n"Locked"\n{\n"item_watchers_gaze" "900"\n}\n}\n}';
  const maps = idMaps(ids, { 3: PTA }, { 112: 'assault' });

  it('maps the mode\'s own ids and the regular ones', () => {
    expect(maps.ab.get(1)).toBe(OO);
    expect(maps.ab.get(3)).toBe(PTA);
    expect(maps.it.get(900)).toBe('item_watchers_gaze');
    expect(maps.it.get(112)).toBe('item_assault');
  });

  it('calls a run\'s build by the first ability to get its 4th point', () => {
    expect(buildOf([OO, MOC, OO, MOC, MOC, GU, MOC, OO, OO], [OO, MOC, GU])).toEqual({ build: MOC, order: [MOC, OO] });
    expect(buildOf([OO, MOC], [OO, MOC]).build).toBeNull();
  });

  // an ultimate has 3 levels: by the 4th point alone its build never had a run
  it('calls an ultimate\'s build by its souvenir, or by the ultimate learned before level 6', () => {
    const ups = [GU, OO, MOC, OO, MOC, OO, MOC, OO, GU];
    expect(buildOf(ups, [OO, MOC, GU], { early: [GU] })).toEqual({ build: GU, order: [GU, OO] });
    expect(buildOf(ups, [OO, MOC, GU]).build).toBe(OO);
    expect(buildOf([OO, MOC, OO, MOC, OO, GU, OO], [OO, MOC, GU], { early: [GU] }).build).toBe(OO);
    expect(buildOf(ups, [OO, MOC, GU], { first: MOC, early: [GU] })).toEqual({ build: MOC, order: [MOC, OO] });
    expect(earlyAbilities(LC, data)).toEqual([GU]);
    // a point in an ability with no souvenir counts too: here the ultimate comes at level 6, not before
    const OT = 'legion_commander_outfight_them';
    expect(buildOf([OO, OT, OO, OT, OO, GU, OO], [OO, MOC, GU], { early: [GU], all: [OO, MOC, GU, OT] }).build).toBe(OO);
  });

  it('counts a run by its first souvenir\'s ability and marks the days of the current rule', () => {
    const day = newDay();
    expect(day.v).toBe(BUILD_RULE);
    const warhorn = LC.byAbility[GU][0];
    addPlayer(day, { win: true, ability_upgrades_arr: [1, 2, 1, 2, 1, 2, 1] }, LC, maps, [warhorn]);
    addPlayer(day, { win: true, ability_upgrades_arr: [4, 2, 1, 2, 1, 2, 1, 2] }, { ...LC, early: [GU] }, maps);
    expect(day.heroes.legion_commander.builds[GU].n).toBe(2);
  });

  it('keeps the hero\'s items from a run whose build is unknown', () => {
    const day = newDay();
    addPlayer(day, { win: true, ability_upgrades_arr: [1, 2], item_0: 112 }, LC, maps);
    expect(day.heroes.legion_commander.builds).toEqual({});
    expect(day.heroes.legion_commander.items).toEqual({ item_assault: [1, 1] });
    expect(sumDays([day, day]).legion_commander.items.item_assault).toEqual([2, 2]);
  });

  it('counts a player\'s build, items, order and leveling, and sums days', () => {
    const day = { runs: 0, heroes: {} as Record<string, any> };
    const p = { win: true, ability_upgrades_arr: [1, 2, 1, 2, 1, 4, 1, 2, 2, 3], item_0: 112, item_1: 900, item_2: 112, backpack_0: 0 };
    addPlayer(day, p, LC, maps);
    addPlayer(day, { ...p, win: false }, LC, maps);
    const B = day.heroes.legion_commander.builds[OO];
    expect([B.n, B.w]).toEqual([2, 1]);
    expect(B.items).toEqual({ item_assault: [2, 1], item_watchers_gaze: [2, 1] });
    expect(B.orders[`${OO}>${MOC}`]).toEqual([2, 1]);
    expect(B.slots[0]).toEqual({ [OO]: 2 });
    const sum = sumDays([day, day]);
    expect(sum.legion_commander.builds[OO].items.item_assault).toEqual([4, 2]);
    expect(sum.legion_commander.n).toBe(4);
  });

  it('marks the build with the best win rate TOP and lists 6 items and 3 more', () => {
    const items = Object.fromEntries(['item_assault', 'item_satanic', 'item_greater_crit', 'item_butterfly', 'item_black_king_bar', 'item_monkey_king_bar', 'item_heart', 'item_bloodthorn', 'item_abyssal_blade', 'item_tango'].map((k, i) => [k, { name: k, cost: k === 'item_tango' ? 90 : 5000 - i, icon: null }]));
    const build = (n: number, w: number) => ({ n, w, items: Object.fromEntries(Object.keys(items).map((k, i) => [k, [n - i, Math.max(0, w - i)]])), orders: { [`${OO}>${MOC}`]: [n, w] }, slots: [] });
    const stats = { heroes: {}, items, days: { d: { runs: 1, heroes: { legion_commander: { n: 300, w: 150, builds: { [OO]: build(100, 40), [MOC]: build(100, 70), [PTA]: build(MIN_RUNS - 1, MIN_RUNS - 1) } } } } } };
    const m = makeBalagan({ data, ru, heroes: JSON.parse(readFileSync('public/data/heroes.json', 'utf8')), ruNames: {}, stats });
    const html = renderBalaganHero(m, 'legion_commander', 'ru');
    expect(m.hero.get('legion_commander').st.top).toBe(MOC);
    // TOP sits on the first card: Stonehall Gauntlet, the Moment of Courage souvenir; PtA has too few runs to rank
    expect(html.match(/<em class="top">TOP<\/em>/g)).toHaveLength(1);
    const first = html.slice(html.indexOf('role="tablist"'), html.indexOf('</button>', html.indexOf('role="tablist"')));
    expect(first).toContain('<em class="top">TOP</em>');
    expect(first).toContain('Stonehall Gauntlet');
    expect(html).toContain('побед <b>70%</b>');
    const panel = html.slice(html.indexOf(`id="b-${MOC}"`), html.indexOf('</section>', html.indexOf(`id="b-${MOC}"`)));
    expect(panel.match(/class="bz-buy"/g)).toHaveLength(9);
    expect(panel).not.toContain('item_tango');
    expect(html).toContain('class="bz-mini"');
  });
});

describe('souvenirs from the replay metadata', () => {
  // binary KeyValues: 0 section, 1 string, 2 int32, 8 end
  const str = (s: string) => Buffer.concat([Buffer.from(s, 'utf8'), Buffer.from([0])]);
  const sec = (k: string, body: Buffer[]) => Buffer.concat([Buffer.from([0]), str(k), ...body, Buffer.from([8])]);
  const s1 = (k: string, v: string) => Buffer.concat([Buffer.from([1]), str(k), str(v)]);
  const i32 = (k: string, v: number) => { const b = Buffer.alloc(4); b.writeInt32LE(v); return Buffer.concat([Buffer.from([2]), str(k), b]); };
  const item = (n: string, name: string, souv: number) => sec(n, [s1('name', name), i32('level', 1), i32('souvenir', souv), i32('slot', souv ? -1 : 0)]);
  const player = (n: string, ability: string, items: Buffer[]) => sec(n, [i32('kills', 0), sec('ability_list', [sec('1', [s1('name', ability), i32('level', 4)])]), sec('item_list', items)]);
  const kv = Buffer.concat([Buffer.from('VBKV'), Buffer.alloc(4), sec('dark_carnival_event_metadata', [s1('event_name', 'dark_carnival'), i32('won_game', 1), sec('player_list', [
    player('1', 'legion_commander_overwhelming_odds_dc', [item('1', 'item_power_treads', 0), item('2', 'item_dark_carnival_relic_bronze_legion_emblem', 1), item('3', 'item_dark_carnival_relic_goblins_greed', 1)]),
    player('2', 'kunkka_torrent', [item('1', 'item_dark_carnival_relic_tiny_boat', 1)]),
  ])]), Buffer.from([8])]);
  // the protobuf around it: whatever comes before the blob is skipped
  const file = Buffer.concat([Buffer.from([8, 3, 16, 1, 42, kv.length & 0x7f | 0x80, kv.length >> 7]), kv]);

  it('reads binary KeyValues', () => {
    const root = parseVBKV(kv);
    expect(root[0][0]).toBe('dark_carnival_event_metadata');
    expect(root[0][1].find((x: [string, unknown]) => x[0] === 'won_game')[1]).toBe(1);
  });

  it('lists each player\'s souvenirs in the order taken', () => {
    expect(metaSouvenirs(file)).toEqual([
      { abilities: ['legion_commander_overwhelming_odds_dc'], souvenirs: ['item_dark_carnival_relic_bronze_legion_emblem', 'item_dark_carnival_relic_goblins_greed'], points: null },
      { abilities: ['kunkka_torrent'], souvenirs: ['item_dark_carnival_relic_tiny_boat'], points: null },
    ]);
    expect(metaSouvenirs(Buffer.from('no metadata here'))).toBeNull();
  });

  it('counts the first souvenir and those taken after it, and tells what to take', () => {
    const hero = data.heroes.find((h: { key: string }) => h.key === 'legion_commander');
    const maps = { ab: new Map(), it: new Map() };
    const day = { runs: 0, heroes: {} as Record<string, { sf: Record<string, number[]>; sc: Record<string, number[]> }> };
    const E = 'item_dark_carnival_relic_bronze_legion_emblem', G = 'item_dark_carnival_relic_goblins_greed', V = 'item_dark_carnival_relic_veil_of_avernus';
    for (let i = 0; i < 10; i++) addPlayer(day, { win: i < 6 }, hero, maps, i < 4 ? [E, G] : i === 4 ? [E, V] : [E]);
    addPlayer(day, { win: true }, hero, maps, null);
    const L = day.heroes.legion_commander;
    expect(L.sf[E]).toEqual([10, 6]);
    expect(L.sc[`${E}>${G}`]).toEqual([4, 4]);
    const S = sumDays([day]).legion_commander;
    // the emblem is the Overwhelming Odds souvenir: 4 of 10 runs took Goblin's Greed after it, all won; Veil once (too few)
    const t = takesAfter(S, [E]);
    expect(t).toMatchObject({ runs: 10, wins: 6 });
    expect(t.list).toEqual([{ k: G, n: 4, w: 4, pct: 0.4, wr: 1 }]);
    expect(takesAfter(S, ['item_dark_carnival_relic_pyrebrand'])).toBeNull();
    expect(TAKE_RUNS).toBeGreaterThan(1);

    // on the page: the build's tab says what to take after its souvenir, and every build with runs has a win rate
    const odds = Object.keys(hero.byAbility).find((a) => hero.byAbility[a][0] === E) as string;
    const stats = { heroes: {}, items: {}, days: { d: { runs: 10, heroes: { legion_commander: { n: 10, w: 6, builds: { [odds]: { n: 10, w: 6, items: {}, orders: {}, slots: [] } }, sf: L.sf, sc: L.sc } } } } };
    const m2 = makeBalagan({ data, ru, heroes: JSON.parse(readFileSync('public/data/heroes.json', 'utf8')), ruNames: {}, stats });
    const html = renderBalaganHero(m2, 'legion_commander', 'ru');
    const panel = html.slice(html.indexOf(`id="b-${odds}"`), html.indexOf('</section>', html.indexOf(`id="b-${odds}"`)));
    expect(panel).toContain('Если выпадут — бери');
    expect(panel).toContain('Razzil');
    expect(panel).toContain('берут <b>40%</b>');
    expect(panel).not.toContain('Veil of Avernus');
    expect(html).toContain('побед <b>60%</b>');
    expect(html).not.toContain('5 забегов');
  });

  it('a build with a handful of runs shows no numbers, not "0% won, 0% picked"', () => {
    const hero = data.heroes.find((x: { key: string }) => x.key === 'axe');
    const ult = 'axe_culling_blade_dc', helix = 'axe_counter_helix_dc';
    const B = (n: number, w: number) => ({ n, w, items: {}, orders: {}, slots: [] });
    const stats = { heroes: {}, items: {}, days: { d: { runs: 50, v: BUILD_RULE, heroes: { axe: { n: 50, w: 25, builds: { [helix]: B(49, 25), [ult]: B(1, 0) } } } } } };
    const html = renderBalaganHero(makeBalagan({ data, ru, heroes: JSON.parse(readFileSync('public/data/heroes.json', 'utf8')), ruNames: {}, stats }), hero.key, 'ru');
    expect(html).not.toContain('забегов: 1');
    expect(html).toContain('побед <b>51%</b>');
    expect(html).not.toMatch(/побед <b>0%<\/b><\/span><span class="pk">берут 0%/);
  });

  it('with enough replays, a build is rated by the souvenir taken first: an ultimate too (its leveling never tells)', () => {
    const hero = data.heroes.find((x: { key: string }) => x.key === 'axe');
    const ult = 'axe_culling_blade_dc', helix = 'axe_counter_helix_dc';
    const [whet] = hero.byAbility[ult], [rotor] = hero.byAbility[helix];
    const B = (n: number, w: number) => ({ n, w, items: {}, orders: {}, slots: [] });
    // the leveling sees only Counter Helix; the replays (an old day, out of the window by now) show the Whetstone taken first 40 of 100
    const stats = {
      heroes: {}, items: {},
      days: { '2026-12-22': { runs: 500, v: BUILD_RULE, heroes: { axe: { n: 500, w: 250, builds: { [helix]: B(500, 250) } } } } },
      souvDays: { '2026-12-15': { axe: { sf: { [whet]: [40, 10], [rotor]: [60, 36] }, sc: {} } } },
    };
    const html = renderBalaganHero(makeBalagan({ data, ru, heroes: JSON.parse(readFileSync('public/data/heroes.json', 'utf8')), ruNames: {}, stats }), hero.key, 'ru');
    expect(html).toContain('побед <b>25%</b></span><span class="pk">берут 40%');
    expect(html).toContain('побед <b>60%</b></span><span class="pk">берут 60%');
  });

  it('keeps the replays\' souvenirs after their day leaves the window, and sums them', () => {
    const E = 'item_dark_carnival_relic_bronze_legion_emblem';
    const kept = keepSouvenirs({ '2026-12-01': { axe: { sf: { [E]: [5, 2] }, sc: {} } } }, {
      '2026-12-20': { heroes: { axe: { n: 3, w: 1, builds: {}, sf: { [E]: [3, 1] } }, lina: { n: 2, w: 1, builds: {} } } },
    });
    expect(Object.keys(kept).sort()).toEqual(['2026-12-01', '2026-12-20']);
    expect(kept['2026-12-20']).toEqual({ axe: { sf: { [E]: [3, 1] }, sc: {} } });
    expect(sumSouvenirs(kept, ['2026-12-01', '2026-12-20']).axe.sf[E]).toEqual([8, 3]);
    expect(sumSouvenirs(kept, ['2026-12-20']).axe.sf[E]).toEqual([3, 1]);
  });

  describe('the Strange Exchange on a hero page', () => {
    it('weights the branches by what the hero ends runs with, so heroes differ', () => {
      const atk = { list: ['dmg'], share: { atk: 0.9, spell: 0.05, tank: 0.05, sup: 0 } };
      const tanky = { list: ['dmg', 'tank'], share: { atk: 0.5, spell: 0.1, tank: 0.4, sup: 0 } };
      expect(styleWeights(atk, 'dmg').Attack).toBe(1);
      expect(styleWeights(atk, 'dmg').Survival).toBeUndefined();
      expect(styleWeights(tanky, 'dmg').Survival).toBeGreaterThan(0.3);
      expect(styleWeights(tanky, 'tank').Survival).toBe(1);
      // the rest of the tree: a spell hero's leftover goes to Spells before the shop
      const spell = { list: ['dmg'], share: { atk: 0.05, spell: 0.9, tank: 0.05, sup: 0 } };
      const r = restWeights(spell, 'dmg');
      expect(r.Spells).toBeGreaterThan(r.Shop);
      expect(r.Spells).toBeGreaterThan(r.Attack);
      expect(restWeights(atk, 'dmg').Attack).toBeGreaterThan(restWeights(atk, 'dmg').Spells);
    });

    it('tells the usual points and the win rate by them once there are runs enough', () => {
      expect(pointBucket(54)).toBe('50');
      expect(pointBucket(999)).toBe('150');
      expect(pointsOf({ 10: [POINT_RUNS - 1, 1] })).toBeNull();
      const P = pointsOf({ 10: [4, 1], 50: [5, 2], 90: [6, 4] });
      expect(P).toMatchObject({ n: 15, median: 55 });
      expect(P.ranges.map((r: { lo: number }) => r.lo)).toEqual([0, 30, 90]);
    });

    it('records the points of a run from its metadata', () => {
      const day = { heroes: {} as Record<string, { bp?: Record<string, number[]> }> };
      const hero = { key: 'x', abilities: [], byAbility: {} };
      const maps = { ab: new Map(), it: new Map() };
      addPlayer(day, { win: true }, hero, maps, null, 54);
      addPlayer(day, { win: false }, hero, maps, null, 57);
      addPlayer(day, { win: true }, hero, maps, null, null);
      expect(day.heroes.x.bp).toEqual({ 50: [2, 1] });
      expect(sumDays([day, day]).x.bp).toEqual({ 50: [4, 2] });
    });

    it('lets the nodes be clicked and sums the plan', () => {
      const m = loadBalagan(process.cwd());
      const html = renderBalaganHero(m, m.list[0].key, 'ru');
      expect(html).toContain('<button type="button" class="n');
      expect(html).toContain('Что даёт план');
      expect(html).toContain('Нажимай на узлы');
    });
  });
});


describe('the mode\'s own pictures', () => {
  it('our pictures replace the CDN stand-ins; recipes get the scroll', () => {
    const data = {
      souvenirs: { item_dark_carnival_relic_commanders_warhorn: { name: "Commander's Warhorn", icon: 'abilities/legion_commander_duel.png' }, item_dark_carnival_relic_x: { name: 'X', icon: null } },
      items: { item_dc_fairy_trinket: { name: "Fairy's Trinket", icon: 'items/mysterious_hat.png' }, item_recipe_dagon: { name: 'Dagon Recipe', icon: null }, item_blink: { name: 'Blink', icon: 'items/blink.png' } },
      antiques: { item_dc_devils_will: { name: "Devil's Will", icon: 'items/dagon_5.png' } },
      abilities: { muerta_spectral_blast: { name: 'Spectral Blast', icon: 'abilities/muerta_pierce_the_veil.png' } },
    };
    const icons = new Set(['souvenirs/commanders_warhorn.png', 'items/dc_fairy_trinket.png', 'items/dc_devils_will.png', 'abilities/muerta_spectral_blast.png']);
    const d = withLocalIcons(data, icons);
    expect(d.souvenirs.item_dark_carnival_relic_commanders_warhorn).toMatchObject({ icon: '/balagan/icons/souvenirs/commanders_warhorn.png', own: true });
    expect(d.souvenirs.item_dark_carnival_relic_x.icon).toBe(null);
    expect(d.items.item_dc_fairy_trinket.icon).toBe('/balagan/icons/items/dc_fairy_trinket.png');
    expect(d.items.item_recipe_dagon.icon).toBe('items/recipe.png');
    expect(d.items.item_blink.icon).toBe('items/blink.png');
    expect(d.antiques.item_dc_devils_will.icon).toBe('/balagan/icons/items/dc_devils_will.png');
    expect(d.abilities.muerta_spectral_blast.icon).toBe('/balagan/icons/abilities/muerta_spectral_blast.png');
  });

  it('the pages use the pictures in public/balagan/icons, and every one of them is used', () => {
    const m = loadBalagan('.');
    const own = Object.values(m.data.souvenirs).filter((s) => (s as { own?: boolean }).own).length;
    expect(own).toBe(Object.keys(m.data.souvenirs).length);
    const html = renderBalaganSouvenirs(m, 'ru');
    expect(html).toContain('src="/balagan/icons/souvenirs/commanders_warhorn.png"');
  });
});

describe('relic cards', () => {
  it('show 5 bonuses and "N more"; the rest stays in the markup for the opened card', () => {
    const line = (i: number) => `<span><b>+${i}</b> x${i}</span>`;
    const html = `<span class="bz-stats">${[1, 2, 3, 4, 5, 6, 7].map(line).join('')}</span>`;
    const out = clampStats(html, 7, 'ru');
    expect(RELIC_STATS).toBe(5);
    expect(out.match(/<span class="ex">/g)).toHaveLength(2);
    expect(out).toContain('<span class="mo">ещё 2 бонуса</span>');
    expect(clampStats(html, 7, 'en')).toContain('<span class="mo">2 more</span>');
    expect(clampStats(html, 5, 'ru')).toBe(html);
  });
  it('a hero page with a long relic hides only the extra lines', () => {
    const page = renderBalaganHero(loadBalagan('.'), 'windrunner', 'ru');
    const trident = /id="r-trident"[\s\S]*?<\/summary>/.exec(page)?.[0] ?? '';
    expect(trident).toContain('ещё 7 бонусов');
    expect(trident.match(/<span class="ex">/g)).toHaveLength(7);
  });
});

describe('souvenirs on a hero page', () => {
  it('open as a card (a template on the page), the link to the souvenirs page stays', () => {
    const page = renderBalaganHero(loadBalagan('.'), 'legion_commander', 'ru');
    const links = [...page.matchAll(/<a class="bz-msouv" href="([^"]+)" data-card="([^"]+)"/g)];
    expect(links.length).toBeGreaterThan(0);
    for (const [, href, id] of links) {
      expect(href).toMatch(/^\/ru\/balagan\/souvenirs#s-/);
      expect(page).toContain(`<template id="${id}">`);
    }
    expect(page).not.toMatch(/<a class="bz-msouv" href="[^"]+">/);
  });
});
