/**
 * Midway of Madness run statistics from OpenDota (no key, no secrets):
 * which ability each hero maxes first (its build, and so its souvenir), the
 * builds' win rates, the items winners end with, the leveling order, and the
 * souvenirs a run took: the first and those taken after it.
 *
 *   node scripts/balagan/stats.mjs [--matches 800] [--souvenirs 150]
 *
 * Runs are game_mode 19. The SQL explorer gives every run's heroes and result
 * (the heroes' win rates); a run's items and leveling come from
 * /api/matches/<id>, so each day adds a sample and the last DAYS days are
 * summed. A build is the ability that reaches its 4th point first.
 *
 * Souvenirs are not in OpenDota's match data. They are in the replay's small
 * metadata file on Valve's replay servers (<match>_<salt>.meta.bz2, zstd
 * inside): its dark_carnival_event_metadata (binary KeyValues) lists each
 * player's items with a souvenir flag, in the order they were taken. The
 * address needs the replay salt, which OpenDota fetches when asked
 * (POST /api/request/<id>, 10 of the free 60 calls a minute), so the first
 * --souvenirs runs of the sample are requested before the matches are read.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseKV1 } from './kv.mjs';
import { fetchRetry } from './net.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'stats.json');
const OD = 'https://api.opendota.com/api';
const IDS = 'https://raw.githubusercontent.com/SteamDatabase/GameTracking-Dota2/master/game/dota_addons/dark_carnival/scripts/npc/npc_ability_ids_custom.txt';
const MODE = 19;
const DAYS = 14;
const MAX_POINTS = 4;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/**
 * OpenDota's free limits come back in the headers: calls left this minute and
 * today (a parse request costs 10; a refused call still counts). Before a call
 * that the minute cannot afford, wait for the next minute; a 429 waits too.
 */
const limit = { minute: 60, day: Infinity };
async function od(url, { method = 'GET', cost = 1, tries = 3 } = {}) {
  for (let i = 0; ; i++) {
    if (limit.day < cost + 20) throw new Error('429 OpenDota day limit');
    if (limit.minute < cost) { await sleep(61_000); limit.minute = 60; }
    // a request that never answers must not hold the run: 30 s, then it counts as a failed try
    let r;
    try { r = await fetch(url, { method, signal: AbortSignal.timeout(30_000) }); } catch (e) {
      if (i + 1 >= tries) throw new Error(`no answer: ${url.replace(/sql=.*/, 'sql=…')} (${e.message})`);
      await sleep(5_000);
      continue;
    }
    const m = Number(r.headers.get('x-rate-limit-remaining-minute')), d = Number(r.headers.get('x-rate-limit-remaining-day'));
    if (Number.isFinite(m)) limit.minute = m;
    if (Number.isFinite(d)) limit.day = d;
    if (r.ok) return r.json();
    if (i + 1 >= tries || (r.status !== 429 && r.status < 500)) throw new Error(`${r.status} ${url.replace(/sql=.*/, 'sql=…')}`);
    if (r.status === 429) limit.minute = 0; else await sleep(5_000);
  }
}
const json = (url) => od(url);
const sql = (q) => json(`${OD}/explorer?sql=${encodeURIComponent(q)}`).then((d) => d.rows);

/** Binary KeyValues (\`VBKV\` + crc32, then KV1 binary) as [key, value] pairs, nested lists for sections. */
export function parseVBKV(b) {
  let i = b.toString('latin1', 0, 4) === 'VBKV' ? 8 : 0;
  const cstr = () => { const e = b.indexOf(0, i); const s = b.toString('utf8', i, e); i = e + 1; return s; };
  const node = () => {
    const out = [];
    for (;;) {
      const t = b[i++];
      if (t === 8 || t === 11 || t === undefined) return out;
      const k = cstr();
      let v;
      if (t === 0) v = node();
      else if (t === 1) v = cstr();
      else if (t === 2) { v = b.readInt32LE(i); i += 4; }
      else if (t === 3) { v = b.readFloatLE(i); i += 4; }
      else if (t === 4 || t === 6) { v = b.readUInt32LE(i); i += 4; }
      else if (t === 7 || t === 10) { v = b.readBigInt64LE(i); i += 8; }
      else throw new Error(`KeyValues type ${t}`);
      out.push([k, v]);
    }
  };
  return node();
}
const kvGet = (kv, k) => (Array.isArray(kv) ? kv.find((x) => x[0] === k)?.[1] : undefined);

/**
 * The souvenirs each player of a run took, in order, from the replay's
 * metadata file (zstd or plain): [{ abilities, souvenirs }], or null.
 */
export function metaSouvenirs(file) {
  let buf = file;
  if (buf[0] === 0x28 && buf[1] === 0xb5) { if (!zlib.zstdDecompressSync) return null; buf = zlib.zstdDecompressSync(buf); }
  const at = buf.indexOf('VBKV');
  if (at < 0) return null;
  const ev = kvGet(parseVBKV(buf.subarray(at)), 'dark_carnival_event_metadata');
  const players = kvGet(ev, 'player_list');
  if (!players) return null;
  return players.map(([, P]) => ({
    abilities: (kvGet(P, 'ability_list') ?? []).map(([, a]) => kvGet(a, 'name')).filter(Boolean),
    souvenirs: (kvGet(P, 'item_list') ?? []).filter(([, it]) => kvGet(it, 'souvenir') === 1).map(([, it]) => kvGet(it, 'name')).filter(Boolean),
    // the Strange Exchange points the player had spent (which nodes is not in the file)
    points: typeof kvGet(P, 'active_blessing_points') === 'number' ? kvGet(P, 'active_blessing_points') : null,
  }));
}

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

/**
 * How a day's builds were called: 3 = by the first souvenir when the replay gave it, else an ultimate learned
 * before level 6 (its souvenir allows that), else the first ability to get its 4th point. Days before it (no `v`)
 * called every run by the 4th point, so an ultimate (3 levels) never had a run; 2 counted the first upgrades among the
 * abilities with a souvenir only, so a hero leveling one without (Snapfire's Scatterblast) reached level 6 in them and
 * nearly every run was the ultimate's.
 */
export const BUILD_RULE = 3;
export const newDay = () => ({ runs: 0, heroes: {}, v: BUILD_RULE });

/** The hero's abilities whose souvenir lets them be learned at level 1 (ultimates): learned that early, the souvenir was taken. */
export function earlyAbilities(hero, data) {
  return Object.entries(hero.byAbility).filter(([, ss]) => ss.some((k) => (data.souvenirs[k]?.en ?? []).some((b) => /can be learned at level 1/i.test(b.t)))).map(([a]) => a);
}

/** Upgrades before level 6 (of all the hero's abilities): an early-learned ultimate among them calls the build. */
const EARLY_UPGRADES = 5;

/**
 * The build of a run and the order its abilities got their MAX_POINTS-th point. The build is the ability of the first
 * souvenir when it is known; else an `early` ability learned in the first EARLY_UPGRADES points (`all`: the hero's
 * abilities, those without a souvenir too; the upgrades as given without it); else the first ability to get its
 * MAX_POINTS-th point.
 */
export function buildOf(upgrades, abilities, { first = null, early = [], all = null } = {}) {
  const n = {};
  const done = [];
  const own = upgrades.filter((a) => abilities.includes(a));
  for (const a of own) {
    n[a] = (n[a] ?? 0) + 1;
    if (n[a] === MAX_POINTS) done.push(a);
  }
  const soon = (all ? upgrades.filter((a) => all.includes(a)) : upgrades).slice(0, EARLY_UPGRADES).find((a) => early.includes(a));
  const build = (first && abilities.includes(first) ? first : null) ?? soon ?? done[0] ?? null;
  return { build, order: build && !done.includes(build) ? [build, ...done] : build ? [build, ...done.filter((a) => a !== build)] : done };
}

const bump = (o, k, win) => { const x = (o[k] ??= [0, 0]); x[0]++; if (win) x[1]++; };

/**
 * Adds one run's player to a day's totals.
 * day.heroes[key] = { n, w, builds: { ability: { n, w, items: {item: [n, w]}, orders: {"a>b": [n, w]}, slots: [{ability: n}] } },
 *   sf: {first souvenir: [n, w]}, sc: {"first>taken after it": [n, w]} }
 * `souvenirs`: the player's souvenirs in the order taken, when the replay's metadata was read.
 */
/** Strange Exchange points in steps of POINT_STEP: "0" is 0–9, "10" is 10–19, … */
export const POINT_STEP = 10;
export const pointBucket = (x) => String(Math.min(150, Math.floor(x / POINT_STEP) * POINT_STEP));

export function addPlayer(day, p, hero, maps, souvenirs = null, points = null) {
  const win = !!p.win;
  const H = (day.heroes[hero.key] ??= { n: 0, w: 0, builds: {} });
  H.n++; if (win) H.w++;
  if (points != null) bump((H.bp ??= {}), pointBucket(points), win);
  if (souvenirs?.length) {
    const [first, ...rest] = souvenirs;
    bump((H.sf ??= {}), first, win);
    for (const t of new Set(rest)) if (t !== first) bump((H.sc ??= {}), `${first}>${t}`, win);
  }
  const ups = (p.ability_upgrades_arr ?? []).map((id) => maps.ab.get(id)).filter(Boolean);
  const abilities = Object.keys(hero.byAbility);
  const first = souvenirs?.length ? abilities.find((a) => hero.byAbility[a].includes(souvenirs[0])) ?? null : null;
  const { build, order } = buildOf(ups, abilities, { first, early: hero.early ?? [], all: hero.abilities });
  const items = new Set(['item_0', 'item_1', 'item_2', 'item_3', 'item_4', 'item_5', 'backpack_0', 'backpack_1', 'backpack_2'].map((s) => maps.it.get(p[s])).filter(Boolean));
  // the hero's items over every run, its build known or not (Invoker levels his orbs: no ability gets a 4th point)
  for (const it of items) bump((H.items ??= {}), it, win);
  if (!build) return;
  const B = (H.builds[build] ??= { n: 0, w: 0, items: {}, orders: {}, slots: [] });
  B.n++; if (win) B.w++;
  for (const it of items) bump(B.items, it, win);
  bump(B.orders, order.join('>'), win);
  const own = ups.filter((a) => hero.abilities.includes(a)).slice(0, 15);
  own.forEach((a, i) => { const s = (B.slots[i] ??= {}); s[a] = (s[a] ?? 0) + 1; });
}

/** Sums a hero's builds over days. */
export function sumDays(days) {
  const out = {};
  for (const d of days) for (const [hk, H] of Object.entries(d.heroes ?? {})) {
    const O = (out[hk] ??= { n: 0, w: 0, builds: {}, sf: {}, sc: {}, bp: {}, items: {} });
    O.n += H.n; O.w += H.w;
    for (const f of ['sf', 'sc', 'bp', 'items']) for (const [k, [n, w]] of Object.entries(H[f] ?? {})) { const y = (O[f][k] ??= [0, 0]); y[0] += n; y[1] += w; }
    for (const [bk, B] of Object.entries(H.builds)) {
      const X = (O.builds[bk] ??= { n: 0, w: 0, items: {}, orders: {}, slots: [] });
      X.n += B.n; X.w += B.w;
      for (const f of ['items', 'orders']) for (const [k, [n, w]] of Object.entries(B[f])) { const y = (X[f][k] ??= [0, 0]); y[0] += n; y[1] += w; }
      B.slots.forEach((s, i) => { const y = (X.slots[i] ??= {}); for (const [a, n] of Object.entries(s)) y[a] = (y[a] ?? 0) + n; });
    }
  }
  return out;
}

/**
 * The souvenirs of every day ever sampled, per hero: { date: { hero: { sf, sc } } }. The days still in the window
 * are copied over (today's grows); the older ones stay as they were, so the replays' few souvenirs add up.
 */
export function keepSouvenirs(kept, days) {
  const out = { ...(kept ?? {}) };
  for (const [d, v] of Object.entries(days)) {
    const s = {};
    for (const [hk, H] of Object.entries(v.heroes ?? {})) if (H.sf || H.sc) s[hk] = { sf: H.sf ?? {}, sc: H.sc ?? {} };
    if (Object.keys(s).length) out[d] = s;
  }
  return out;
}

/** Sums the kept souvenirs of the given days: { hero: { sf, sc } }. */
export function sumSouvenirs(souvDays, dates) {
  const out = {};
  for (const d of dates) for (const [hk, H] of Object.entries(souvDays[d] ?? {})) {
    const O = (out[hk] ??= { sf: {}, sc: {} });
    for (const f of ['sf', 'sc']) for (const [k, [n, w]] of Object.entries(H[f] ?? {})) { const y = (O[f][k] ??= [0, 0]); y[0] += n; y[1] += w; }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Every run since the mode's launch: per UTC day, per hero              */
/* ------------------------------------------------------------------ */

/** The first day asked for; the days before the mode's launch come back empty and are kept so. */
export const TOTALS_FROM = '2026-12-01';
const DAY = 86400;
const isoDay = (t) => new Date(t * 1000).toISOString().slice(0, 10);

/** The complete UTC days still to fetch: never fetched, or fetched within 6 hours of their end (OpenDota was still adding runs). */
export function totalsTodo(totals, now) {
  const out = [];
  for (let a = Date.parse(`${TOTALS_FROM}T00:00:00Z`) / 1000; a + DAY <= now; a += DAY) {
    const t = totals[isoDay(a)];
    if (!t || (t.at ?? 0) < a + DAY + 6 * 3600) out.push(isoDay(a));
  }
  return out;
}

/** Adds up a hero's [runs, wins] over the days → { n, w, heroes: { key: [n, w] }, from, to, days: [{ d, n, w }] }; runs are the hero rows ÷ 4. */
export function sumTotals(totals) {
  const days = Object.keys(totals ?? {}).sort().filter((d) => totals[d].n > 0);
  const heroes = {};
  let rows = 0, wins = 0;
  const list = days.map((d) => {
    const T = totals[d];
    for (const [k, [n, w]] of Object.entries(T.heroes)) { const y = (heroes[k] ??= [0, 0]); y[0] += n; y[1] += w; }
    rows += T.n; wins += T.w;
    return { d, n: Math.round(T.n / 4), w: T.n ? T.w / T.n : 0 };
  });
  return { n: Math.round(rows / 4), w: rows ? wins / rows : 0, heroes, from: days[0] ?? null, to: days.at(-1) ?? null, days: list };
}

/**
 * One UTC day's runs by hero from the SQL explorer. It gives up on a query
 * after ~15 s, and the older days are slower: a whole day, else in 6-hour,
 * then 2-hour parts; each part tried 3 times. null when it still fails.
 */
async function dayTotals(date, heroKey) {
  const a = Date.parse(`${date}T00:00:00Z`) / 1000;
  const part = async (from, to) => {
    for (let i = 0; i < 3; i++) {
      const d = await od(`${OD}/explorer?sql=${encodeURIComponent(`select h, count(*) n, sum(case when radiant_win then 1 else 0 end) w from public_matches, unnest(radiant_team) h where game_mode=${MODE} and start_time >= ${from} and start_time < ${to} group by h`)}`, { tries: 2 }).catch(() => null);
      if (d?.rows) return d.rows;
      await sleep(4_000);
    }
    throw new Error(`explorer gave up on ${date}`);
  };
  for (const step of [DAY, 6 * 3600, 2 * 3600]) {
    try {
      const rows = [];
      for (let t = a; t < a + DAY; t += step) rows.push(...await part(t, t + step));
      const out = { n: 0, w: 0, heroes: {}, at: Math.floor(Date.now() / 1000) };
      for (const r of rows) {
        const n = Number(r.n), w = Number(r.w);
        out.n += n; out.w += w;
        const k = heroKey(Number(r.h));
        if (k) { const y = (out.heroes[k] ??= [0, 0]); y[0] += n; y[1] += w; }
      }
      return out;
    } catch { /* smaller parts */ }
  }
  return null;
}

/** Fetches the missing days (at most `max`, oldest first, until `until`) into totals; returns how many came. */
async function fillTotals(totals, heroKey, { now, until, max = 40 }) {
  let got = 0;
  for (const d of totalsTodo(totals, now).slice(0, max)) {
    if (Date.now() > until) break;
    const t = await dayTotals(d, heroKey);
    if (t) { totals[d] = t; got++; console.log(`totals ${d}: ${Math.round(t.n / 4)} runs, ${t.n ? Math.round((t.w / t.n) * 1000) / 10 : 0}% won`); } else console.warn(`totals ${d}: no answer`);
  }
  return got;
}

/* ------------------------------------------------------------------ */
/* Many more runs' items and leveling, from STRATZ                       */
/* ------------------------------------------------------------------ */

/*
 * OpenDota gives one run per call (a couple of thousand a day, free). STRATZ
 * has the same runs, items and leveling identical, 100 to a request — but
 * only ~30 hours after they end. So each run of this script queues the ids
 * of a share of the last hours' runs (OpenDota's explorer is fast on recent
 * runs, slow on old ones), and reads from STRATZ the queued hours that are
 * old enough. The queue is scripts/balagan/queue.json, ids delta-coded.
 */
const STRATZ = 'https://api.stratz.com/graphql';
const QUEUE = path.join(HERE, 'queue.json');
/** One run in QUEUE_MOD is queued (~65,000 a day at 1.3 million runs; 400 requests twice a day read 80,000). */
export const QUEUE_MOD = 20;
const LAG = 30 * 3600; // STRATZ has a run ~30 hours after it
const KEEP = DAYS * 86400; // a queued hour older than the statistics' window is dropped, read or not

/** Sorted ids → "first,delta,delta…" in base 36. */
export function encodeIds(ids) {
  const s = [...ids].sort((a, b) => a - b);
  return s.map((x, i) => (i ? x - s[i - 1] : x).toString(36)).join(',');
}
export function decodeIds(str) {
  let x = 0;
  return str ? str.split(',').map((d, i) => (x = i ? x + parseInt(d, 36) : parseInt(d, 36))) : [];
}

/** A STRATZ match's player in OpenDota's shape (what addPlayer reads): win, final items, ability upgrades in order. */
export function stratzPlayer(m, p) {
  const out = { hero_id: p.heroId, win: p.isRadiant === m.didRadiantWin ? 1 : 0 };
  for (let i = 0; i < 6; i++) out[`item_${i}`] = p[`item${i}Id`] ?? 0;
  for (let i = 0; i < 3; i++) out[`backpack_${i}`] = p[`backpack${i}Id`] ?? 0;
  out.ability_upgrades_arr = [...(p.abilities ?? [])].sort((a, b) => (a.time ?? 0) - (b.time ?? 0) || (a.level ?? 0) - (b.level ?? 0)).map((a) => a.abilityId);
  return out;
}

/** Queues the runs started since the queue's last hour (at most 36 hours back), in 6-hour parts. */
export async function queueRuns(queue, { now, end = Math.floor((now - 3600) / 3600) * 3600, back = 36 * 3600, mod = QUEUE_MOD, until = Infinity }) {
  // whole hours up to `end` (an hour back by default: the runs have ended)
  let from = Math.max(queue.at ?? 0, end - back);
  while (from < end && Date.now() < until) {
    const to = Math.min(end, from + 6 * 3600);
    const rows = await od(`${OD}/explorer?sql=${encodeURIComponent(`select match_id, start_time from public_matches where game_mode=${MODE} and start_time >= ${from} and start_time < ${to} and match_id % ${mod} = 0`)}`, { tries: 2 }).then((d) => d.rows).catch(() => null);
    if (!rows) { console.warn(`queue: no answer for ${isoDay(from)} ${new Date(from * 1000).getUTCHours()}h`); break; }
    const byHour = {};
    for (const r of rows) (byHour[Math.floor(r.start_time / 3600) * 3600] ??= []).push(Number(r.match_id));
    for (const [h, ids] of Object.entries(byHour)) queue.h[h] = encodeIds([...decodeIds(queue.h[h] ?? ''), ...ids]);
    queue.at = to;
    from = to;
    console.log(`queue: +${rows.length} runs`);
  }
}

/**
 * Reads the queued hours that STRATZ has by now, newest first, 100 runs to a
 * request, at most `budget` requests; adds each run's players to the day it
 * was played. A run STRATZ doesn't have (an abandoned one) is let go.
 */
async function readStratz(queue, days, { now, until, budget, token, heroById, maps }) {
  let asked = 0, runs = 0;
  // the newest hours STRATZ has first (they matter most; an old hour left unread is dropped after the window)
  for (const h of Object.keys(queue.h).map(Number).sort((a, b) => b - a)) {
    if (h < now - KEEP) { delete queue.h[h]; continue; }
    if (h + 3600 > now - LAG) continue;
    if (asked >= budget || Date.now() >= until) break;
    let ids = decodeIds(queue.h[h]);
    while (ids.length && asked < budget && Date.now() < until) {
      const batch = ids.slice(0, 100);
      const q = `{ ${batch.map((id, i) => `m${i}: match(id: ${id}) { id didRadiantWin players { heroId isRadiant item0Id item1Id item2Id item3Id item4Id item5Id backpack0Id backpack1Id backpack2Id abilities { abilityId time level } } }`).join(' ')} }`;
      let j = null;
      for (let t = 0; t < 3 && !j; t++) {
        asked++;
        const r = await fetch(STRATZ, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'User-Agent': 'STRATZ_API' }, body: JSON.stringify({ query: q }), signal: AbortSignal.timeout(60_000) }).catch(() => null);
        if (r?.ok) j = await r.json().catch(() => null);
        else if (r?.status === 429) await sleep(60_000);
        else await sleep(5_000);
        await sleep(450); // under 150 a minute
      }
      if (!j?.data) { console.warn('stratz: no answer, stopping'); return { asked, runs }; }
      const day = (days[isoDay(h)] ??= newDay());
      for (const m of Object.values(j.data)) {
        if (!m?.players?.length) continue;
        day.runs++; day.stratz = (day.stratz ?? 0) + 1; runs++;
        for (const p of m.players) { const hero = heroById.get(p.heroId); if (hero) addPlayer(day, stratzPlayer(m, p), hero, maps); }
      }
      ids = ids.slice(100);
    }
    if (ids.length) { queue.h[h] = encodeIds(ids); break; }
    delete queue.h[h];
  }
  return { asked, runs };
}

async function main() {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const budget = Number(arg('--matches', process.env.BALAGAN_MATCHES ?? 800));
  const souvBudget = Number(arg('--souvenirs', process.env.BALAGAN_SOUVENIRS ?? 150));
  // stop reading in time to save what was read (the workflow's own limit is longer)
  const until = Date.now() + Number(arg('--minutes', 70)) * 60_000;
  const data = JSON.parse(readFileSync(path.join(HERE, 'data.json'), 'utf8'));
  const [idsText, odAb, odIt, odHeroes, odItems] = await Promise.all([
    fetchRetry(IDS).then((r) => { if (!r.ok) throw new Error(`${r.status} ids`); return r.text(); }),
    json(`${OD}/constants/ability_ids`), json(`${OD}/constants/item_ids`), json(`${OD}/constants/heroes`), json(`${OD}/constants/items`),
  ]);
  const maps = idMaps(idsText, odAb, odIt);
  for (const h of data.heroes) h.early = earlyAbilities(h, data);
  const heroById = new Map();
  for (const h of Object.values(odHeroes)) { const k = h.name.replace(/^npc_dota_hero_/, ''); const x = data.heroes.find((y) => y.key === k); if (x) heroById.set(h.id, x); }

  const prev = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { days: {} };
  const now = Math.floor(Date.now() / 1000);

  // every run since the launch, day by day (kept for good; the days still missing are fetched, 15 minutes at most)
  const totals = { ...(prev.totals ?? {}) };
  const heroKey = (id) => heroById.get(id)?.key ?? null;
  await fillTotals(totals, heroKey, { now, until: Math.min(until, Date.now() + Number(arg('--totals-minutes', 15)) * 60_000) });
  if (process.argv.includes('--totals-only')) {
    writeFileSync(OUT, `${JSON.stringify({ ...prev, totals })}\n`);
    const T = sumTotals(totals);
    console.log(`balagan totals: ${T.n} runs from ${T.from} to ${T.to}; ${totalsTodo(totals, now).length} days still missing`);
    return;
  }

  // every run of the last day: the heroes' win rates
  const wr = await sql(`select h, count(*) n, sum(case when radiant_win then 1 else 0 end) w from public_matches, unnest(radiant_team) h where game_mode=${MODE} and start_time > ${now - 86400} group by h`);
  const heroes = {};
  for (const r of wr) { const h = heroById.get(Number(r.h)); if (h) heroes[h.key] = { n: Number(r.n), w: Number(r.w) }; }
  const total = wr.reduce((a, r) => [a[0] + Number(r.n), a[1] + Number(r.w)], [0, 0]);

  // many more runs' items and leveling: queue the recent runs, read from STRATZ the ones it has by now
  const queue = existsSync(QUEUE) ? JSON.parse(readFileSync(QUEUE, 'utf8')) : { at: 0, h: {} };
  const token = process.env.STRATZ_API_TOKEN;
  const pre = { ...prev.days };
  if (token) {
    // --queue-from 2026-12-03 queues the older days once, one run in 100 (there are many of them); then the last 36 hours as usual
    // a gap left by an explorer that didn't answer is caught up the same way on the next run, older than 36 hours or not
    const qf = arg('--queue-from', null);
    if (qf && !queue.at) queue.at = Date.parse(`${qf}T00:00:00Z`) / 1000;
    const old = Math.floor((now - 36 * 3600) / 3600) * 3600;
    if (queue.at && queue.at < old) await queueRuns(queue, { now, end: old, back: Infinity, mod: Number(arg('--queue-mod', 100)), until });
    if (!queue.at || queue.at >= old) await queueRuns(queue, { now, until });
    const r = await readStratz(queue, pre, { now, until, budget: Number(arg('--stratz', process.env.BALAGAN_STRATZ ?? 400)), token, heroById, maps });
    console.log(`stratz: ${r.runs} runs in ${r.asked} requests; ${Object.values(queue.h).reduce((a, s) => a + decodeIds(s).length, 0)} queued`);
    writeFileSync(QUEUE, `${JSON.stringify(queue)}\n`);
  } else console.warn('no STRATZ_API_TOKEN: only the OpenDota sample');
  prev.days = pre;

  // a sample of finished runs from the last day, spread by match id
  const salt = Math.floor(Math.random() * 97);
  const ids = (await sql(`select match_id from public_matches where game_mode=${MODE} and start_time between ${now - 86400} and ${now - 3 * 3600} and match_id % 97 = ${salt} limit ${budget}`)).map((r) => r.match_id);
  const date = new Date().toISOString().slice(0, 10);
  const day = prev.days[date] ?? newDay();

  // ask OpenDota for the replay addresses of the first runs (their souvenirs are in the replay's metadata)
  const asked = new Set();
  for (const id of ids.slice(0, souvBudget)) {
    if (Date.now() > until - 25 * 60_000) break;
    try { await od(`${OD}/request/${id}`, { method: 'POST', cost: 10, tries: 2 }); asked.add(id); } catch (e) { console.warn(String(e.message)); if (/day limit/.test(e.message)) break; }
  }
  if (asked.size) await sleep(60_000);
  console.log(`${asked.size} replays requested`);

  const heroOfAbilities = (abilities) => data.heroes.find((h) => abilities.some((a) => h.abilities.includes(a)));
  let ok = 0, souv = 0;
  for (const id of ids) {
    if (Date.now() > until) { console.warn('out of time'); break; }
    let m;
    try { m = await od(`${OD}/matches/${id}`, { tries: 2 }); } catch (e) {
      console.warn(String(e.message));
      if (/day limit/.test(e.message)) break;
      continue;
    }
    if (m.game_mode !== MODE || !m.players?.length) continue;
    // the souvenirs, by hero, from the replay's metadata file on Valve's servers
    let byHero = null;
    if (m.replay_url) {
      try {
        const url = m.replay_url.replace(/\.dem\.bz2$/, '.meta.bz2');
        const r = await fetch(url, { signal: AbortSignal.timeout(20_000) }).catch(() => sleep(3_000).then(() => fetch(url, { signal: AbortSignal.timeout(20_000) })));
        const players = r.ok ? metaSouvenirs(Buffer.from(await r.arrayBuffer())) : null;
        if (players) { byHero = new Map(players.map((x) => [heroOfAbilities(x.abilities)?.key, x])); souv++; }
      } catch (e) { console.warn(`meta ${id}: ${e.message}`); }
    }
    day.runs++; ok++;
    if (byHero) day.souvRuns = (day.souvRuns ?? 0) + 1;
    for (const p of m.players) { const h = heroById.get(p.hero_id); if (h) { const x = byHero?.get(h.key); addPlayer(day, p, h, maps, x?.souvenirs ?? null, x?.points ?? null); } }
    if (ok % 100 === 0) console.log(`${ok} runs`);
  }
  const days = { ...prev.days, [date]: day };
  // the souvenirs a run took (from replays, now rare: OpenDota parses the mode's replays for keyed callers only)
  // are kept for good, apart from the days the window drops
  const souvDays = keepSouvenirs(prev.souvDays, days);
  for (const d of Object.keys(days).sort().slice(0, -DAYS)) delete days[d];
  // names, prices and pictures of the regular items seen, so the pages build offline
  const seen = new Set(Object.values(days).flatMap((d) => Object.values(d.heroes).flatMap((h) => Object.values(h.builds).flatMap((b) => Object.keys(b.items)))));
  const items = {};
  for (const k of [...seen].sort()) { const x = odItems[k.replace(/^item_/, '')]; if (x?.dname) items[k] = { name: x.dname, cost: x.cost ?? 0, icon: x.img ? `items/${x.img.split('/').pop().split('?')[0]}` : null }; }
  const out = { updated: new Date().toISOString(), runsDay: Math.round(total[0] / 4), winPct: total[0] ? total[1] / total[0] : 0, heroes, items, days, souvDays, totals };
  writeFileSync(OUT, `${JSON.stringify(out)}\n`);
  console.log(`balagan stats: ${ok} runs sampled today (${souv} with souvenirs), ${Object.values(days).reduce((a, d) => a + d.runs, 0)} in ${Object.keys(days).length} days; ${Math.round(total[0] / 4)} runs in the last day`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main().catch((e) => { console.error(e); process.exit(1); });
