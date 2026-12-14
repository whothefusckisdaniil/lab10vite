/**
 * Midway of Madness run statistics from OpenDota (no key, no secrets):
 * which ability each hero maxes first (its build, and so its souvenir), the
 * builds' win rates, the items winners end with and the leveling order.
 *
 *   node scripts/balagan/stats.mjs [--matches 1000]
 *
 * Runs are game_mode 19. The SQL explorer gives every run's heroes and result
 * (the heroes' win rates); a run's items and leveling come from
 * /api/matches/<id>, one request a run, about a second apart (OpenDota's free
 * limit), so each day adds a sample and the last DAYS days are summed.
 * Souvenirs are not in the match data: a build is the ability that reaches
 * its 4th point first, and the build's souvenir is the one for that ability.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseKV1 } from './kv.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'stats.json');
const OD = 'https://api.opendota.com/api';
const IDS = 'https://raw.githubusercontent.com/SteamDatabase/GameTracking-Dota2/master/game/dota_addons/dark_carnival/scripts/npc/npc_ability_ids_custom.txt';
const MODE = 19;
const DAYS = 14;
const MAX_POINTS = 4;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function json(url, tries = 3) {
  for (let i = 0; ; i++) {
    const r = await fetch(url);
    if (r.ok) return r.json();
    if (i + 1 >= tries || (r.status !== 429 && r.status < 500)) throw new Error(`${r.status} ${url.replace(/sql=.*/, 'sql=…')}`);
    await sleep(r.status === 429 ? 61_000 : 5_000);
  }
}
const sql = (q) => json(`${OD}/explorer?sql=${encodeURIComponent(q)}`).then((d) => d.rows);

/** id → key for abilities and items: the mode's own ids, then OpenDota's for the regular ones. */
export function idMaps(idsText, odAbilities, odItems) {
  const ab = new Map(Object.entries(odAbilities).map(([id, k]) => [Number(id), k]));
  const it = new Map(Object.entries(odItems).map(([id, k]) => [Number(id), `item_${k}`]));
  const kv = parseKV1(idsText).DOTAAbilityIDs ?? {};
  const walk = (o, into) => { for (const [k, v] of Object.entries(o ?? {})) { if (typeof v === 'object') walk(v, into); else if (/^\d+$/.test(v)) into.set(Number(v), k); } };
  walk(kv.UnitAbilities, ab);
  walk(kv.ItemAbilities, it);
  return { ab, it };
}

/** The build of a run: the first ability (of `abilities`) to get its MAX_POINTS-th point; and the order they got there. */
export function buildOf(upgrades, abilities) {
  const n = {};
  const done = [];
  for (const a of upgrades) {
    if (!abilities.includes(a)) continue;
    n[a] = (n[a] ?? 0) + 1;
    if (n[a] === MAX_POINTS) done.push(a);
  }
  return { build: done[0] ?? null, order: done };
}

const bump = (o, k, win) => { const x = (o[k] ??= [0, 0]); x[0]++; if (win) x[1]++; };

/**
 * Adds one run's player to a day's totals.
 * day.heroes[key] = { n, w, builds: { ability: { n, w, items: {item: [n, w]}, orders: {"a>b": [n, w]}, slots: [{ability: n}] } } }
 */
export function addPlayer(day, p, hero, maps) {
  const win = !!p.win;
  const H = (day.heroes[hero.key] ??= { n: 0, w: 0, builds: {} });
  H.n++; if (win) H.w++;
  const ups = (p.ability_upgrades_arr ?? []).map((id) => maps.ab.get(id)).filter(Boolean);
  const { build, order } = buildOf(ups, Object.keys(hero.byAbility));
  if (!build) return;
  const B = (H.builds[build] ??= { n: 0, w: 0, items: {}, orders: {}, slots: [] });
  B.n++; if (win) B.w++;
  const items = new Set(['item_0', 'item_1', 'item_2', 'item_3', 'item_4', 'item_5', 'backpack_0', 'backpack_1', 'backpack_2'].map((s) => maps.it.get(p[s])).filter(Boolean));
  for (const it of items) bump(B.items, it, win);
  bump(B.orders, order.join('>'), win);
  const own = ups.filter((a) => hero.abilities.includes(a)).slice(0, 15);
  own.forEach((a, i) => { const s = (B.slots[i] ??= {}); s[a] = (s[a] ?? 0) + 1; });
}

/** Sums a hero's builds over days. */
export function sumDays(days) {
  const out = {};
  for (const d of days) for (const [hk, H] of Object.entries(d.heroes ?? {})) {
    const O = (out[hk] ??= { n: 0, w: 0, builds: {} });
    O.n += H.n; O.w += H.w;
    for (const [bk, B] of Object.entries(H.builds)) {
      const X = (O.builds[bk] ??= { n: 0, w: 0, items: {}, orders: {}, slots: [] });
      X.n += B.n; X.w += B.w;
      for (const f of ['items', 'orders']) for (const [k, [n, w]] of Object.entries(B[f])) { const y = (X[f][k] ??= [0, 0]); y[0] += n; y[1] += w; }
      B.slots.forEach((s, i) => { const y = (X.slots[i] ??= {}); for (const [a, n] of Object.entries(s)) y[a] = (y[a] ?? 0) + n; });
    }
  }
  return out;
}

async function main() {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const budget = Number(arg('--matches', process.env.BALAGAN_MATCHES ?? 1000));
  const data = JSON.parse(readFileSync(path.join(HERE, 'data.json'), 'utf8'));
  const [idsText, odAb, odIt, odHeroes, odItems] = await Promise.all([
    fetch(IDS).then((r) => { if (!r.ok) throw new Error(`${r.status} ids`); return r.text(); }),
    json(`${OD}/constants/ability_ids`), json(`${OD}/constants/item_ids`), json(`${OD}/constants/heroes`), json(`${OD}/constants/items`),
  ]);
  const maps = idMaps(idsText, odAb, odIt);
  const heroById = new Map();
  for (const h of Object.values(odHeroes)) { const k = h.name.replace(/^npc_dota_hero_/, ''); const x = data.heroes.find((y) => y.key === k); if (x) heroById.set(h.id, x); }

  const prev = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { days: {} };
  const now = Math.floor(Date.now() / 1000);

  // every run of the last day: the heroes' win rates
  const wr = await sql(`select h, count(*) n, sum(case when radiant_win then 1 else 0 end) w from public_matches, unnest(radiant_team) h where game_mode=${MODE} and start_time > ${now - 86400} group by h`);
  const heroes = {};
  for (const r of wr) { const h = heroById.get(Number(r.h)); if (h) heroes[h.key] = { n: Number(r.n), w: Number(r.w) }; }
  const total = wr.reduce((a, r) => [a[0] + Number(r.n), a[1] + Number(r.w)], [0, 0]);

  // a sample of finished runs from the last day, spread by match id
  const salt = Math.floor(Math.random() * 97);
  const ids = (await sql(`select match_id from public_matches where game_mode=${MODE} and start_time between ${now - 86400} and ${now - 3 * 3600} and match_id % 97 = ${salt} limit ${budget}`)).map((r) => r.match_id);
  const date = new Date().toISOString().slice(0, 10);
  const day = prev.days[date] ?? { runs: 0, heroes: {} };
  let ok = 0, limited = 0;
  for (const id of ids) {
    let m;
    try { m = await json(`${OD}/matches/${id}`, 1); limited = 0; } catch (e) {
      // rate limited: wait a minute and go on; three times running is the day's limit
      if (/^429/.test(e.message)) { if (++limited >= 3) { console.warn('OpenDota limit reached'); break; } await sleep(65_000); } else console.warn(String(e.message));
      continue;
    } finally { await sleep(1100); }
    if (m.game_mode !== MODE || !m.players?.length) continue;
    day.runs++; ok++;
    for (const p of m.players) { const h = heroById.get(p.hero_id); if (h) addPlayer(day, p, h, maps); }
    if (ok % 100 === 0) console.log(`${ok} runs`);
  }
  const days = { ...prev.days, [date]: day };
  for (const d of Object.keys(days).sort().slice(0, -DAYS)) delete days[d];
  // names, prices and pictures of the regular items seen, so the pages build offline
  const seen = new Set(Object.values(days).flatMap((d) => Object.values(d.heroes).flatMap((h) => Object.values(h.builds).flatMap((b) => Object.keys(b.items)))));
  const items = {};
  for (const k of [...seen].sort()) { const x = odItems[k.replace(/^item_/, '')]; if (x?.dname) items[k] = { name: x.dname, cost: x.cost ?? 0, icon: x.img ? `items/${x.img.split('/').pop().split('?')[0]}` : null }; }
  const out = { updated: new Date().toISOString(), runsDay: Math.round(total[0] / 4), winPct: total[0] ? total[1] / total[0] : 0, heroes, items, days };
  writeFileSync(OUT, `${JSON.stringify(out)}\n`);
  console.log(`balagan stats: ${ok} runs sampled today, ${Object.values(days).reduce((a, d) => a + d.runs, 0)} in ${Object.keys(days).length} days; ${Math.round(total[0] / 4)} runs in the last day`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main().catch((e) => { console.error(e); process.exit(1); });
