import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
// @ts-expect-error plain .mjs build helper
import { dataVersion, rankFiles, splitByRank } from './static-data.mjs';

describe('static data at build time', () => {
  it('splits the by-bracket files into one file per rank, rows unchanged', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'lp-split-'));
    const m = { HERALD_GUARDIAN: { 1: [{ heroId2: 2, games: 10, wins: 6 }] }, DIVINE_IMMORTAL: { 1: [] } };
    const s = { HERALD_GUARDIAN: { 3: [] } };
    writeFileSync(path.join(dir, 'matchups-by-bracket.json'), JSON.stringify(m));
    writeFileSync(path.join(dir, 'synergy-by-bracket.json'), JSON.stringify(s));
    splitByRank(dir);
    expect(readdirSync(path.join(dir, 'rank')).sort()).toEqual(['matchups-DIVINE_IMMORTAL.json', 'matchups-HERALD_GUARDIAN.json', 'synergy-HERALD_GUARDIAN.json']);
    expect(JSON.parse(readFileSync(path.join(dir, 'rank', 'matchups-HERALD_GUARDIAN.json'), 'utf8'))).toEqual(m.HERALD_GUARDIAN);
  });

  it('refuses a rank id that is not a plain file name', () => {
    expect(() => rankFiles({ 'matchups-by-bracket.json': { '../x': {} } })).toThrow(/unexpected rank id/);
  });

  it('the committed data splits into every rank the dataset offers', () => {
    const meta = JSON.parse(readFileSync('public/data/meta.json', 'utf8'));
    const files = rankFiles({ 'matchups-by-bracket.json': JSON.parse(readFileSync('public/data/matchups-by-bracket.json', 'utf8')) });
    for (const id of meta.brackets?.ids ?? []) expect(Object.keys(files)).toContain(`matchups-${id}.json`);
  });

  it('the data version changes with the data', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'lp-ver-'));
    writeFileSync(path.join(dir, 'a.json'), '1');
    const v1 = dataVersion(dir);
    expect(v1).toMatch(/^[0-9a-f]{12}$/);
    expect(dataVersion(dir)).toBe(v1);
    writeFileSync(path.join(dir, 'a.json'), '2');
    expect(dataVersion(dir)).not.toBe(v1);
  });
});
