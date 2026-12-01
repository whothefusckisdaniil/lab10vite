import { describe, expect, it } from 'vitest';
import parsedRaw from '../match/fixtures/parsed-ranked.json';
import unparsedRaw from '../match/fixtures/unparsed-ranked.json';
import heroesRaw from '../../public/data/heroes.json';
import { momentPreview } from './momentPreview';
import { normalizeMatch, type RawMatch } from '../match/normalize';
import { getMatchEvents } from '../match/summary';
import { swings, verdict } from '../match/analyze/story';
import { positions } from '../match/analyze/players';
import { fights } from '../match/analyze/fights';
import { laning } from '../match/analyze/lanes';
import { deaths } from '../match/analyze/deaths';
import type { Hero } from '../types';

const heroes = heroesRaw as unknown as Hero[];
const raw = parsedRaw as unknown as RawMatch;

/** The page's own event list for the fixture (what MatchPage computes). */
function pageEvents() {
  const byId = new Map(heroes.map((h) => [h.id, h]));
  const m = normalizeMatch(raw, (id) => byId.get(id)?.key);
  return getMatchEvents({ m, verdict: verdict(m), swings: swings(m), fights: fights(m), laning: laning(m), deaths: deaths(m), pos: positions(m).bySlot });
}

describe('moment preview (server)', () => {
  const events = pageEvents();
  const fight = events.find((e) => e.kind === 'fight')!;

  it('finds the same events as the page and tells them by team', () => {
    const p = momentPreview(raw, heroes, fight.id, 'en')!;
    expect(p.status).toBe('exact');
    expect(p.kicker).toMatch(/^\d+:\d\d · Teamfight$/i);
    expect(p.title.length).toBeGreaterThan(5);
    expect(p.title).not.toMatch(/your team|you /i);
    expect(p.score).toEqual({ radiant: fight.direDeaths, dire: fight.radiantDeaths, winner: fight.side });
    expect(p.radiant).toHaveLength(5);
    expect(p.dire).toHaveLength(5);
    expect(p.radiant[0].img).toMatch(/^https:\/\/cdn\.cloudflare\.steamstatic\.com\/.+\.png$/);
    expect(p.pageTitle).toContain('LASTPICK');
  });

  it('Russian', () => {
    const p = momentPreview(raw, heroes, fight.id, 'ru')!;
    expect(p.title).toMatch(/[а-я]/i);
    expect(p.labels.radiant).toMatch(/[а-я]/i);
  });

  it('a moved moment: the nearest; a missing or unparsed one: nothing', () => {
    const [kind, t] = fight.id.split('-');
    expect(momentPreview(raw, heroes, `${kind}-${Number(t) + 8}`, 'en')?.status).toBe('nearest');
    expect(momentPreview(raw, heroes, 'fight-1', 'en')).toBeNull();
    expect(momentPreview(raw, heroes, '<x>', 'en')).toBeNull();
    expect(momentPreview(unparsedRaw as unknown as RawMatch, heroes, fight.id, 'en')).toBeNull();
  });
});
