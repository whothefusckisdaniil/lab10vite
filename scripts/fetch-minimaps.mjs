// Downloads the game's minimap for each map since 7.33 and stores it as WebP
// in public/maps/minimap-<patch>.webp, cut to exactly the square the replay's
// positions use (map cells 64..192 on both axes; 900 px), so the match map can
// lay any of them over 0..1 with no further offset.
//  - 7.33, 7.38: OpenDota's ward-map images (cells 64..191, 127 a side, y flipped at 191).
//  - 7.41, 7.42: the game's own minimap as published by Liquipedia (1024 px with
//    a border), placed by matching it against OpenDota's 7.40 image (edge
//    correlation; the offsets below are the result).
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
const OD = (p) => `https://raw.githubusercontent.com/odota/web/master/public/assets/images/dota2/map/detailed_${p}.jpg`;
// OpenDota's 900 px image: u = (cell − 64)/127·900, v = (191 − cell)/127·900 → our square starts 7.09 px above it, 907.1 px a side
const OD_CROP = { x: 0, y: -900 / 127, size: (900 * 128) / 127 };
// keep in step with MINIMAPS in src/match/map/layout.ts
const MAPS = [
  { file: 'minimap-733.webp', src: OD('733'), crop: OD_CROP },
  { file: 'minimap-738.webp', src: OD('738'), crop: OD_CROP },
  { file: 'minimap-741.webp', src: 'https://liquipedia.net/commons/images/9/9e/Gamemap_7.41_minimap_dota2_gameasset.png', crop: { x: 116.3, y: 91.1, size: 818.2 } },
  { file: 'minimap-742.webp', src: 'https://liquipedia.net/commons/images/b/b3/Gamemap_7.42_minimap_dota2_gameasset.png', crop: { x: 72, y: 62.8, size: 898 } },
];
const SIZE = 900;
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<canvas id="c"></canvas>');
let done = 0, skipped = 0, failed = 0;
for (const m of MAPS) {
  const out = path.join(outDir, m.file);
  if (!force && fs.existsSync(out)) { skipped++; continue; }
  try {
    const res = await fetch(m.src, { headers: { 'User-Agent': 'lastpick-minimaps/1.0 (fan Dota 2 stats site)' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const type = m.src.endsWith('.png') ? 'png' : 'jpeg';
    const b64 = Buffer.from(await res.arrayBuffer()).toString('base64');
    const webp = await page.evaluate(async ([src, crop, size]) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.getElementById('c');
      c.width = size;
      c.height = size;
      const x = c.getContext('2d');
      x.fillStyle = '#0B0E12';
      x.fillRect(0, 0, size, size);
      // the crop square of the source onto the whole canvas (parts outside the source stay dark)
      const k = size / crop.size;
      x.drawImage(img, -crop.x * k, -crop.y * k, img.naturalWidth * k, img.naturalHeight * k);
      return c.toDataURL('image/webp', 0.8).split(',')[1];
    }, [`data:image/${type};base64,${b64}`, m.crop, SIZE]);
    fs.writeFileSync(out, Buffer.from(webp, 'base64'));
    done++;
    console.log(`${m.file}: ${Math.round(fs.statSync(out).size / 1024)} KB`);
    await new Promise((r) => setTimeout(r, 1500));
  } catch (e) {
    failed++;
    console.warn(`${m.file}: ${e.message}`);
  }
}
await browser.close();
console.log(`minimaps: ${done} written, ${skipped} kept, ${failed} failed → public/maps/`);
if (failed) process.exitCode = 1;
