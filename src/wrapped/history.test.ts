import { describe, expect, it } from 'vitest';
import { loadFullHistory, type HistoryEvent } from './history';

const FROM = 1_000_000;
const NOW = FROM + 1000;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const rowsAt = (...t: number[]) => t.map((s, i) => ({ match_id: s * 10 + i, start_time: FROM + s }));
const noSleep = async () => {};

function server(answers: (Response | Error)[]) {
  const asked: string[] = [];
  const fetchImpl = (async (url: string) => {
    asked.push(url);
    const a = answers.shift();
    if (!a || a instanceof Error) throw a ?? new Error('no more');
    return a;
  }) as unknown as typeof fetch;
  return { fetchImpl, asked };
}

describe('full history: pages, line, progress', () => {
  it('reads pages until one is not full; progress = share of the year the matches reach', async () => {
    const { fetchImpl, asked } = server([json({ rows: rowsAt(100, 250), full: true }), json({ rows: rowsAt(600), full: false })]);
    const events: HistoryEvent[] = [];
    const r = await loadFullHistory({ accountId: 5, from: FROM, to: FROM + 5000, nowSec: NOW, fetchImpl, sleep: noSleep, onEvent: (e) => events.push(e) });
    expect(r.status).toBe('full');
    expect(r.rows).toHaveLength(3);
    expect(asked.map((u) => new URL(u, 'https://x').searchParams.get('page'))).toEqual(['0', '1']);
    // one ticket for the whole load
    expect(new Set(asked.map((u) => new URL(u, 'https://x').searchParams.get('ticket'))).size).toBe(1);
    expect(events).toEqual([
      { kind: 'progress', share: 0, loaded: 0 },
      { kind: 'progress', share: 0.25, loaded: 2 }, // 250 of the 1000 s up to now
      { kind: 'progress', share: 1, loaded: 3 },
    ]);
  });

  it('in line: reports the place, waits as told, asks the same page again', async () => {
    const waits: number[] = [];
    const { fetchImpl, asked } = server([json({ queue: 3, retryAfter: 4 }, 429), json({ queue: 1, retryAfter: 4 }, 429), json({ rows: rowsAt(10), full: false })]);
    const events: HistoryEvent[] = [];
    const r = await loadFullHistory({ accountId: 5, from: FROM, to: FROM + 5000, nowSec: NOW, fetchImpl, sleep: async (ms) => { waits.push(ms); }, onEvent: (e) => events.push(e) });
    expect(r.status).toBe('full');
    expect(events.filter((e) => e.kind === 'queue')).toEqual([{ kind: 'queue', position: 3 }, { kind: 'queue', position: 1 }]);
    expect(waits).toEqual([4000, 4000]);
    expect(asked.every((u) => u.includes('page=0'))).toBe(true);
  });

  it('no history server (503, 404, a page instead of JSON) → unavailable at once', async () => {
    for (const res of [json({ unavailable: true }, 503), new Response('nf', { status: 404 }), new Response('<html>', { status: 200, headers: { 'Content-Type': 'text/html' } })]) {
      const { fetchImpl, asked } = server([res]);
      expect((await loadFullHistory({ accountId: 5, from: FROM, to: FROM + 5000, nowSec: NOW, fetchImpl, sleep: noSleep })).status).toBe('unavailable');
      expect(asked).toHaveLength(1);
    }
  });

  it('a hidden player → nothing; errors are retried, then failed with what came', async () => {
    const hidden = server([json({ rows: [], full: false, hidden: true })]);
    expect(await loadFullHistory({ accountId: 5, from: FROM, to: FROM + 5000, nowSec: NOW, fetchImpl: hidden.fetchImpl, sleep: noSleep })).toEqual({ status: 'hidden', rows: [] });
    const flaky = server([json({ rows: rowsAt(1), full: true }), new Error('net'), json({ error: 'upstream' }, 502), json({ rows: rowsAt(2), full: false })]);
    expect((await loadFullHistory({ accountId: 5, from: FROM, to: FROM + 5000, nowSec: NOW, fetchImpl: flaky.fetchImpl, sleep: noSleep })).rows).toHaveLength(2);
    const down = server([json({ rows: rowsAt(1), full: true }), new Error('1'), new Error('2'), new Error('3'), new Error('4')]);
    const r = await loadFullHistory({ accountId: 5, from: FROM, to: FROM + 5000, nowSec: NOW, fetchImpl: down.fetchImpl, sleep: noSleep });
    expect(r.status).toBe('failed');
    expect(r.rows).toHaveLength(1);
  });

  it('stopped (another load started): stops waiting in line and keeps the pages so far', async () => {
    const ctl = new AbortController();
    const { fetchImpl } = server([json({ rows: rowsAt(5), full: true }), json({ queue: 9, retryAfter: 30 }, 429)]);
    const r = await loadFullHistory({
      accountId: 5, from: FROM, to: FROM + 5000, nowSec: NOW, fetchImpl, signal: ctl.signal,
      sleep: async () => { ctl.abort(); },
    });
    expect(r).toEqual({ status: 'skipped', rows: rowsAt(5) });
  });
});
