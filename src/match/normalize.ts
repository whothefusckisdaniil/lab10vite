import type { MatchModel, MatchObjective, MatchPlayer, MatchTeamfight, MatchWard, PickBan } from './model';

/* Raw OpenDota /matches/{id} response — only the fields we read. */
type Num = number | null | undefined;
interface RawPlayer {
  player_slot: number;
  isRadiant?: boolean;
  hero_id: number;
  account_id?: Num;
  personaname?: string | null;
  rank_tier?: Num;
  kills?: Num; deaths?: Num; assists?: Num; last_hits?: Num; denies?: Num;
  gold_per_min?: Num; xp_per_min?: Num; net_worth?: Num;
  hero_damage?: Num; tower_damage?: Num; hero_healing?: Num; level?: Num;
  item_0?: Num; item_1?: Num; item_2?: Num; item_3?: Num; item_4?: Num; item_5?: Num;
  backpack_0?: Num; backpack_1?: Num; backpack_2?: Num; item_neutral?: Num;
  aghanims_scepter?: Num; aghanims_shard?: Num;
  leaver_status?: Num; abandons?: Num;
  lane_role?: Num; is_roaming?: boolean | null;
  lane_pos?: Record<string, Record<string, number>> | null;
  purchase_log?: { time: number; key: string }[] | null;
  gold_t?: number[] | null; lh_t?: number[] | null; xp_t?: number[] | null; dn_t?: number[] | null;
  lane_efficiency?: Num; life_state_dead?: Num;
  kills_log?: { time: number; key: string }[] | null;
  buyback_log?: { time: number }[] | null;
  obs_placed?: Num; camps_stacked?: Num; stuns?: Num; teamfight_participation?: Num;
  benchmarks?: Record<string, { raw?: number; pct?: number } | undefined> | null;
  obs_log?: RawWard[] | null; sen_log?: RawWard[] | null;
  obs_left_log?: RawWardLeft[] | null; sen_left_log?: RawWardLeft[] | null;
}
interface RawWard { time: number; x: number; y: number; ehandle?: number }
interface RawWardLeft { time: number; ehandle?: number; attackername?: string }
export interface RawMatch {
  match_id: number;
  start_time?: number;
  duration?: number;
  radiant_win?: boolean;
  game_mode?: number;
  lobby_type?: number;
  patch?: Num;
  version?: Num;
  radiant_score?: Num;
  dire_score?: Num;
  picks_bans?: { is_pick: boolean; hero_id: number; team: number; order: number }[] | null;
  players?: RawPlayer[];
  radiant_gold_adv?: number[] | null;
  radiant_xp_adv?: number[] | null;
  objectives?: { time: number; type: string; key?: string | number; team?: number; slot?: number; player_slot?: number; unit?: string }[] | null;
  teamfights?: { start: number; end: number; players?: { deaths?: number; gold_delta?: number; damage?: number; buybacks?: number; killed?: Record<string, number>; deaths_pos?: Record<string, Record<string, number>> | null }[] }[] | null;
}

const n = (v: Num) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const opt = (v: Num) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const isRadiantSlot = (playerSlot: number) => playerSlot < 128;

/** OpenDota ward coordinates are map cells, ~64..192 on both axes. */
const MAP_MIN = 64;
const MAP_SIZE = 128;
const toMap = (v: number) => Math.min(1, Math.max(0, (v - MAP_MIN) / MAP_SIZE));

/** A hero's slot 0–9 from an objective's player_slot (0–4 Radiant, 128–132 Dire). */
function slotOf(o: NonNullable<RawMatch['objectives']>[number]): number | null {
  const ps = o.player_slot;
  if (typeof ps === 'number') return ps >= 128 ? ps - 128 + 5 : ps;
  return typeof o.slot === 'number' && o.slot >= 0 && o.slot <= 9 ? o.slot : null;
}

const radiantSlot = (slot: number) => slot < 5;

/**
 * Who picked up the Aegis after each Roshan kill (within 30 s), as the kill's
 * `by` — only a hero of the side that killed Roshan. A stolen Aegis is its own
 * log entry (CHAT_MESSAGE_AEGIS_STOLEN) and is not read as taking Roshan.
 */
function withAegis(list: MatchObjective[], raw: NonNullable<RawMatch['objectives']>): MatchObjective[] {
  for (const a of raw) {
    if (a.type !== 'CHAT_MESSAGE_AEGIS') continue;
    const by = slotOf(a);
    const rosh = list.filter((o) => o.kind === 'roshan' && o.time <= a.time && a.time - o.time <= 30).pop();
    if (by != null && rosh && rosh.by == null && radiantSlot(by) === rosh.radiant) rosh.by = by;
  }
  return list;
}

function objective(o: NonNullable<RawMatch['objectives']>[number]): MatchObjective | null {
  if (o.type === 'CHAT_MESSAGE_FIRSTBLOOD') {
    const s = o.player_slot ?? o.slot;
    return typeof s === 'number' ? { time: o.time, kind: 'firstblood', radiant: isRadiantSlot(s) } : null;
  }
  if (o.type === 'CHAT_MESSAGE_ROSHAN_KILL') {
    return o.team === 2 || o.team === 3 ? { time: o.time, kind: 'roshan', radiant: o.team === 2 } : null;
  }
  if (o.type === 'building_kill' && typeof o.key === 'string') {
    // the building's owner is in its name; the other side destroyed it (denies too, close enough)
    const radiant = o.key.includes('badguys');
    const kind = o.key.includes('tower') ? 'tower' : o.key.includes('rax') ? 'barracks' : o.key.includes('fort') ? 'ancient' : null;
    if (!kind) return null;
    // the last hit is that hero's only when they are on the side that gained it (a deny of their own building is not)
    const by = slotOf(o);
    // which building: its name without the owner (tower1_top, melee_rax_mid, tower4, fort)
    const building = o.key.replace(/^npc_dota_(good|bad)guys_/, '');
    return by != null && o.unit?.startsWith('npc_dota_hero_') && radiantSlot(by) === radiant ? { time: o.time, kind, radiant, by, building } : { time: o.time, kind, radiant, building };
  }
  return null;
}

/**
 * OpenDota → MatchModel. `heroKeyOf` maps a hero id to its npc key
 * (npc_dota_hero_*) — used to read deaths out of the killers' logs.
 */
export function normalizeMatch(raw: RawMatch, heroKeyOf: (heroId: number) => string | undefined): MatchModel {
  const rawPlayers = [...(raw.players ?? [])].sort((a, b) => a.player_slot - b.player_slot);
  const parsed = typeof raw.version === 'number' && raw.version > 0;

  // victim npc key → death times, from everyone's kills_log
  const deathsByKey = new Map<string, number[]>();
  if (parsed) {
    for (const p of rawPlayers) {
      for (const k of p.kills_log ?? []) {
        if (!k.key?.startsWith('npc_dota_hero_')) continue;
        const list = deathsByKey.get(k.key) ?? [];
        list.push(k.time);
        deathsByKey.set(k.key, list);
      }
    }
  }

  const players: MatchPlayer[] = rawPlayers.map((p, i) => {
    const b = p.benchmarks ?? {};
    const pct = (k: string) => opt(b[k]?.pct);
    const key = heroKeyOf(p.hero_id);
    const purchases = parsed && Array.isArray(p.purchase_log)
      ? p.purchase_log.filter((x) => typeof x.key === 'string' && typeof x.time === 'number').map((x) => ({ key: x.key, time: x.time }))
      : null;
    return {
      slot: i,
      radiant: p.isRadiant ?? isRadiantSlot(p.player_slot),
      heroId: p.hero_id,
      accountId: opt(p.account_id) || null,
      name: p.personaname || null,
      rankTier: opt(p.rank_tier) || null,
      kills: n(p.kills),
      deaths: n(p.deaths),
      assists: n(p.assists),
      lastHits: n(p.last_hits),
      denies: n(p.denies),
      gpm: n(p.gold_per_min),
      xpm: n(p.xp_per_min),
      netWorth: n(p.net_worth),
      heroDamage: n(p.hero_damage),
      towerDamage: n(p.tower_damage),
      heroHealing: n(p.hero_healing),
      missing: ([['gpm', p.gold_per_min], ['xpm', p.xp_per_min], ['lastHits', p.last_hits], ['heroDamage', p.hero_damage], ['towerDamage', p.tower_damage], ['heroHealing', p.hero_healing]] as const)
        .filter(([, v]) => opt(v) == null).map(([k]) => k),
      level: n(p.level),
      items: [p.item_0, p.item_1, p.item_2, p.item_3, p.item_4, p.item_5].map(n).filter((x) => x > 0),
      backpack: [p.backpack_0, p.backpack_1, p.backpack_2].map(n).filter((x) => x > 0),
      neutral: opt(p.item_neutral) || null,
      scepter: n(p.aghanims_scepter) > 0,
      shard: n(p.aghanims_shard) > 0,
      leaver: n(p.leaver_status) >= 2 || n(p.abandons) > 0,
      laneRole: parsed ? opt(p.lane_role) : null,
      roaming: !!p.is_roaming,
      purchases,
      goldT: parsed && Array.isArray(p.gold_t) ? p.gold_t : null,
      lhT: parsed && Array.isArray(p.lh_t) ? p.lh_t : null,
      xpT: parsed && Array.isArray(p.xp_t) ? p.xp_t : null,
      dnT: parsed && Array.isArray(p.dn_t) ? p.dn_t : null,
      laneEff: parsed ? opt(p.lane_efficiency) : null,
      deadSeconds: parsed ? opt(p.life_state_dead) : null,
      deathTimes: parsed && key ? (deathsByKey.get(key) ?? []).sort((x, y) => x - y) : null,
      lanePos: parsed && p.lane_pos ? Object.entries(p.lane_pos).flatMap(([cx, col]) => Object.entries(col ?? {}).flatMap(([cy, k]) => {
        const x = Number(cx), y = Number(cy);
        return Number.isFinite(x) && Number.isFinite(y) && n(k) > 0 ? [{ x: toMap(x), y: toMap(y), n: n(k) }] : [];
      })) : null,
      killTimes: parsed ? (p.kills_log ?? []).filter((k) => k.key?.startsWith('npc_dota_hero_') && typeof k.time === 'number').map((k) => k.time).sort((x, y) => x - y) : null,
      // an empty log means "none" only in a parsed replay: OpenDota sends [] for unparsed matches too
      buybackTimes: parsed && Array.isArray(p.buyback_log) ? p.buyback_log.map((x) => x.time).filter((t) => typeof t === 'number') : null,
      obsPlaced: parsed ? opt(p.obs_placed) : null,
      campsStacked: parsed ? opt(p.camps_stacked) : null,
      stuns: parsed ? opt(p.stuns) : null,
      teamfightShare: parsed ? opt(p.teamfight_participation) : null,
      bench: { gpm: pct('gold_per_min'), xpm: pct('xp_per_min'), lhpm: pct('last_hits_per_min'), damage: pct('hero_damage_per_min') },
    };
  });

  const picksBans: PickBan[] = (raw.picks_bans ?? []).map((x) => ({ heroId: x.hero_id, pick: x.is_pick, radiant: x.team === 0, order: x.order }))
    .sort((a, b) => a.order - b.order);

  // hero key → slot: OpenDota names victims by hero key in a fight's "killed"
  const slotByKey = new Map<string, number>();
  players.forEach((p) => { const k = heroKeyOf(p.heroId); if (k) slotByKey.set(k, p.slot); });

  const teamfights: MatchTeamfight[] = (raw.teamfights ?? []).flatMap((tf) => {
    const ps = tf.players ?? [];
    if (ps.length !== players.length) return [];
    let radiantDeaths = 0, direDeaths = 0, goldSwing = 0;
    const dead: number[] = [];
    const fighters = ps.map((x) => ({
      deaths: n(x.deaths),
      kills: Object.entries(x.killed ?? {}).reduce((sum, [k, v]) => sum + (k.startsWith('npc_dota_hero_') ? n(v) : 0), 0),
      goldDelta: n(x.gold_delta),
      damage: n(x.damage),
      buyback: n(x.buybacks) > 0,
    }));
    ps.forEach((x, i) => {
      const d = n(x.deaths);
      const r = players[i].radiant;
      if (d > 0) dead.push(i);
      if (r) radiantDeaths += d; else direDeaths += d;
      goldSwing += (r ? 1 : -1) * n(x.gold_delta);
    });
    // who killed whom: a killer's "killed" lists victims by hero key (non-hero units ignored)
    const kills = ps.flatMap((x, killer) => Object.entries(x.killed ?? {}).flatMap(([key, v]) => {
      const victim = slotByKey.get(key);
      return victim != null && victim !== killer && n(v) > 0 ? [{ killer, victim, n: n(v) }] : [];
    }));
    // where each death in it happened: OpenDota's map cells (exact, from the replay), counted per cell
    const deathsAt = ps.flatMap((x, slot) => Object.entries(x.deaths_pos ?? {}).flatMap(([cx, col]) => Object.entries(col ?? {}).flatMap(([cy, k]) => {
      const px = Number(cx), py = Number(cy);
      return Number.isFinite(px) && Number.isFinite(py) ? Array.from({ length: Math.max(0, Math.min(10, n(k))) }, () => ({ slot, x: toMap(px), y: toMap(py) })) : [];
    })));
    return [{ start: tf.start, end: tf.end, radiantDeaths, direDeaths, goldSwing, dead, players: fighters, kills, deathsAt }];
  });

  // wards: placement logs matched to their "left" logs by entity handle
  const wards: MatchWard[] = [];
  if (parsed) {
    rawPlayers.forEach((p, i) => {
      for (const kind of ['obs', 'sen'] as const) {
        const left = new Map((kind === 'obs' ? p.obs_left_log : p.sen_left_log)?.filter((x) => x.ehandle != null).map((x) => [x.ehandle!, x]) ?? []);
        for (const w of (kind === 'obs' ? p.obs_log : p.sen_log) ?? []) {
          if (typeof w.x !== 'number' || typeof w.y !== 'number') continue;
          const l = w.ehandle != null ? left.get(w.ehandle) : undefined;
          const killer = l?.attackername ? slotByKey.get(l.attackername) : undefined;
          wards.push({
            slot: i,
            radiant: players[i].radiant,
            kind,
            time: w.time,
            x: toMap(w.x),
            y: toMap(w.y),
            end: l ? l.time : null,
            killedBy: killer != null && players[killer].radiant !== players[i].radiant ? killer : null,
          });
        }
      }
    });
    wards.sort((a, b) => a.time - b.time);
  }

  return {
    id: raw.match_id,
    startTime: n(raw.start_time),
    duration: n(raw.duration),
    radiantWin: !!raw.radiant_win,
    gameMode: n(raw.game_mode),
    lobbyType: n(raw.lobby_type),
    patchId: opt(raw.patch),
    parsed,
    radiantScore: n(raw.radiant_score) || players.filter((p) => p.radiant).reduce((s, p) => s + p.kills, 0),
    direScore: n(raw.dire_score) || players.filter((p) => !p.radiant).reduce((s, p) => s + p.kills, 0),
    picksBans,
    players,
    goldAdv: parsed && raw.radiant_gold_adv?.length ? raw.radiant_gold_adv : null,
    xpAdv: parsed && raw.radiant_xp_adv?.length ? raw.radiant_xp_adv : null,
    objectives: withAegis((raw.objectives ?? []).map(objective).filter((o): o is MatchObjective => !!o).sort((a, b) => a.time - b.time), raw.objectives ?? []),
    teamfights,
    wards,
  };
}

/** Match id from what people paste: a bare id, a Dotabuff / OpenDota / STRATZ link, `?match=`. */
export function parseMatchInput(text: string): number | null {
  const s = text.trim();
  const m = s.match(/(?:matches?[/=]|^|\D)(\d{9,11})(?:\D|$)/i);
  if (!m) return null;
  const id = Number(m[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
