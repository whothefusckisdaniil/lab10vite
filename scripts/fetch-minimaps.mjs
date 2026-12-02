// Downloads the game's minimap for each map layout since 7.33 from OpenDota's
// web repo (public/assets/images/dota2/map/detailed_<patch>.jpg — the images
// OpenDota draws its ward maps on, in the same cell coordinates as the
// replay's positions) and stores them as WebP in public/maps/minimap-<patch>.webp.
// Valve's art (see docs/content-rights.md); the match map falls back to its own
// schematic when a file is missing or fails to load.
// Usage: node scripts/fetch-minimaps.mjs [--force]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'public', 'maps');
const force = process.argv.includes('--force');
// keep in step with MINIMAPS in src/match/map/layout.ts
const PATCHES = ['733', '738', '740'];
const SRC = (p) => `https://raw.githubusercontent.com/odota/web/master/public/assets/images/dota2/map/detailed_${p}.jpg`;
const SIZE = 900;
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<canvas id="c"></canvas>');
let done = 0, skipped = 0, failed = 0;
for (const p of PATCHES) {
  const out = path.join(outDir, `minimap-${p}.webp`);
  if (!force && fs.existsSync(out)) { skipped++; continue; }
  try {
    const res = await fetch(SRC(p), { headers: { 'User-Agent': 'lastpick-minimaps' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const b64 = Buffer.from(await res.arrayBuffer()).toString('base64');
    const webp = await page.evaluate(async ([src, size]) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.getElementById('c');
      c.width = size;
      c.height = size;
      c.getContext('2d').drawImage(img, 0, 0, size, size);
      return c.toDataURL('image/webp', 0.8).split(',')[1];
    }, [`data:image/jpeg;base64,${b64}`, SIZE]);
    fs.writeFileSync(out, Buffer.from(webp, 'base64'));
    done++;
    console.log(`${p}: ${Math.round(fs.statSync(out).size / 1024)} KB`);
  } catch (e) {
    failed++;
    console.warn(`${p}: ${e.message}`);
  }
}
await browser.close();
console.log(`minimaps: ${done} written, ${skipped} kept, ${failed} failed → public/maps/`);
if (failed) process.exitCode = 1;
