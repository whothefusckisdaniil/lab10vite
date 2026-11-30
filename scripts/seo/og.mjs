#!/usr/bin/env node
/**
 * Open Graph cards (1200 × 630) for the public pages: logo, the page's H1 and
 * description, and a piece of its real screenshot — what Discord, Telegram
 * and social networks show for a shared link. Run after changing the texts or
 * the screenshots:  node scripts/seo/og.mjs   (needs Playwright's Chromium)
 * Output: public/og/<lang>/<slug>.png (committed).
 */
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { PAGES, SLUGS } from './content.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

async function card(slug, lang) {
  const p = PAGES[slug][lang];
  const shot = (await readFile(path.join(root, 'public/shots', lang, `${p.shot.file}.jpg`))).toString('base64');
  const logo = (await readFile(path.join(root, 'public/brand/lastpick-horizontal.svg'))).toString('base64');
  return `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&family=Unbounded:wght@700&display=swap" rel="stylesheet">
<style>
  * { margin: 0; box-sizing: border-box; }
  body { width: 1200px; height: 630px; overflow: hidden; background: radial-gradient(900px 500px at 85% 20%, rgba(255,180,58,0.16), transparent 60%), #090B0F; color: #E8ECF2; font-family: Inter, sans-serif; position: relative; }
  .text { position: absolute; left: 64px; top: 64px; width: 560px; }
  .logo { height: 40px; }
  h1 { font-family: Unbounded, sans-serif; font-size: ${p.h1.length > 34 ? 44 : 52}px; line-height: 1.15; margin-top: 56px; }
  p { color: #8A94A6; font-size: 24px; line-height: 1.4; margin-top: 20px; }
  .url { position: absolute; left: 64px; bottom: 56px; color: #FFB43A; font-weight: 600; font-size: 24px; }
  .shot { position: absolute; left: 680px; top: 72px; width: 640px; height: 560px; border-radius: 18px; border: 2px solid #232B38; overflow: hidden; box-shadow: 0 30px 80px rgba(0,0,0,0.6); }
  .shot img { width: 100%; height: auto; display: block; }
</style></head><body>
  <div class="text"><img class="logo" src="data:image/svg+xml;base64,${logo}"><h1>${esc(p.h1)}</h1><p>${esc(p.description)}</p></div>
  <div class="url">lastpick.pro</div>
  <div class="shot"><img src="data:image/jpeg;base64,${shot}"></div>
</body></html>`;
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
for (const lang of ['en', 'ru']) {
  await mkdir(path.join(root, 'public/og', lang), { recursive: true });
  for (const slug of SLUGS) {
    await page.setContent(await card(slug, lang), { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(root, 'public/og', lang, `${slug}.png`) });
    console.log('og', lang, slug);
  }
}
await browser.close();
