import { describe, expect, it } from 'vitest';
import heroesRaw from '../../public/data/heroes.json';
import type { Hero } from '../types';
import { counterTagsFor, HERO_TAGS, parseTags } from '../data/heroTags';
import { enemyProfile, suggestItems, urgentItems } from './itemRules';
import type { Build } from '../data/dataset';

const heroes = heroesRaw as unknown as Hero[];
const byKey = (k: string) => heroes.find((h) => h.key === `npc_dota_hero_${k}`)!;
const team = (...keys: string[]) => keys.map(byKey);

describe('hero tags', () => {
  it('tag every hero in the snapshot (a just-released hero may lag)', () => {
    const missing = heroes.filter((h) => !HERO_TAGS[h.key.replace('npc_dota_hero_', '')]);
    expect(missing.map((h) => h.name).length, missing.map((h) => h.name).join(', ')).toBeLessThanOrEqual(3);
    const keys = new Set(heroes.map((h) => h.key.replace('npc_dota_hero_', '')));
    for (const k of Object.keys(HERO_TAGS)) expect(keys.has(k), `stale tag ${k}`).toBe(true);
  });

  it('rejects malformed lines', () => {
    expect(() => parseTags('q 1')).toThrow();
    expect(() => parseTags('m 5')).toThrow();
    expect(() => parseTags('m 1 flying')).toThrow();
    expect(parseTags('x 2 inv heal').flags.has('inv')).toBe(true);
  });
});

describe('enemy-draft item rules', () => {
  it('profiles the enemy team', () => {
    const p = enemyProfile(team('lion', 'bane', 'earthshaker', 'riki', 'phantom_assassin'));
    expect(p.disables).toBe(7);
    expect(p.flags.inv.map((h) => h.name)).toEqual(['Riki']);
    expect(p.physCarries.map((h) => h.name)).toEqual(['Riki', 'Phantom Assassin']);
  });

  it('suggests BKB to a core against a chain of disables, with who caused it', () => {
    const s = suggestItems({ hero: byKey('juggernaut'), position: 1, enemies: team('lion', 'bane', 'earthshaker'), build: null, itemKeyOf: () => undefined });
    expect(s[0].key).toBe('black_king_bar');
    const r = s[0].reasons.find((x) => x.rule === 'disables')!;
    expect(r.n).toBe(7);
    expect(r.heroes.map((h) => h.name)).toEqual(['Lion', 'Bane', 'Earthshaker']);
  });

  it('gives supports support items and detection against invisible heroes', () => {
    const s = suggestItems({ hero: byKey('lion'), position: 5, enemies: team('riki', 'clinkz', 'lion'), build: null, itemKeyOf: () => undefined });
    const keys = s.map((x) => x.key);
    expect(keys).toContain('dust');
    expect(keys).toContain('ward_sentry');
    expect(keys).not.toContain('black_king_bar');
  });

  it('respects attack type and attribute limits', () => {
    const illusions = team('phantom_lancer', 'naga_siren', 'terrorblade');
    const ranged = suggestItems({ hero: byKey('drow_ranger'), position: 1, enemies: illusions, build: null, itemKeyOf: () => undefined });
    expect(ranged.map((x) => x.key)).not.toContain('bfury');
    const melee = suggestItems({ hero: byKey('antimage'), position: 1, enemies: illusions, build: null, itemKeyOf: () => undefined });
    expect(melee.map((x) => x.key)).toContain('bfury');
  });

  it('does not repeat an item the hero already builds as core, ranks its own items higher', () => {
    const build = { items: [[116, 0.8, 20, 50], [1, 0.3, 25, 52]], boots: [] } as unknown as Build;
    const keyOf = (id: number) => ({ 116: 'black_king_bar', 1: 'monkey_king_bar' })[id];
    const s = suggestItems({ hero: byKey('juggernaut'), position: 1, enemies: team('lion', 'bane', 'earthshaker', 'phantom_assassin'), build, itemKeyOf: keyOf });
    expect(s.map((x) => x.key)).not.toContain('black_king_bar');
    const mkb = s.find((x) => x.key === 'monkey_king_bar')!;
    expect(mkb.buildPct).toBe(0.3);
    expect(mkb.reasons[0].heroes.map((h) => h.name)).toEqual(['Phantom Assassin']);
  });

  it('does not recommend items this hero never buys at this position', () => {
    const enemies = team('crystal_maiden', 'bane', 'earthshaker', 'phantom_assassin');
    const build = { items: [[135, 0.25, 30, 52]], boots: [] } as unknown as Build;
    const s = suggestItems({ hero: byKey('juggernaut'), position: 1, enemies, build, itemKeyOf: (id) => (id === 135 ? 'monkey_king_bar' : undefined) });
    expect(s.map((x) => x.key)).toEqual(['monkey_king_bar']);
    // without a build there is nothing to check against: rules alone
    const blind = suggestItems({ hero: byKey('juggernaut'), position: 1, enemies, build: null, itemKeyOf: () => undefined });
    expect(blind.map((x) => x.key)).toContain('black_king_bar');
  });

  it('asks a right-click carry for MKB against evasion even when it rarely buys one (Razor vs PA)', () => {
    const enemies = team('ogre_magi', 'sand_king', 'phantom_assassin', 'disruptor', 'lion');
    const build = { items: [[116, 0.74, 27, 50]], boots: [] } as unknown as Build;
    const keyOf = (id: number) => ({ 116: 'black_king_bar' })[id];
    const razor = suggestItems({ hero: byKey('razor'), position: 1, enemies, build, itemKeyOf: keyOf, idOfKey: (k) => (k === 'monkey_king_bar' ? 135 : undefined) });
    expect(razor.map((x) => [x.key, x.rare, x.id])).toEqual([['monkey_king_bar', true, 135]]);
    // not a caster, and not for what is no answer to the draft (Bloodthorn stays out)
    expect(suggestItems({ hero: byKey('lina'), position: 2, enemies, build, itemKeyOf: keyOf }).map((x) => x.key)).not.toContain('monkey_king_bar');
  });

  it('moves BKB up for cores against a lot of control, not for supports', () => {
    const enemies = team('ogre_magi', 'sand_king', 'phantom_assassin', 'disruptor', 'lion');
    expect([...urgentItems(enemies, 1).keys()]).toEqual(['black_king_bar']);
    expect(urgentItems(enemies, 5).size).toBe(0);
    expect(urgentItems(team('phantom_assassin', 'juggernaut'), 1).size).toBe(0);
  });

  it('never suggests an item nobody buys this patch (removed from the game)', () => {
    const enemies = team('riki', 'lion', 'bane', 'earthshaker');
    const available = new Set(['black_king_bar']);
    const s = suggestItems({ hero: byKey('juggernaut'), position: 1, enemies, build: null, itemKeyOf: () => undefined, available });
    expect(s.map((x) => x.key)).toEqual(['black_king_bar']);
    const sup = suggestItems({ hero: byKey('lion'), position: 5, enemies, build: null, itemKeyOf: () => undefined, available });
    expect(sup.map((x) => x.key)).toEqual(expect.arrayContaining(['dust', 'ward_sentry']));
  });

  it('returns nothing without enemies or without a trigger', () => {
    expect(suggestItems({ hero: byKey('lion'), position: 5, enemies: [], build: null, itemKeyOf: () => undefined })).toEqual([]);
    expect(suggestItems({ hero: byKey('lion'), position: 5, enemies: team('axe'), build: null, itemKeyOf: () => undefined })).toEqual([]);
  });
});

describe('counter rules: Break, dispel, single-target spells, burst', () => {
  const none = { build: null, itemKeyOf: () => undefined };
  it('counter tags stay apart from the play-style flags (hero similarity uses those)', () => {
    expect(counterTagsFor('npc_dota_hero_bristleback').has('brk')).toBe(true);
    expect(HERO_TAGS.bristleback.flags.size).toBe(0);
  });

  it('Silver Edge against a hero on passives, even one', () => {
    const s = suggestItems({ hero: byKey('sven'), position: 1, enemies: team('bristleback'), ...none });
    const se = s.find((x) => x.key === 'silver_edge');
    expect(se?.reasons[0].rule).toBe('break');
    expect(se?.reasons[0].heroes.map((h) => h.name)).toEqual(['Bristleback']);
  });

  it('Nullifier against dispellable saves', () => {
    const s = suggestItems({ hero: byKey('juggernaut'), position: 1, enemies: team('omniknight'), ...none });
    expect(s.map((x) => x.key)).toContain('nullifier');
  });

  it("Linken's for a core and Lotus for an offlaner against two key single-target spells", () => {
    const enemies = team('lion', 'doom_bringer');
    expect(suggestItems({ hero: byKey('antimage'), position: 1, enemies, ...none }).map((x) => x.key)).toContain('sphere');
    expect(suggestItems({ hero: byKey('axe'), position: 3, enemies, ...none }).map((x) => x.key)).toContain('lotus_orb');
    // one is not enough
    expect(suggestItems({ hero: byKey('antimage'), position: 1, enemies: team('doom_bringer'), ...none }).map((x) => x.key)).not.toContain('sphere');
  });

  it('Aeon Disk against two burst heroes, not to supports', () => {
    const enemies = team('lina', 'zuus');
    expect(suggestItems({ hero: byKey('storm_spirit'), position: 2, enemies, ...none }).map((x) => x.key)).toContain('aeon_disk');
    expect(suggestItems({ hero: byKey('lion'), position: 5, enemies, ...none }).map((x) => x.key)).not.toContain('aeon_disk');
  });

  it('Diffusal Blade for an agility core against a hero living off mana, not for others', () => {
    const s = suggestItems({ hero: byKey('phantom_lancer'), position: 1, enemies: team('storm_spirit'), ...none });
    const d = s.find((x) => x.key === 'diffusal_blade');
    expect(d?.reasons[0].rule).toBe('mana');
    expect(d?.reasons[0].heroes.map((h) => h.name)).toEqual(['Storm Spirit']);
    expect(s.map((x) => x.key)).not.toContain('disperser'); // one slot: the item or its upgrade
    expect(suggestItems({ hero: byKey('sven'), position: 1, enemies: team('storm_spirit'), ...none }).map((x) => x.key)).not.toContain('diffusal_blade');
    expect(suggestItems({ hero: byKey('phantom_lancer'), position: 1, enemies: team('axe'), ...none }).map((x) => x.key)).not.toContain('diffusal_blade');
  });

  it('armour for supports and an offlaner against two right-click carries', () => {
    const enemies = team('phantom_assassin', 'sven');
    const sup = suggestItems({ hero: byKey('lion'), position: 5, enemies, ...none }).map((x) => x.key);
    expect(sup).toEqual(expect.arrayContaining(['ghost', 'solar_crest']));
    expect(suggestItems({ hero: byKey('axe'), position: 3, enemies, ...none }).map((x) => x.key)).toContain('assault');
  });

  it('BKB for a core against two silences, Glimmer for a support against burst', () => {
    expect(suggestItems({ hero: byKey('juggernaut'), position: 1, enemies: team('silencer', 'skywrath_mage'), ...none })
      .find((x) => x.key === 'black_king_bar')?.reasons.map((r) => r.rule)).toContain('silence');
    expect(suggestItems({ hero: byKey('lion'), position: 5, enemies: team('lina', 'zuus'), ...none }).map((x) => x.key)).toContain('glimmer_cape');
  });

  it('every rule item has an English name', async () => {
    const { RULES, RULE_ITEM_NAMES } = await import('./itemRules');
    const unnamed = RULES.flatMap((r) => r.items.map((i) => i.key)).filter((k) => !RULE_ITEM_NAMES[k]);
    expect(unnamed).toEqual([]);
  });

  it('every counter-only condition of the ideal build has a rule that can ask for it', async () => {
    const { COUNTER_ONLY } = await import('./idealBuild');
    const { RULES } = await import('./itemRules');
    const asked = new Set(RULES.flatMap((r) => r.items.map((i) => i.key)));
    const consumable = new Set(['gem', 'dust', 'ward_sentry']);
    const never = Object.keys(COUNTER_ONLY).filter((k) => !asked.has(k) && !consumable.has(k));
    expect(never).toEqual([]);
  });
});
