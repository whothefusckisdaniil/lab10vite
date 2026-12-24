/**
 * Remembers every matchup pair that has a page today in
 * scripts/seo/pairs-seen.json, so the page stays published when the pair
 * leaves a hero's top counters (see pairPages in heroes.mjs): a page search
 * engines already show must not turn into a 404 the next day.
 *
 *   node scripts/seo/remember-pairs.mjs [dataRoot]
 *
 * dataRoot: where public/data lives (default: the repo) — the daily data
 * refresh runs it after the new dataset is in place.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { currentPairs, loadSeenPairs, makeModel, PAIRS_SEEN_FILE } from './heroes.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dataRoot = path.resolve(process.argv[2] ?? repo);
const read = (p) => JSON.parse(readFileSync(path.join(dataRoot, p), 'utf8'));
const model = makeModel({
  heroes: read('public/data/heroes.json'),
  meta: read('public/data/meta.json'),
  roles: read('public/data/role-stats.json'),
  matchups: { ALL: read('public/data/matchups.json'), ...read('public/data/matchups-by-bracket.json') },
  synergy: { ALL: read('public/data/synergy.json'), ...read('public/data/synergy-by-bracket.json') },
  buildIndex: null, build: () => null, lanes: () => null, daily: null, ru: {}, enAliases: {},
});
const before = loadSeenPairs(repo);
const all = new Set([...before, ...currentPairs(model)]);
const pairs = [...all].sort((a, b) => { const [a1, a2] = a.split('-').map(Number); const [b1, b2] = b.split('-').map(Number); return a1 - b1 || a2 - b2; });
writeFileSync(path.join(repo, PAIRS_SEEN_FILE), `${JSON.stringify({ note: 'Matchup pairs that ever had a page: kept published (scripts/seo/remember-pairs.mjs).', pairs }, null, 0)}\n`);
console.log(`matchup pairs remembered: ${pairs.length} (+${pairs.length - before.length})`);
