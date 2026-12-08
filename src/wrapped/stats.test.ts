import { describe, expect, it } from 'vitest';
import { inMode, matchWon, resolveTimeZone, wrappedStats, yearPeriod, zonedMidnight, type WrappedInput, type WrappedMatchRow } from './stats';

/* Anonymised fixtures: made-up ids, no real players. */
const ME = 1000;
const FROM = Date.UTC(2026, 0, 1) / 1000;
const TO = Date.UTC(2027, 0, 1) / 1000;
const DAY = 86400;
const at = (month: number, day: number, hour = 12) => Date.UTC(2026, month, day, hour) / 1000;

let nextId = 1;
/** A ranked All Pick match on Radiant; `win` sets radiant_win accordingly. */
const m = (start: number, win: boolean, over: Partial<WrappedMatchRow> = {}): WrappedMatchRow => ({
  match_id: nextId++, start_time: start, player_slot: 0, radiant_win: win, hero_id: 1,
  duration: 2400, game_mode: 22, lobby_type: 7, kills: 5, deaths: 5, assists: 10,
  gold_per_min: 500, xp_per_min: 600, last_hits: 150, denies: 10, hero_damage: 20000, tower_damage: 2000, hero_healing: 0,
  ...over,
});
const run = (matches: WrappedMatchRow[], over: Partial<WrappedInput> = {}) =>
  wrappedStats({ accountId: ME, matches, period: { from: FROM, to: TO }, ...over });

describe('wrapped: basics', () => {
  it('empty history: zeros for counts, null for everything averaged', () => {
    const s = run([]);
    expect(s.totals).toMatchObject({ matches: 0, wins: 0, losses: 0, winrate: null });
    expect(s.totals.kda).toEqual({ value: null, n: 0, deathless: false });
    expect(s.totals.duration).toEqual({ total: 0, n: 0, average: null });
    expect(s.style.gpm).toEqual({ value: null, n: 0 });
    expect(s.heroes).toMatchObject({ top: [], main: null, best: null, unique: 0, top3Share: null, effectiveHeroes: null });
    expect(s.activity.byMonth).toHaveLength(12);
    expect(s.activity.topMonth).toBeNull();
    expect(s.activity.longestWinStreak).toBeNull();
    expect(Object.values(s.records).every((r) => r === null)).toBe(true);
    expect(s.completeness).toMatchObject({ total: 0, parsed: 0, parsedShare: null, firstMatch: null });
    expect(s.rank).toBeNull();
  });

  it('win from player_slot and radiant_win, both sides', () => {
    expect(matchWon({ player_slot: 0, radiant_win: true })).toBe(true);
    expect(matchWon({ player_slot: 4, radiant_win: false })).toBe(false);
    expect(matchWon({ player_slot: 128, radiant_win: false })).toBe(true);
    expect(matchWon({ player_slot: 132, radiant_win: true })).toBe(false);
    expect(matchWon({ player_slot: null, radiant_win: true })).toBeNull();
    expect(matchWon({ player_slot: 0 })).toBeNull();
    const s = run([
      m(at(1, 1), true), // Radiant, Radiant won
      { ...m(at(1, 2), true), player_slot: 130, radiant_win: false }, // Dire, Dire won
      { ...m(at(1, 3), true), player_slot: 130, radiant_win: true }, // Dire, Radiant won
    ]);
    expect(s.totals).toMatchObject({ wins: 2, losses: 1 });
  });

  it('a match without a result is played, not a win or a loss', () => {
    const s = run([m(at(2, 1), true), { ...m(at(2, 2), true), radiant_win: null }]);
    expect(s.totals).toMatchObject({ matches: 2, wins: 1, losses: 0, unknown: 1, winrate: 100 });
    expect(s.completeness.fields.result).toBe(1);
  });
});

describe('wrapped: period and filters', () => {
  it('the period is [from, to): the first second counts, the end does not', () => {
    const s = run([
      m(FROM - 1, true), m(FROM, true), m(TO - 1, false), m(TO, false),
    ]);
    expect(s.totals.matches).toBe(2);
    expect(s.completeness.dropped.outOfPeriod).toBe(2);
    expect(s.completeness.firstMatch).toBe(FROM);
    expect(s.completeness.lastMatch).toBe(TO - 1);
  });

  it('the time zone moves a match across the year boundary only for display, never across the period', () => {
    // 31 Dec 2026 23:30 UTC is 1 Jan 2027 in Moscow: still in the period (UTC bounds), shown in the last bucket.
    const late = TO - 30 * 60;
    const s = run([m(late, true)], { timeZone: 'Europe/Moscow' });
    expect(s.totals.matches).toBe(1);
    expect(s.activity.byMonth.map((b) => b.key)).toEqual(['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01']);
    expect(s.activity.byMonth[s.activity.byMonth.length - 1].matches).toBe(1);
    expect(s.activity.byHour[2].matches).toBe(1); // 02:30 MSK
  });

  it('an unknown time zone falls back to UTC', () => {
    expect(resolveTimeZone('Mars/Olympus')).toBe('UTC');
    expect(resolveTimeZone(undefined)).toBe('UTC');
    expect(run([], { timeZone: 'Mars/Olympus' }).timeZone).toBe('UTC');
  });

  it('duplicates count once; the parsed copy is kept', () => {
    const a = m(at(3, 1), true, { version: null, gold_per_min: null });
    const b = { ...a, version: 21, gold_per_min: 640 };
    const s = run([a, b, { ...a }]);
    expect(s.totals.matches).toBe(1);
    expect(s.completeness.dropped.duplicate).toBe(2);
    expect(s.completeness.parsed).toBe(1);
    expect(s.style.gpm).toEqual({ value: 640, n: 1 });
  });

  it('normal and Turbo are never mixed; custom games, bots and events are out', () => {
    const rows = [
      m(at(4, 1), true), // ranked AP
      m(at(4, 2), true, { game_mode: 1, lobby_type: 0 }), // unranked AP
      m(at(4, 3), false, { game_mode: 23, lobby_type: 0 }), // Turbo
      m(at(4, 4), true, { game_mode: 19, lobby_type: 12 }), // event
      m(at(4, 5), true, { game_mode: 1, lobby_type: 1 }), // private lobby
      m(at(4, 6), true, { game_mode: 1, lobby_type: 4 }), // bots
      m(at(4, 7), true, { game_mode: null }), // unknown mode
    ];
    const normal = run(rows);
    expect(normal.totals.matches).toBe(2);
    expect(normal.completeness.dropped).toMatchObject({ otherMode: 1, notPlayed: 4 });
    const turbo = run(rows, { mode: 'turbo' });
    expect(turbo.totals).toMatchObject({ matches: 1, wins: 0, losses: 1 });
    expect(turbo.mode).toBe('turbo');
    expect(inMode({ game_mode: 23 }, 'normal')).toBe(false);
  });

  it('rows without an id or a start time are dropped as invalid', () => {
    const s = run([m(at(5, 1), true), { ...m(at(5, 2), true), match_id: undefined as unknown as number }, { ...m(0, true), start_time: NaN }]);
    expect(s.totals.matches).toBe(1);
    expect(s.completeness.dropped.invalid).toBe(2);
  });
});

describe('wrapped: totals and missing data', () => {
  it('KDA over the matches that have K, D and A; zero deaths divides by one', () => {
    const s = run([
      m(at(1, 1), true, { kills: 10, deaths: 0, assists: 5 }),
      m(at(1, 2), true, { kills: 4, deaths: 0, assists: 6 }),
      m(at(1, 3), true, { kills: null, deaths: 3, assists: 1 }), // not in the KDA
    ]);
    expect(s.totals.kdaRatio).toEqual({ value: 25, n: 2, deathless: true });
    expect(s.totals.kda).toEqual(s.totals.kdaRatio); // deprecated alias
    expect(s.totals.avgMatchKda).toEqual({ value: 12.5, n: 2 }); // (15 + 10) / 2
    expect(s.totals.kills).toEqual({ value: 7, n: 2 });
    expect(s.totals.deaths).toEqual({ value: 1, n: 3 });
    expect(s.records.kda).toMatchObject({ value: 15 });
  });

  it('missing fields are left out of each average, never read as 0', () => {
    const s = run([
      m(at(1, 1), true, { gold_per_min: 400, hero_healing: null, duration: 1800 }),
      m(at(1, 2), false, { gold_per_min: null, hero_healing: undefined, duration: null }),
      m(at(1, 3), true, { gold_per_min: 600, hero_healing: 3000, duration: 3000 }),
    ]);
    expect(s.style.gpm).toEqual({ value: 500, n: 2 });
    expect(s.style.heroHealing).toEqual({ value: 3000, n: 1 });
    expect(s.totals.duration).toEqual({ total: 4800, n: 2, average: 2400 });
    expect(s.completeness.fields).toMatchObject({ gold_per_min: 2, hero_healing: 1, duration: 2, kills: 3 });
  });

  it('KDA for the year and the average match KDA differ', () => {
    // 0/0/20 and 10/10/0: year ratio (10 + 20) / 10 = 3; per match 20 and 1 → 10.5
    const s = run([m(at(1, 1), true, { kills: 0, deaths: 0, assists: 20 }), m(at(1, 2), false, { kills: 10, deaths: 10, assists: 0 })]);
    expect(s.totals.kdaRatio.value).toBe(3);
    expect(s.totals.avgMatchKda.value).toBe(10.5);
  });

  it('partial data: parsed coverage, parsed-only metrics over their own n, /totals kept apart as approximate', () => {
    const s = run(
      [m(at(6, 1), true, { version: 21, stuns: 30, actions_per_min: 200 }), m(at(6, 2), true), m(at(6, 3), false), m(at(6, 4), false, { version: 21, stuns: 10 })],
      { totals: [{ field: 'purchase_ward_observer', n: 2, sum: 30 }, { field: 'stuns', n: 0, sum: 0 }] },
    );
    expect(s.completeness).toMatchObject({ total: 4, parsed: 2, parsedShare: 50 });
    expect(s.completeness.fields).toMatchObject({ stuns: 2, actions_per_min: 1 });
    expect(s.style.parsedOnly).toEqual({ stuns: { value: 20, n: 2 }, actionsPerMin: { value: 200, n: 1 } });
    expect(s.style.aggregates).toEqual({ approximate: true, values: { purchase_ward_observer: { value: 15, n: 2 }, stuns: { value: null, n: 0 } } });
  });

  it('no parsed matches: parsed counts are 0, parsed-only metrics null, no aggregates', () => {
    const s = run([m(at(6, 1), true), m(at(6, 2), false)]);
    expect(s.completeness).toMatchObject({ parsed: 0, parsedShare: 0 });
    expect(s.style.parsedOnly).toEqual({ stuns: { value: null, n: 0 }, actionsPerMin: { value: null, n: 0 } });
    expect(s.style.aggregates).toBeNull();
  });

  it('items: once per match, empty slots ignored, share of matches with items', () => {
    const s = run([
      m(at(1, 1), true, { item_0: 63, item_1: 63, item_2: 116, item_3: 0 }),
      m(at(1, 2), true, { item_0: 63, item_5: 1 }),
      m(at(1, 3), true), // no item data
    ]);
    expect(s.items.n).toBe(2);
    expect(s.items.top).toEqual([{ itemId: 63, matches: 2, share: 100 }, { itemId: 1, matches: 1, share: 50 }, { itemId: 116, matches: 1, share: 50 }]);
  });

  it('benchmark difference only with enough own matches and a big enough benchmark', () => {
    const many = Array.from({ length: 60 }, (_, i) => m(FROM + i * DAY, i % 3 !== 0)); // 40 / 60
    expect(run(many, { benchmark: { winrate: 50, sample: 100000 } }).totals.vsBenchmark).toBeCloseTo(66.667 - 50, 2);
    expect(run(many, { benchmark: { winrate: 50, sample: 10 } }).totals.vsBenchmark).toBeNull();
    expect(run(many.slice(0, 20), { benchmark: { winrate: 50, sample: 100000 } }).totals.vsBenchmark).toBeNull();
    expect(run(many).totals.vsBenchmark).toBeNull();
  });
});

describe('wrapped: heroes', () => {
  it('top by matches; ties: more wins, then played more recently', () => {
    const s = run([
      m(at(1, 1), true, { hero_id: 7 }), m(at(1, 2), false, { hero_id: 7 }),
      m(at(1, 3), true, { hero_id: 8 }), m(at(1, 4), true, { hero_id: 8 }),
      m(at(1, 5), false, { hero_id: 9 }), m(at(1, 9), true, { hero_id: 9 }),
      m(at(1, 6), true, { hero_id: 5 }),
    ]);
    expect(s.heroes.top.map((h) => h.heroId)).toEqual([8, 9, 7, 5]);
    expect(s.heroes.main).toMatchObject({ heroId: 8, matches: 2, wins: 2, winrate: 100 });
    expect(s.heroes.unique).toBe(4);
    expect(s.heroes.top3Share).toBeCloseTo((100 * 6) / 7);
  });

  it('best hero needs the minimum games', () => {
    const rows = [
      ...Array.from({ length: 3 }, (_, i) => m(at(2, 1 + i), true, { hero_id: 11 })), // 3–0
      ...Array.from({ length: 12 }, (_, i) => m(at(3, 1 + i), i < 8, { hero_id: 12 })), // 8–4
      ...Array.from({ length: 20 }, (_, i) => m(at(4, 1 + i), i < 10, { hero_id: 13 })), // 10–10
    ];
    const s = run(rows);
    expect(s.heroes.main?.heroId).toBe(13);
    expect(s.heroes.best).toMatchObject({ heroId: 12, matches: 12 });
    expect(run(rows.slice(0, 3)).heroes.best).toBeNull(); // insufficient sample
  });

  it('top-10 is cut, diversity counts every hero', () => {
    const s = run(Array.from({ length: 15 }, (_, i) => m(at(5, 1 + i), true, { hero_id: 20 + i })));
    expect(s.heroes.top).toHaveLength(10);
    expect(s.heroes.unique).toBe(15);
    expect(s.heroes.effectiveHeroes).toBeCloseTo(15);
  });
});

describe('wrapped: activity and streaks', () => {
  it('months, weekdays, hours, days', () => {
    const s = run([
      m(at(0, 5, 20), true), // Mon 5 Jan, 20:00
      m(at(0, 5, 21), false),
      m(at(2, 14, 9), true), // Sat 14 Mar
    ]);
    expect(s.activity.topMonth).toMatchObject({ key: '2026-01', matches: 2, wins: 1, losses: 1 });
    expect(s.activity.byWeekday[0].matches).toBe(2);
    expect(s.activity.byWeekday[5].matches).toBe(1);
    expect(s.activity.topWeekday?.key).toBe('0');
    expect(s.activity.topHour?.key).toBe('9'); // ties: earliest hour
    expect(s.activity.uniqueDays).toBe(2);
    expect(s.activity.busiestDay).toMatchObject({ key: '2026-01-05', matches: 2 });
  });

  it('longest win and loss streaks, in time order, with their match ids', () => {
    const rows = [true, true, false, true, true, true, false, false].map((w, i) => m(FROM + (8 - i) * DAY, w)).reverse();
    // Fed newest-first, as OpenDota sends them; chronological order is W W F W W W F F reversed in time.
    const s = run(rows);
    const chrono = [...rows].sort((a, b) => a.start_time - b.start_time);
    expect(s.activity.longestWinStreak).toMatchObject({ length: 3 });
    expect(s.activity.longestLossStreak).toMatchObject({ length: 2, fromMatchId: chrono[0].match_id, toMatchId: chrono[1].match_id });
    expect(s.completeness.streaksVerified).toBe(true);
  });

  it('a match without a result breaks a streak', () => {
    const s = run([m(at(1, 1), true), m(at(1, 2), true), { ...m(at(1, 3), true), radiant_win: null }, m(at(1, 4), true)]);
    expect(s.activity.longestWinStreak?.length).toBe(2);
    expect(s.completeness.streaksVerified).toBe(false);
  });

  it('incomplete history: status says so, streaks are reported but not verified', () => {
    const rows = [m(at(1, 1), true), m(at(1, 2), true)];
    expect(run(rows).completeness).toMatchObject({ history: 'opendota', streaksVerified: true });
    expect(run(rows, { historyIncomplete: true }).completeness).toMatchObject({ history: 'partial', streaksVerified: false });
    expect(run(rows, { profile: { hidden: true } }).completeness).toMatchObject({ history: 'hidden', hiddenProfile: true, streaksVerified: false });
    // a broken row means something may be missing
    expect(run([...rows, { ...m(at(1, 3), true), start_time: null as unknown as number }]).completeness.history).toBe('partial');
  });

  it('an ongoing period is flagged', () => {
    expect(run([], { now: at(11, 8) }).completeness.periodOngoing).toBe(true);
    expect(run([], { now: TO }).completeness.periodOngoing).toBe(false);
  });

  it('first half against second, only with enough matches in each', () => {
    const rows = [
      ...Array.from({ length: 10 }, (_, i) => m(at(1, 1 + i), i < 4)), // Feb: 4–6
      ...Array.from({ length: 10 }, (_, i) => m(at(8, 1 + i), i < 7)), // Sep: 7–3
    ];
    const s = run(rows);
    expect(s.style.firstHalf).toMatchObject({ matches: 10, winrate: 40, kdaRatio: 3 });
    expect(s.style.secondHalf).toMatchObject({ matches: 10, winrate: 70 });
    expect(s.style.winrateChange).toBeCloseTo(30);
    expect(run(rows.slice(0, 15)).style.winrateChange).toBeNull();
  });
});

describe('wrapped: records', () => {
  it('records carry the match id; ties go to the earlier match; shortest skips early abandons', () => {
    const a = m(at(1, 1), true, { kills: 20, duration: 300 });
    const b = m(at(1, 2), true, { kills: 20, gold_per_min: 900, duration: 1500 });
    const c = m(at(1, 3), false, { kills: null, gold_per_min: null, duration: 4000, hero_id: 42 });
    const s = run([c, b, a]);
    expect(s.records.kills).toMatchObject({ value: 20, matchId: a.match_id });
    expect(s.records.gpm).toMatchObject({ value: 900, matchId: b.match_id });
    expect(s.records.longest).toMatchObject({ value: 4000, matchId: c.match_id, heroId: 42 });
    expect(s.records.shortest).toMatchObject({ value: 1500, matchId: b.match_id });
  });
});

describe('wrapped: teammates, rivals, enemy heroes from the matches (exact)', () => {
  /** Me on Radiant slot 0 (or Dire 128); allies / enemies given as [accountId | null, heroId]. */
  const withPlayers = (start: number, win: boolean, allies: [number | null, number][], enemies: [number | null, number][], dire = false) => {
    const mine = dire ? 128 : 0, theirs = dire ? 0 : 128;
    const heroes: Record<string, { account_id?: number; hero_id: number }> = { [mine]: { account_id: ME, hero_id: 1 } };
    allies.forEach(([a, h], i) => { heroes[mine + 1 + i] = a == null ? { hero_id: h } : { account_id: a, hero_id: h }; });
    enemies.forEach(([a, h], i) => { heroes[theirs + i] = a == null ? { hero_id: h } : { account_id: a, hero_id: h }; });
    return m(start, win, { player_slot: mine, radiant_win: dire ? !win : win, heroes });
  };

  it('counts teammates, rivals and enemy heroes per side; skips anonymous players and me', () => {
    const rows = [
      ...Array.from({ length: 6 }, (_, i) => withPlayers(at(2, 1 + i), i < 4, [[3001, 10], [null, 11]], [[3002, 20], [4294967295, 21]])),
      ...Array.from({ length: 6 }, (_, i) => withPlayers(at(3, 1 + i), i < 1, [[3001, 10]], [[3002, 20]], true)),
    ];
    const s = run(rows, { config: { enemyHeroMinGames: 5 } });
    expect(s.social).toMatchObject({ source: 'matches', approximate: false, n: 12 });
    expect(s.social.frequentTeammate).toMatchObject({ accountId: 3001, games: 12, wins: 5 });
    expect(s.social.rival).toMatchObject({ accountId: 3002, games: 12 });
    expect(s.social.toughestEnemyHero).toMatchObject({ heroId: 20, games: 12, wins: 5 });
    expect(s.social.easiestEnemyHero).toMatchObject({ heroId: 21, games: 6, wins: 4 });
  });

  it('the matches win over /peers and /heroes aggregates', () => {
    const rows = Array.from({ length: 5 }, (_, i) => withPlayers(at(2, 1 + i), true, [[3001, 10]], []));
    const s = run(rows, { peers: [{ account_id: 9, with_games: 50, with_win: 50 }] });
    expect(s.social.source).toBe('matches');
    expect(s.social.frequentTeammate?.accountId).toBe(3001);
  });
});

describe('wrapped: teammates, rivals, enemy heroes from aggregates (approximate)', () => {
  const peers = [
    { account_id: 2001, with_games: 40, with_win: 20, against_games: 0, against_win: 0 },
    { account_id: 2002, with_games: 12, with_win: 9, against_games: 1, against_win: 0 },
    { account_id: 2003, with_games: 6, with_win: 6, against_games: 7, against_win: 2 },
    { account_id: ME, with_games: 99, with_win: 99, against_games: 99, against_win: 0 }, // never yourself
  ];

  it('most frequent, best by win rate (with minimum games), main rival', () => {
    const s = run([], { peers });
    expect(s.social).toMatchObject({ source: 'aggregates', approximate: true, n: 0 });
    expect(s.social.frequentTeammate).toMatchObject({ accountId: 2001, games: 40, winrate: 50 });
    expect(s.social.bestTeammate).toMatchObject({ accountId: 2002, winrate: 75 }); // 2003 is 6–0 but under 10 games
    expect(s.social.rival).toMatchObject({ accountId: 2003, games: 7 });
  });

  it('insufficient samples give null', () => {
    const s = run([], { peers: [{ account_id: 2004, with_games: 3, with_win: 3, against_games: 2, against_win: 0 }], heroes: [{ hero_id: '5', against_games: 4, against_win: 0 }] });
    expect(s.social).toMatchObject({ frequentTeammate: null, bestTeammate: null, rival: null, toughestEnemyHero: null, easiestEnemyHero: null });
    expect(run([]).social).toMatchObject({ source: null, approximate: false });
  });

  it('toughest and easiest enemy heroes', () => {
    const s = run([], {
      heroes: [
        { hero_id: '1', against_games: 20, against_win: 6 },
        { hero_id: '2', against_games: 30, against_win: 21 },
        { hero_id: '3', against_games: 5, against_win: 0 }, // too few
        { hero_id: 4, against_games: null, against_win: null },
      ],
    });
    expect(s.social.toughestEnemyHero).toMatchObject({ heroId: 1, winrate: 30 });
    expect(s.social.easiestEnemyHero).toMatchObject({ heroId: 2, winrate: 70 });
  });
});

describe('wrapped: rank', () => {
  it('first, last and peak rank inside the period only', () => {
    const s = run([], {
      ratings: [
        { time: '2025-12-30T10:00:00Z', rank_tier: 80 }, // before the period
        { time: '2026-02-01T10:00:00Z', rank_tier: 52 },
        { time: at(6, 1), rank_tier: 61 },
        { time: '2026-11-01T10:00:00Z', rank_tier: 55 },
        { time: '2026-11-02T10:00:00Z', rank_tier: null },
      ],
    });
    expect(s.rank).toEqual({ first: 52, last: 55, peak: 61, points: 3 });
  });
});

describe('wrapped: calendar year in the time zone', () => {
  it('year bounds are local midnights (also with half-hour zones)', () => {
    expect(yearPeriod(2026, 'UTC')).toEqual({ from: FROM, to: TO });
    expect(yearPeriod(2026, 'Europe/Moscow')).toEqual({ from: FROM - 3 * 3600, to: TO - 3 * 3600 });
    expect(yearPeriod(2026, 'America/New_York')).toEqual({ from: FROM + 5 * 3600, to: TO + 5 * 3600 });
    expect(yearPeriod(2026, 'Asia/Kolkata').from).toBe(FROM - 5.5 * 3600);
    // a DST date: 29 March 2026 in Berlin starts at 00:00 CET (+1)
    expect(zonedMidnight(2026, 3, 29, 'Europe/Berlin')).toBe(Date.UTC(2026, 2, 28, 23) / 1000);
    expect(yearPeriod(2026, 'Nope/Zone')).toEqual({ from: FROM, to: TO });
  });

  it('the zone decides both the bounds and the buckets: 12 months, New Year by local time', () => {
    const rows = [
      m(FROM - 2 * 3600, true), // 31 Dec 2025 22:00 UTC = 1 Jan 01:00 MSK → in 2026
      m(TO - 2 * 3600, true), // 31 Dec 2026 22:00 UTC = 1 Jan 2027 01:00 MSK → out
      m(TO - 4 * 3600, false), // 31 Dec 2026 23:00 MSK → in
    ];
    const s = run(rows, { year: 2026, timeZone: 'Europe/Moscow', period: undefined });
    expect(s.year).toBe(2026);
    expect(s.activity.byMonth.map((b) => b.key)).toEqual(['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    expect(s.totals.matches).toBe(2);
    expect(s.activity.byMonth[0]).toMatchObject({ matches: 1, wins: 1 });
    expect(s.activity.byMonth[11]).toMatchObject({ matches: 1, losses: 1 });
    expect(s.activity.byHour[1].matches).toBe(1);
    expect(s.activity.byHour[23].matches).toBe(1);
    // the same rows in UTC: the first is in 2025
    expect(run(rows, { year: 2026, timeZone: 'UTC', period: undefined }).totals.matches).toBe(2);
  });

  it('`year` wins over `period`; neither is an error', () => {
    expect(run([], { year: 2025 }).period).toEqual(yearPeriod(2025, 'UTC'));
    expect(() => wrappedStats({ accountId: ME, matches: [] })).toThrow();
  });
});

describe('wrapped stats: a running period ends at now', () => {
  it('a match after now is out of the period, one at now is in', () => {
    const now = Date.UTC(2026, 11, 20, 18) / 1000;
    const rows = [
      { match_id: 9001, start_time: now - 3600, player_slot: 0, radiant_win: true, hero_id: 1, game_mode: 22, lobby_type: 7 },
      { match_id: 9002, start_time: now, player_slot: 0, radiant_win: true, hero_id: 1, game_mode: 22, lobby_type: 7 },
      { match_id: 9003, start_time: now + 1, player_slot: 0, radiant_win: true, hero_id: 1, game_mode: 22, lobby_type: 7 },
    ];
    const s = wrappedStats({ accountId: 1, matches: rows, year: 2026, timeZone: 'UTC', now });
    expect(s.totals.matches).toBe(2);
    expect(s.completeness.dropped.outOfPeriod).toBe(1);
  });
});
