import type { Slide } from './slides';

/**
 * Analysis sections: one topic per section. The blocks are the existing
 * analysis slides (same charts, same numbers), grouped by topic.
 */
export type SectionId = 'players' | 'draft' | 'lanes' | 'economy' | 'fights' | 'deaths' | 'items' | 'vision' | 'objectives';

/** Which blocks (slide ids) make a section, in order. */
export const SECTION_BLOCKS: Record<SectionId, string[]> = {
  players: ['players', 'awards', 'norm'],
  draft: ['draft'],
  lanes: ['lanes'],
  economy: ['flow', 'economy', 'pace'],
  fights: ['fights'],
  deaths: ['deaths'],
  items: ['build'],
  vision: ['wards'],
  objectives: ['objectives'],
};
export const SECTION_ORDER = Object.keys(SECTION_BLOCKS) as SectionId[];
export const isSectionId = (v: string | null | undefined): v is SectionId => !!v && v in SECTION_BLOCKS;

export interface Section { id: SectionId; blocks: Slide[] }

/** The sections this match has data for (no fights in an unparsed match, …). */
export function sectionsOf(slides: Slide[]): Section[] {
  const byId = new Map(slides.map((s) => [s.id, s]));
  return SECTION_ORDER.flatMap((id) => {
    const blocks = SECTION_BLOCKS[id].flatMap((b) => (byId.has(b) ? [byId.get(b)!] : []));
    return blocks.length ? [{ id, blocks }] : [];
  });
}
