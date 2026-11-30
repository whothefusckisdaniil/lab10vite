import { describe, expect, it } from 'vitest';
import { isSectionId, SECTION_BLOCKS, SECTION_ORDER, sectionsOf } from './sections';
import type { Slide } from './slides';

const slide = (id: string) => ({ id, title: id, node: null, card: () => ({}) }) as unknown as Slide;

describe('analysis sections', () => {
  it('every analysis block has exactly one section; the cover is only a share card', () => {
    const blocks = Object.values(SECTION_BLOCKS).flat();
    expect(new Set(blocks).size).toBe(blocks.length);
    for (const id of ['draft', 'lanes', 'flow', 'fights', 'wards', 'economy', 'norm', 'deaths', 'build', 'awards', 'players', 'objectives']) expect(blocks).toContain(id);
    expect(blocks).not.toContain('cover');
  });

  it('a section without data is left out; blocks keep the section order', () => {
    const s = sectionsOf(['cover', 'economy', 'build', 'awards', 'players', 'flow'].map(slide));
    expect(s.map((x) => x.id)).toEqual(['players', 'economy', 'items']);
    expect(s[0].blocks.map((b) => b.id)).toEqual(['players', 'awards']);
    expect(s[1].blocks.map((b) => b.id)).toEqual(['flow', 'economy']);
  });

  it('every key moment target is a section', () => {
    for (const t of ['fights', 'deaths', 'objectives', 'economy']) expect(isSectionId(t)).toBe(true);
    expect(isSectionId('flow')).toBe(false);
    expect(SECTION_ORDER[0]).toBe('players');
  });
});
