#!/usr/bin/env node
/**
 * Self-hosted fonts (Inter 400/600/700, Unbounded 700; SIL Open Font License):
 * no request to Google before the first paint, no extra connections. Run once
 * (or to update): node scripts/fetch-fonts.mjs → public/fonts/*.woff2 and
 * public/fonts/fonts.css (@font-face with unicode-range: a browser downloads
 * only the subsets the page uses — Latin, Cyrillic).
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CSS = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&family=Unbounded:wght@700&display=swap';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const KEEP = ['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext'];

const css = await (await fetch(CSS, { headers: { 'User-Agent': UA } })).text();
const out = ['/* Self-hosted Inter and Unbounded (SIL OFL 1.1), from Google Fonts — scripts/fetch-fonts.mjs. */'];
await mkdir(path.join(root, 'public/fonts'), { recursive: true });
// Inter is a variable font: one file serves every weight — group the weights per file
const files = new Map();
for (const m of css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*@font-face\s*{([^}]+)}/g)) {
  const [, subset, body] = m;
  if (!KEEP.includes(subset)) continue;
  const family = /font-family:\s*'([^']+)'/.exec(body)[1];
  const weight = Number(/font-weight:\s*(\d+)/.exec(body)[1]);
  const url = /url\(([^)]+)\)/.exec(body)[1];
  const range = /unicode-range:\s*([^;]+);/.exec(body)[1];
  const f = files.get(url) ?? { family, subset, range, weights: [] };
  f.weights.push(weight);
  files.set(url, f);
}
for (const [url, f] of files) {
  const lo = Math.min(...f.weights), hi = Math.max(...f.weights);
  const file = `${f.family.toLowerCase()}-${f.subset}.woff2`;
  await writeFile(path.join(root, 'public/fonts', file), Buffer.from(await (await fetch(url)).arrayBuffer()));
  out.push(`@font-face { font-family: '${f.family}'; font-style: normal; font-weight: ${lo === hi ? lo : `${lo} ${hi}`}; font-display: swap; src: url(/fonts/${file}) format('woff2'); unicode-range: ${f.range}; }`);
  console.log(file, lo, hi);
}
await writeFile(path.join(root, 'public/fonts/fonts.css'), out.join('\n') + '\n');
