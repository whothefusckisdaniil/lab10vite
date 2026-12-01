import { describe, expect, expectTypeOf, it } from 'vitest';
import type { MomentPreview as Source } from './momentPreview';
import type { MomentPreview as Declared } from '../../api/_gen/moment-preview';
import committed from '../../api/_gen/moment-preview.js?raw';
// @ts-expect-error — a plain .mjs build script
import { bundle } from '../../scripts/build-server.mjs';

describe('api/_gen/moment-preview.js', () => {
  it('is built from the current source (run: node scripts/build-server.mjs)', async () => {
    expect(committed === (await bundle())).toBe(true);
  }, 30000);

  it('runs on plain Node ESM', async () => {
    const mod = await import('../../api/_gen/moment-preview.js');
    expect(typeof mod.momentPreview).toBe('function');
  });
});

describe('api/_gen/moment-preview.d.ts', () => {
  it('declares the same MomentPreview as the source', () => {
    expectTypeOf<Declared>().toEqualTypeOf<Source>();
  });
});
