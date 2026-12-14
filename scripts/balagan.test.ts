import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs build scripts
import { parseKV1, parseKV3, locTokens } from './balagan/kv.mjs';
// @ts-expect-error plain .mjs build scripts
import { fill, values } from './balagan/import.mjs';
// @ts-expect-error plain .mjs build scripts
import { balaganSlugs, loadBalagan, renderBalaganHero, renderBalaganHub, renderBalaganRelics, renderBalaganSouvenirs, renderBalaganUpgrades, renderBalaganGuide } from './seo/balagan.mjs';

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
    for (const [k, v] of Object.entries<{ en: { h?: string; t: string }[] }>({ ...data.souvenirs, ...data.antiques })) {
      for (const b of v.en) expect(`${b.h ?? ''} ${b.t}`, k).not.toMatch(/%[a-z_]+%/i);
    }
  });

  // a text the game changed shows its English until ru.json catches up (the daily import may bring one)
  it('has a Russian text for nearly every souvenir and relic, with the same numbers', () => {
    const all = Object.entries<{ src: string; en: { h?: string; t: string }[] }>({ ...data.souvenirs, ...data.antiques });
    const current = all.filter(([k, v]) => ru.texts[k]?.src === v.src);
    expect(current.length / all.length).toBeGreaterThanOrEqual(0.9);
    for (const [k, v] of current) {
      const t = ru.texts[k];
      expect(t.ru).toHaveLength(v.en.length);
      t.ru.forEach((b: { h?: string; t: string }, i: number) => expect(nums(`${b.h ?? ''} ${b.t}`), k).toBe(nums(`${v.en[i].h ?? ''} ${v.en[i].t}`)));
    }
  });
});

describe('the Midway of Madness pages', () => {
  const m = loadBalagan('.');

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
    expect(html).toContain('Bronze Legion Emblem');
    expect(html).toContain('Сборка через');
    expect(html).toContain('"@type":"FAQPage"');
    expect(html).toContain('<link rel="canonical" href="https://lastpick.pro/ru/balagan/legion-commander" />');
    expect(html).not.toMatch(/%[a-z_]+%|\{s:[a-z_]+\}|<font/i);
    // one panel per build, switched by tabs; the shop's items under "what to buy"
    expect(html.match(/role="tabpanel"/g)).toHaveLength(4);
    expect(html.match(/role="tab"/g)).toHaveLength(4);
    expect(html).toContain('id="buy"');
    expect(html.match(/class="bz-buy"/g)).toHaveLength(13);
    expect(html).toContain('Pelt of the Old Wolf');
    expect(html).not.toMatch(/<span>[a-z0-9]+_[a-z0-9_]+<\/span>/);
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
