/**
 * Small copies of the hero portraits (public/heroes/<key>.webp, 256×144):
 *   public/heroes/sq/<key>.webp  128×128 centre crop: square tiles (hero pool, picks), ≤ 64 px on screen
 *   public/heroes/sm/<key>.webp  128×72: the 64×36 portraits of the static hero pages
 * Both are sharp at 2× and a third to a half of the full file. Encoded by
 * Chromium (Playwright, already a dev dependency): no image tools needed.
 * A hero without a copy (new hero, script not re-run) falls back to the full file.
 *
 *   node scripts/portrait-variants.mjs        only missing or older copies
 *   node scripts/portrait-variants.mjs --all  every portrait
 */
import { readdir, readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'public/heroes');
const VARIANTS = [
  { dir: 'sq', w: 128, h: 128 },
  { dir: 'sm', w: 128, h: 72 },
];
const QUALITY = 0.82;
const all = process.argv.includes('--all');

const mtime = (p) => stat(p).then((s) => s.mtimeMs, () => 0);

const files = (await readdir(DIR)).filter((f) => f.endsWith('.webp'));
for (const v of VARIANTS) await mkdir(join(DIR, v.dir), { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage();
let made = 0;
let before = 0;
let after = 0;
for (const f of files) {
  const src = join(DIR, f);
  const srcTime = await mtime(src);
  const todo = [];
  for (const v of VARIANTS) if (all || (await mtime(join(DIR, v.dir, f))) < srcTime) todo.push(v);
  if (!todo.length) continue;
  const b64 = (await readFile(src)).toString('base64');
  const out = await page.evaluate(async ({ b64, todo, q }) => {
    const img = new Image();
    img.src = `data:image/webp;base64,${b64}`;
    await img.decode();
    return todo.map((v) => {
      const c = document.createElement('canvas');
      c.width = v.w;
      c.height = v.h;
      const ctx = c.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      // centre crop to the target aspect ratio (what object-cover shows)
      const r = Math.min(img.naturalWidth / v.w, img.naturalHeight / v.h);
      const sw = v.w * r;
      const sh = v.h * r;
      ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, 0, 0, v.w, v.h);
      return c.toDataURL('image/webp', q).split(',')[1];
    });
  }, { b64, todo, q: QUALITY });
  for (let i = 0; i < todo.length; i++) {
    const buf = Buffer.from(out[i], 'base64');
    await writeFile(join(DIR, todo[i].dir, f), buf);
    made++;
    after += buf.length;
    before += (await stat(src)).size;
  }
}
await browser.close();
console.log(`portrait variants: ${made} written${made ? ` (${Math.round(after / 1024)} KB vs ${Math.round(before / 1024)} KB full)` : ''}`);
