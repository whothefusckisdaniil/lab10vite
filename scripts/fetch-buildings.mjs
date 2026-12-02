// Where every building stands, from one parsed replay: STRATZ's playback data
// (match.playbackData.buildingEvents) gives each building's position in map
// cells (the same cells as OpenDota's ward and death positions). Writes them
// into src/match/map/buildings.json under the OpenDota patch id they hold from.
// Run once per map change, with a recent parsed match of that patch (STRATZ
// keeps playback data for recent matches only).
// Usage: STRATZ_API_TOKEN=… node scripts/fetch-buildings.mjs <matchId> <patchId>
//   (or put STRATZ_API_TOKEN in .env; the token is only sent to STRATZ)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'src', 'match', 'map', 'buildings.json');
const [matchId, patchId] = process.argv.slice(2);
if (!/^\d+$/.test(matchId ?? '') || !/^\d+$/.test(patchId ?? '')) {
  console.error('usage: node scripts/fetch-buildings.mjs <matchId> <patchId>');
  process.exit(1);
}
const fromEnv = () => {
  try { return /^STRATZ_API_TOKEN=(.*)$/m.exec(fs.readFileSync(path.join(root, '.env'), 'utf8'))?.[1]?.trim().replace(/^["']|["']$/g, ''); } catch { return undefined; }
};
const token = process.env.STRATZ_API_TOKEN || fromEnv();
if (!token) { console.error('STRATZ_API_TOKEN is not set'); process.exit(1); }

// STRATZ npcId → the building's name in the match log (npc_dota_<good|bad>guys_<name>)
const NAMES = {
  16: 'tower1_top', 17: 'tower1_mid', 18: 'tower1_bot', 19: 'tower2_top', 20: 'tower2_mid', 21: 'tower2_bot',
  22: 'tower3_top', 23: 'tower3_mid', 24: 'tower3_bot', 25: 'tower4',
  26: 'tower1_top', 27: 'tower1_mid', 28: 'tower1_bot', 29: 'tower2_top', 30: 'tower2_mid', 31: 'tower2_bot',
  32: 'tower3_top', 33: 'tower3_mid', 34: 'tower3_bot', 35: 'tower4',
  38: 'melee_rax_top', 39: 'melee_rax_mid', 40: 'melee_rax_bot', 41: 'range_rax_top', 42: 'range_rax_mid', 43: 'range_rax_bot',
  44: 'melee_rax_top', 45: 'melee_rax_mid', 46: 'melee_rax_bot', 47: 'range_rax_top', 48: 'range_rax_mid', 49: 'range_rax_bot',
  50: 'fort', 51: 'fort',
};

const query = `{ match(id: ${matchId}) { playbackData { buildingEvents { indexId npcId isRadiant positionX positionY } } } }`;
const res = await fetch('https://api.stratz.com/graphql', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'User-Agent': 'STRATZ_API' },
  body: JSON.stringify({ query }),
});
const body = await res.json();
const events = body.data?.match?.playbackData?.buildingEvents ?? [];
if (!events.length) { console.error(`no building data for match ${matchId} (HTTP ${res.status}; STRATZ keeps playback data for recent parsed matches only)`); process.exit(1); }

const seen = new Set();
const layout = { radiant: {}, dire: {} };
for (const e of events) {
  const name = NAMES[e.npcId];
  if (!name || seen.has(e.indexId)) continue; // outposts and others: not buildings of the log
  seen.add(e.indexId);
  const side = layout[e.isRadiant ? 'radiant' : 'dire'];
  (side[name] ??= []).push([e.positionX, e.positionY]);
}
const count = (s) => Object.values(s).reduce((n, l) => n + l.length, 0);
if (count(layout.radiant) !== 18 || count(layout.dire) !== 18) {
  console.error(`expected 18 buildings a side, got ${count(layout.radiant)} / ${count(layout.dire)}`);
  process.exit(1);
}
for (const side of Object.values(layout)) for (const l of Object.values(side)) l.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

const all = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {};
all[patchId] = { match: Number(matchId), cells: layout };
fs.writeFileSync(out, `${JSON.stringify(all, null, 2)}\n`);
console.log(`buildings: patch ${patchId} from match ${matchId} → ${path.relative(root, out)}`);
