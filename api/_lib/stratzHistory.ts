/**
 * A player's full match history for Wrapped, from STRATZ.
 *
 * Why: OpenDota adds matches to a player only while it tracks them (they
 * visited OpenDota lately); its "refresh" brings back only the last ~500
 * matches the Steam API gives. An active player who never opens OpenDota has
 * months missing (verified: 556 matches on OpenDota for 2026, 1 172 on
 * STRATZ, January–August almost empty). STRATZ has every public match.
 *
 * One page = 100 matches, oldest first (so a page never changes once full and
 * can be cached), only the modes and lobbies LastPick counts as played
 * (src/match/modes.ts). Rows come out in the shape of OpenDota's
 * /players/{id}/matches rows (src/wrapped/stats.ts WrappedMatchRow), so the
 * app merges them with OpenDota's and counts them the same way.
 *
 * Privacy: players who hide their data (STRATZ `isAnonymous`, ~44% of the
 * others in a match) keep no account id — as OpenDota shows them. A player
 * who is anonymous themself gets nothing.
 */

export const STRATZ_ENDPOINT = 'https://api.stratz.com/graphql';
export const PAGE_SIZE = 100;
/** OpenDota / Valve ids, same as STRATZ's GameModeEnumType order. */
export const PLAYED_MODES = [1, 2, 3, 4, 5, 16, 22, 23];
/** Public matchmaking, tournament, team / solo queue, ranked, Battle Cup. */
export const PLAYED_LOBBIES = [0, 2, 5, 6, 7, 9];

const GAME_MODES = ['NONE', 'ALL_PICK', 'CAPTAINS_MODE', 'RANDOM_DRAFT', 'SINGLE_DRAFT', 'ALL_RANDOM', 'INTRO', 'THE_DIRETIDE', 'REVERSE_CAPTAINS_MODE', 'THE_GREEVILING', 'TUTORIAL', 'MID_ONLY', 'LEAST_PLAYED', 'NEW_PLAYER_POOL', 'COMPENDIUM_MATCHMAKING', 'CUSTOM', 'CAPTAINS_DRAFT', 'BALANCED_DRAFT', 'ABILITY_DRAFT', 'EVENT', 'ALL_RANDOM_DEATH_MATCH', 'SOLO_MID', 'ALL_PICK_RANKED', 'TURBO'];
const LOBBIES: Record<string, number> = { UNRANKED: 0, PRACTICE: 1, TOURNAMENT: 2, TUTORIAL: 3, COOP_VS_BOTS: 4, TEAM_MATCH: 5, SOLO_QUEUE: 6, RANKED: 7, SOLO_MID: 8, BATTLE_CUP: 9, EVENT: 12 };

const int = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? Math.round(x) : null);

export function historyQuery(accountId: number, from: number, to: number, page: number): string {
  return `{ player(steamAccountId: ${accountId}) { steamAccount { isAnonymous } matches(request: { startDateTime: ${from}, endDateTime: ${to}, gameModeIds: [${PLAYED_MODES}], lobbyTypeIds: [${PLAYED_LOBBIES}], orderBy: ASC, take: ${PAGE_SIZE}, skip: ${page * PAGE_SIZE} }) {
  id startDateTime durationSeconds gameMode lobbyType didRadiantWin
  players { steamAccountId steamAccount { isAnonymous } heroId playerSlot isRadiant partyId kills deaths assists goldPerMinute experiencePerMinute numLastHits numDenies heroDamage towerDamage heroHealing item0Id item1Id item2Id item3Id item4Id item5Id neutral0Id stats { actionsPerMinute } }
} } }`;
}

interface SPlayer {
  steamAccountId?: number | null;
  steamAccount?: { isAnonymous?: boolean | null } | null;
  heroId?: number | null;
  playerSlot?: number | null;
  isRadiant?: boolean | null;
  partyId?: number | null;
  kills?: number | null; deaths?: number | null; assists?: number | null;
  goldPerMinute?: number | null; experiencePerMinute?: number | null;
  numLastHits?: number | null; numDenies?: number | null;
  heroDamage?: number | null; towerDamage?: number | null; heroHealing?: number | null;
  item0Id?: number | null; item1Id?: number | null; item2Id?: number | null; item3Id?: number | null; item4Id?: number | null; item5Id?: number | null;
  neutral0Id?: number | null;
  stats?: { actionsPerMinute?: (number | null)[] | null } | null;
}
interface SMatch {
  id?: number | null;
  startDateTime?: number | null;
  durationSeconds?: number | null;
  gameMode?: string | null;
  lobbyType?: string | null;
  didRadiantWin?: boolean | null;
  players?: (SPlayer | null)[] | null;
}

/** A row like OpenDota's /players/{id}/matches (the fields Wrapped reads). */
export type HistoryRow = Record<string, unknown> & { match_id: number; start_time: number };

const slotOf = (p: SPlayer, i: number) => int(p.playerSlot) ?? (p.isRadiant === false ? 128 + (i % 5) : i % 5);

/** STRATZ matches → OpenDota-shaped rows for `accountId`; matches without them are skipped. */
export function toHistoryRows(accountId: number, matches: (SMatch | null)[]): HistoryRow[] {
  const out: HistoryRow[] = [];
  for (const m of matches) {
    const id = int(m?.id), start = int(m?.startDateTime);
    const players = (m?.players ?? []).filter((p): p is SPlayer => !!p);
    const me = players.find((p) => p.steamAccountId === accountId);
    if (!m || id == null || start == null || !me) continue;
    const mode = m.gameMode ? GAME_MODES.indexOf(m.gameMode) : -1;
    const heroes: Record<string, { hero_id: number | null; account_id: number | null }> = {};
    players.forEach((p, i) => {
      const hidden = !!p.steamAccount?.isAnonymous || p.steamAccountId == null;
      heroes[String(slotOf(p, i))] = { hero_id: int(p.heroId), account_id: hidden ? null : int(p.steamAccountId) };
    });
    // party: teammates with the same party id; none = solo
    const party = me.partyId == null ? 1 : players.filter((p) => p.isRadiant === me.isRadiant && p.partyId === me.partyId).length;
    const apm = (me.stats?.actionsPerMinute ?? []).filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
    out.push({
      match_id: id,
      start_time: start,
      duration: int(m.durationSeconds),
      player_slot: slotOf(me, players.indexOf(me)),
      radiant_win: typeof m.didRadiantWin === 'boolean' ? m.didRadiantWin : null,
      game_mode: mode >= 0 ? mode : null,
      // unknown lobby → one that does not count (never let through on the mode alone)
      lobby_type: m.lobbyType && m.lobbyType in LOBBIES ? LOBBIES[m.lobbyType] : -1,
      hero_id: int(me.heroId),
      kills: int(me.kills), deaths: int(me.deaths), assists: int(me.assists),
      gold_per_min: int(me.goldPerMinute), xp_per_min: int(me.experiencePerMinute),
      last_hits: int(me.numLastHits), denies: int(me.numDenies),
      hero_damage: int(me.heroDamage), tower_damage: int(me.towerDamage), hero_healing: int(me.heroHealing),
      item_0: int(me.item0Id), item_1: int(me.item1Id), item_2: int(me.item2Id), item_3: int(me.item3Id), item_4: int(me.item4Id), item_5: int(me.item5Id),
      item_neutral: int(me.neutral0Id),
      party_size: party,
      actions_per_min: apm.length ? Math.round(apm.reduce((a, b) => a + b, 0) / apm.length) : null,
      heroes,
    });
  }
  return out;
}

export type StratzPage =
  | { ok: true; rows: HistoryRow[]; full: boolean; hidden: boolean }
  | { ok: false; busy: boolean; error: string };

/**
 * How long one page may take, answer and body together. A slow STRATZ must not
 * hold the function (and its place in the line) for minutes: after this the
 * page is `busy`, and the page asks again in a few seconds.
 */
export const STRATZ_TIMEOUT_MS = 8_000;

/** One page from STRATZ. `busy`: rate limited, overloaded or too slow — worth retrying later. */
export async function fetchHistoryPage(token: string, accountId: number, from: number, to: number, page: number, fetchImpl: typeof fetch = fetch, timeoutMs = STRATZ_TIMEOUT_MS): Promise<StratzPage> {
  const signal = AbortSignal.timeout(timeoutMs);
  let res: Response;
  try {
    res = await fetchImpl(STRATZ_ENDPOINT, {
      method: 'POST',
      signal,
      // STRATZ lets API clients through Cloudflare by this user agent plus the token
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'STRATZ_API', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ query: historyQuery(accountId, from, to, page) }),
    });
  } catch {
    return { ok: false, busy: true, error: signal.aborted ? 'timeout' : 'network' };
  }
  if (res.status === 429 || res.status >= 500) return { ok: false, busy: true, error: `http ${res.status}` };
  if (res.status !== 200) {
    // why, without anything secret: Cloudflare's challenge page, a refused token, or the bare status
    let text = '';
    try { text = (await res.text()).slice(0, 2000); } catch { /* none */ }
    const why = /just a moment|cf-chl|challenge-platform|attention required/i.test(text) ? 'cloudflare'
      : res.status === 401 || /bearer token|unauthori[sz]ed/i.test(text) ? 'token' : '';
    // the page title or the message (public text: "Access denied | … Cloudflare", "error code: 1020"…), never the token
    const said = (/<title>([^<]{1,120})<\/title>/i.exec(text)?.[1] ?? /"message"\s*:\s*"([^"]{1,120})"/.exec(text)?.[1] ?? /error code:?\s*\d+/i.exec(text)?.[0] ?? text.slice(0, 60))
      .split(token).join('').replace(/[^\w .,:;|()'!?-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
    const ray = res.headers.get('cf-ray') ? ' cf' : '';
    return { ok: false, busy: false, error: `http ${res.status}${why ? ` ${why}` : ''}${ray}${said ? ` — ${said}` : ''}` };
  }
  let body: { data?: { player?: { steamAccount?: { isAnonymous?: boolean | null } | null; matches?: (SMatch | null)[] | null } | null }; errors?: { message?: string; extensions?: { code?: string } }[] };
  try { body = await res.json(); } catch { return { ok: false, busy: true, error: signal.aborted ? 'timeout' : 'bad json' }; }
  if (body.errors?.length) {
    const busy = body.errors.every((e) => e?.extensions?.code === 'SERVER_BUSY' || /SERVER_BUSY|rate|limit|capacity|temporarily/i.test(String(e?.message ?? '')));
    const code = body.errors.map((e) => e?.extensions?.code).find((c) => typeof c === 'string' && /^[A-Z_]{2,40}$/.test(c));
    return { ok: false, busy, error: `graphql${code ? ` ${code}` : ''}` };
  }
  const player = body.data?.player;
  if (player?.steamAccount?.isAnonymous) return { ok: true, rows: [], full: false, hidden: true };
  const matches = player?.matches ?? [];
  return { ok: true, rows: toHistoryRows(accountId, matches), full: matches.length >= PAGE_SIZE, hidden: false };
}
