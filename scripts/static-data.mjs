/**
 * Build-time helpers for the app's static data (public/data, public/builds).
 *
 * - dataVersion(dir): a short hash of every file under dir. The client asks
 *   for `/data/x.json?v=<hash>`, and vercel.json serves such URLs as immutable:
 *   a returning visitor reads them from the browser cache, and the next data
 *   refresh (a new deploy) changes the hash, so nobody keeps old numbers.
 * - splitByRank(): matchups-by-bracket.json and synergy-by-bracket.json hold
 *   every rank (≈3 MB each), but a page needs one. The build writes one file
 *   per rank under dist/data/rank/ (≈375 KB); the committed files stay as they
 *   are for the hero pages and the tests.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export function dataVersion(dir) {
  const h = createHash('sha256');
  const walk = (d) => {
    for (const name of readdirSync(d).sort()) {
      const p = path.join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else h.update(path.relative(dir, p)).update('\0').update(readFileSync(p)).update('\0');
    }
  };
  if (existsSync(dir)) walk(dir);
  return h.digest('hex').slice(0, 12);
}

export const RANK_FILES = { 'matchups-by-bracket.json': 'matchups', 'synergy-by-bracket.json': 'synergy' };
const SAFE = /^[A-Z0-9_]+$/;

/** { 'matchups-HERALD.json': {...}, … } from the by-bracket files' contents. */
export function rankFiles(byFile) {
  const out = {};
  for (const [file, prefix] of Object.entries(RANK_FILES)) {
    const all = byFile[file];
    if (!all) continue;
    for (const [rank, tables] of Object.entries(all)) {
      if (!SAFE.test(rank)) throw new Error(`unexpected rank id ${JSON.stringify(rank)} in ${file}`);
      out[`${prefix}-${rank}.json`] = tables;
    }
  }
  return out;
}

export function splitByRank(dataDir) {
  const byFile = {};
  for (const file of Object.keys(RANK_FILES)) {
    const p = path.join(dataDir, file);
    if (existsSync(p)) byFile[file] = JSON.parse(readFileSync(p, 'utf8'));
  }
  const files = rankFiles(byFile);
  mkdirSync(path.join(dataDir, 'rank'), { recursive: true });
  for (const [name, body] of Object.entries(files)) writeFileSync(path.join(dataDir, 'rank', name), JSON.stringify(body));
  return Object.keys(files);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const dir = process.argv[2] ?? 'dist/data';
  const names = splitByRank(dir);
  console.log(`split-by-rank: ${names.length} files in ${dir}/rank`);
}
