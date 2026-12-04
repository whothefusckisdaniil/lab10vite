/**
 * Which matches LastPick reads: real Dota — All Pick (ranked or not), Turbo,
 * and the other drafting modes — never custom games, bots, tutorials or event
 * modes (the PvE event of late 2026 comes as game mode 19 in lobby 12). A
 * whitelist, so a mode Valve adds later stays out until it is added here.
 * OpenDota ids: dotaconstants game_mode.json / lobby_type.json.
 */

/** All Pick, Captains Mode, Random Draft, Single Draft, All Random, Captains Draft, Ranked All Pick, Turbo. */
export const PLAYED_MODES: ReadonlySet<number> = new Set([1, 2, 3, 4, 5, 16, 22, 23]);

/** Public matchmaking, tournament (league), the old ranked team / solo queues, ranked, Battle Cup, Gauntlet. */
export const PLAYED_LOBBIES: ReadonlySet<number> = new Set([0, 2, 5, 6, 7, 9, 13]);

/** Lobbies that are never a real match: tutorial, co-op vs bots, 1v1 mid, local bots, event, new player. */
const NOT_A_MATCH: ReadonlySet<number> = new Set([3, 4, 8, 10, 12, 14]);

/**
 * A game for the player's lists and stats: a played mode in a matchmaking,
 * league or Battle Cup lobby (a private lobby is someone's custom game).
 * An unknown lobby (not returned) is let through on the mode alone.
 */
export const countsAsPlayed = (gameMode: number | null | undefined, lobbyType?: number | null) =>
  gameMode != null && PLAYED_MODES.has(gameMode) && (lobbyType == null || PLAYED_LOBBIES.has(lobbyType));

/**
 * A match the analysis can read when it is opened directly: a played mode, in
 * any lobby but bots, tutorials and events (a private lobby of a real mode —
 * an in-house league — is analysed when someone opens it by its number).
 */
export const analysable = (gameMode: number, lobbyType: number) => PLAYED_MODES.has(gameMode) && !NOT_A_MATCH.has(lobbyType);
