/**
 * What winners end the game with: the six main slots of the hero at the end
 * of real matches (STRATZ hero guides — won high-rank games, mostly Immortal).
 *
 * Purchase statistics (itemFullPurchase) say what is bought, not what is
 * kept: Mask of Madness is bought in 97% of Sven games and still held in half
 * of the wins; Blink Dagger is bought in 62% of Juggernaut games and ends as
 * Swift Blink in 42%. They also miss items STRATZ does not track yet (patch
 * 7.42: Starforge, Sabatons of Mordiggian) — the match inventories have them.
 *
 * Cost: one request per hero lists the guide matches of all its positions,
 * one request per position reads the inventories of up to FINALS.take
 * matches (aliased `match(id)` fields; `matches(ids)` needs admin rights).
 */

export const FINALS = {
  /** Matches read per hero and position (one request; 150 fit easily). */
  take: 150,
  /** Fewer matches with the hero found → no finals for that position. */
  minMatches: 30,
  /** Items held in fewer of the games are not stored. */
  minShare: 0.03,
};

const POSITION = (p) => `POSITION_${p}`;

/** One request: the guide match ids of every given position of the hero. */
export function guidesQuery(heroId, positions, take = FINALS.take) {
  const parts = positions.map((p) => `g${p}: guide(heroId: ${heroId}, positionId: ${POSITION(p)}, take: 1) { guides(take: ${take}) { matchId } }`);
  return `{ heroStats { ${parts.join(' ')} } }`;
}

/** position → match ids, from a guidesQuery response. */
export function guideMatchIds(response, positions) {
  const h = response?.data?.heroStats ?? {};
  const out = {};
  for (const p of positions) {
    const ids = (h[`g${p}`] ?? []).flatMap((g) => g?.guides ?? []).map((g) => g?.matchId).filter((id) => Number.isFinite(id));
    out[p] = [...new Set(ids)];
  }
  return out;
}

/** One request: the final main slots of every player in the given matches. */
export function inventoriesQuery(matchIds) {
  return `{ ${matchIds.map((id, i) => `m${i}: match(id: ${Number(id)}) { players { heroId item0Id item1Id item2Id item3Id item4Id item5Id } }`).join(' ')} }`;
}

/**
 * The hero's final inventories in these matches → { n, items: [itemId, share][] }
 * (share of the games the item is in the six main slots, most held first), or
 * null when there are too few. Consumables and free items (Aegis, cheese) do
 * not count; an item twice in one inventory counts once.
 */
export function summarizeFinals(heroId, response, itemMeta) {
  const matches = Object.values(response?.data ?? {}).filter(Boolean);
  const held = new Map();
  let n = 0;
  for (const m of matches) {
    const p = (m.players ?? []).find((x) => x?.heroId === heroId);
    if (!p) continue;
    n += 1;
    const ids = new Set([p.item0Id, p.item1Id, p.item2Id, p.item3Id, p.item4Id, p.item5Id].filter((id) => id > 0));
    for (const id of ids) {
      const meta = itemMeta.get(id);
      if (!meta || String(meta.qual ?? '').includes('consumable') || !(meta.cost > 0)) continue;
      held.set(id, (held.get(id) ?? 0) + 1);
    }
  }
  if (n < FINALS.minMatches) return null;
  const items = [...held]
    .map(([id, c]) => [id, Math.round((c / n) * 1000) / 1000])
    .filter(([, s]) => s >= FINALS.minShare)
    .sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  return { n, items };
}

/**
 * Finals of one hero at its positions: position → { n, items }. A failed
 * request leaves the positions out (the build itself does not depend on it).
 */
export async function fetchFinals(query, heroId, positions, itemMeta, log = console.log) {
  const out = {};
  let ids;
  try {
    ids = guideMatchIds(await query(guidesQuery(heroId, positions)), positions);
  } catch (e) {
    log(`      finals: guides of hero ${heroId} failed (${e.message})`);
    return out;
  }
  for (const p of positions) {
    if (ids[p].length < FINALS.minMatches) continue;
    try {
      const f = summarizeFinals(heroId, await query(inventoriesQuery(ids[p].slice(0, FINALS.take))), itemMeta);
      if (f) out[p] = f;
    } catch (e) {
      log(`      finals: hero ${heroId} pos ${p} failed (${e.message})`);
    }
  }
  return out;
}
