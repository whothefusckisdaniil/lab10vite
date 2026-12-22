import { describe, expect, it } from 'vitest';
import { isChunkLoadError } from './staleBuild';

describe('stale build after a deploy', () => {
  it('recognises a failed chunk load in each browser', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://lastpick.pro/assets/MatchPage-x.js'))).toBe(true);
    expect(isChunkLoadError(new TypeError('error loading dynamically imported module'))).toBe(true);
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true);
  });
  it('a real crash is not one', () => {
    expect(isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'x')"))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
  });
});
