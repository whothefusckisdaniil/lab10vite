import { afterEach, describe, expect, it, vi } from 'vitest';
import { alertText, describe as describeError, errorKey, logError } from '../_lib/log';
import type { Redis } from '../_lib/wrappedQueue';

afterEach(() => vi.restoreAllMocks());

/** A Redis that keeps SET NX keys. */
function fakeRedis(): Redis {
  const keys = new Set<string>();
  return async (args) => {
    if (args[0] === 'SET') { const k = String(args[1]); if (keys.has(k)) return null; keys.add(k); return 'OK'; }
    return null;
  };
}

describe('server errors are seen, not swallowed', () => {
  it('one JSON line in the logs: where, what, the stack, the path without its query', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await logError('moment-image', new TypeError('boom'), new Request('https://x/api/moment-image?match=1&secret=s'), { bot: '', chat: '' });
    const line = JSON.parse(log.mock.calls[0][0] as string);
    expect(line).toMatchObject({ level: 'error', where: 'moment-image', name: 'TypeError', message: 'boom', path: '/api/moment-image' });
    expect(JSON.stringify(line)).not.toContain('secret');
  });

  it('rings Telegram once an hour per error, numbers aside', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const sent: string[] = [];
    const fetchImpl = (async (_u: string, init: RequestInit) => { sent.push(JSON.parse(String(init.body)).text); return new Response('{}'); }) as unknown as typeof fetch;
    const deps = { bot: 'b', chat: 'c', redis: fakeRedis(), fetchImpl, now: 1_000_000 };
    await logError('settings', new Error('redis 500 on 123'), undefined, deps);
    await logError('settings', new Error('redis 500 on 456'), undefined, { ...deps, now: 1_000_000 + 60_000 });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('<b>settings</b>');
    await logError('steam sign-in', new Error('other'), undefined, deps);
    expect(sent).toHaveLength(2);
  });

  it('a slow service is a log line only, no ring', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchImpl = vi.fn();
    await logError('moment preview', new DOMException('timed out', 'TimeoutError'), undefined, { bot: 'b', chat: 'c', redis: null, fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(JSON.parse(log.mock.calls[0][0] as string).level).toBe('warn');
  });

  it('never throws, even when Telegram is down', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const down = (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch;
    await expect(logError('x', new Error('y'), undefined, { bot: 'b', chat: 'c', redis: null, fetchImpl: down })).resolves.toBeUndefined();
  });

  it('the alert is escaped HTML', () => {
    const text = alertText(describeError('tier <list>', new Error('a < b')), 'https://lastpick.pro');
    expect(text).toContain('<b>tier &lt;list&gt;</b>');
    expect(text).toContain('Error: a &lt; b');
    expect(text).toContain('lastpick.pro');
  });

  it('the same error in other numbers is one key', () => {
    expect(errorKey(describeError('a', new Error('match 1')))).toBe(errorKey(describeError('a', new Error('match 99'))));
    expect(errorKey(describeError('a', new Error('x')))).not.toBe(errorKey(describeError('b', new Error('x'))));
  });
});
