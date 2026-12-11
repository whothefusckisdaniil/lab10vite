// Downloads the heroes' minimap icons (Steam CDN, 32×32 pixel-art PNG) to
// public/heroes/icons/<key>.png: the Wrapped player card shows them scaled up
// pixel by pixel, and its poster draws them on a <canvas> (the CDN allows
// CORS only for dota2.com). Kept as they are: a few hundred bytes each.
// Usage: node scripts/fetch-hero-icons.mjs [--force]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'public', 'heroes', 'icons');
const force = process.argv.includes('--force');
const heroes = JSON.parse(fs.readFileSync(path.join(root, 'public', 'data', 'heroes.json'), 'utf8'));
fs.mkdirSync(outDir, { recursive: true });

const PNG = [137, 80, 78, 71];
let done = 0, skipped = 0, failed = 0;
for (const h of heroes) {
  const key = h.key.replace('npc_dota_hero_', '');
  const out = path.join(outDir, `${key}.png`);
  if (!force && fs.existsSync(out)) { skipped++; continue; }
  try {
    const url = h.icon || `https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/heroes/icons/${key}.png`;
    const res = await fetch(url, { headers: { 'User-Agent': 'lastpick-hero-icons' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (!PNG.every((b, i) => buf[i] === b)) throw new Error('not a PNG');
    fs.writeFileSync(out, buf);
    done++;
  } catch (e) {
    failed++;
    console.warn(`${key}: ${e.message}`);
  }
}
console.log(`hero icons: ${done} written, ${skipped} kept, ${failed} failed → public/heroes/icons/`);
if (failed) process.exitCode = 1;
