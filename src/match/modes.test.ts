import { describe, expect, it } from 'vitest';
import { analysable, countsAsPlayed } from './modes';
import { normalizeHistory, normalizeRecent, type RawHistoryRow, type RawRecentMatch } from '../player/api';

const recent = (game_mode: number, lobby_type?: number, id = 1): RawRecentMatch =>
  ({ match_id: id, player_slot: 0, radiant_win: true, hero_id: 1, start_time: id, kills: 0, deaths: 0, assists: 0, game_mode, lobby_type });

describe('which matches count', () => {
  it('real Dota: All Pick (ranked or not), Turbo and the drafting modes, in matchmaking, leagues or Battle Cup', () => {
    for (const mode of [1, 2, 3, 4, 5, 16, 22, 23]) expect(countsAsPlayed(mode, 7)).toBe(true);
    expect(countsAsPlayed(22, 7)).toBe(true); // ranked All Pick
    expect(countsAsPlayed(23, 0)).toBe(true); // Turbo
    expect(countsAsPlayed(2, 2)).toBe(true); // a league match
    expect(countsAsPlayed(22, 9)).toBe(true); // Battle Cup
  });

  it('not custom games, bots, the PvE event, Ability Draft or a mode Valve adds later', () => {
    expect(countsAsPlayed(19, 12)).toBe(false); // the PvE event
    expect(countsAsPlayed(15, 1)).toBe(false); // a custom game
    expect(countsAsPlayed(1, 1)).toBe(false); // a private lobby
    expect(countsAsPlayed(1, 4)).toBe(false); // co-op vs bots
    expect(countsAsPlayed(13, 14)).toBe(false); // new player mode
    expect(countsAsPlayed(18, 0)).toBe(false); // Ability Draft
    expect(countsAsPlayed(0, 0)).toBe(false); // unknown
    expect(countsAsPlayed(30, 7)).toBe(false); // a future mode
    expect(countsAsPlayed(undefined)).toBe(false);
  });

  it('opened by its number: a private lobby of a real mode is analysed; bots, events and custom games are not', () => {
    expect(analysable(1, 1)).toBe(true);
    expect(analysable(22, 7)).toBe(true);
    expect(analysable(19, 12)).toBe(false);
    expect(analysable(1, 4)).toBe(false);
    expect(analysable(15, 1)).toBe(false);
  });

  it('the recent list and the history leave the rest out', () => {
    const r = normalizeRecent([recent(22, 7, 3), recent(19, 12, 2), recent(15, 1, 1), recent(23, 0, 4)]);
    expect(r.map((g) => g.matchId)).toEqual([4, 3]);
    expect(r[0]).toMatchObject({ gameMode: 23, lobbyType: 0 });
    const h = (game_mode?: number, lobby_type?: number): RawHistoryRow => ({ match_id: 1, player_slot: 0, radiant_win: true, hero_id: 1, start_time: 1, game_mode, lobby_type });
    expect(normalizeHistory([h(22, 7), h(19, 12), h(15, 1), h(1, 1)])).toHaveLength(1);
    // a row without the mode (an old cache, a narrower query): kept
    expect(normalizeHistory([h()])).toHaveLength(1);
    expect(normalizeRecent([{ ...recent(1, 7), game_mode: undefined }])).toHaveLength(1);
  });
});
