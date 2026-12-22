import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs script
import { duration, message, netFetch, tail } from './notify-telegram.mjs';

const run = (conclusion: string) => ({
  name: 'Update Dota dataset', conclusion, status: 'completed', event: 'schedule', run_attempt: 1,
  run_started_at: '2026-12-22T03:00:00Z', updated_at: '2026-12-22T03:04:12Z',
  html_url: 'https://github.com/o/r/actions/runs/1', head_commit: { message: 'chore(data): refresh\n\nbody' },
});
const jobs = (failAt?: number) => [{
  name: 'update', conclusion: failAt ? 'failure' : 'success', steps: [
    { number: 1, name: 'Set up job', conclusion: 'success' },
    { number: 2, name: 'Run actions/checkout@abc', conclusion: 'success' },
    { number: 3, name: 'Fetch STRATZ', conclusion: failAt === 3 ? 'failure' : 'success' },
    { number: 4, name: 'Commit and push', conclusion: failAt ? 'skipped' : 'success' },
    { number: 5, name: 'Complete job', conclusion: 'success' },
  ],
}];

describe('Telegram message for a finished run', () => {
  it('a run that went through: silent, ✅, its steps and the end of its last step', () => {
    const { text, silent } = message(run('success'), jobs(), { 'update/4': '[main abc] chore(data)\n1 file changed' });
    expect(silent).toBe(true);
    expect(text).toContain('✅ <b>Update Dota dataset</b> — success');
    expect(text).toContain('4m 12s · schedule');
    expect(text).toContain('<i>chore(data): refresh</i>');
    expect(text).toContain('✓ Fetch STRATZ\n✓ Commit and push');
    expect(text).not.toContain('Set up job');
    expect(text).toContain('<b>Commit and push</b>\n<pre>[main abc] chore(data)\n1 file changed</pre>');
  });

  it('a failure rings and shows the failed step and its log, escaped', () => {
    const { text, silent } = message(run('failure'), jobs(3), { 'update/3': 'Error: STRATZ <429>' });
    expect(silent).toBe(false);
    expect(text).toContain('❌ <b>Update Dota dataset</b> — failure');
    expect(text).toContain('✗ Fetch STRATZ\n– Commit and push');
    expect(text).toContain('<b>Failed: Fetch STRATZ</b>\n<pre>Error: STRATZ &lt;429&gt;</pre>');
  });

  it('a one-file job log is used when there are no step files', () => {
    expect(message(run('failure'), jobs(3), { update: 'whole job log' }).text).toContain('<pre>whole job log</pre>');
  });

  it('stays under Telegram’s 4096 characters with a huge log', () => {
    const { text } = message(run('failure'), jobs(3), { 'update/3': 'x'.repeat(20_000) });
    expect(text.length).toBeLessThan(4096);
    expect(text).toContain('<pre>…x');
  });

  it('log tail drops timestamps, colours and group markers', () => {
    expect(tail('2026-12-22T03:00:01.1234567Z ##[group]Run x\n2026-12-22T03:00:02.1Z \x1b[31mboom\x1b[0m\n\n', 5)).toBe('boom');
  });

  it('durations read like a person would say them', () => {
    expect(duration('2026-12-22T03:00:00Z', '2026-12-22T03:00:09Z')).toBe('9s');
    expect(duration('2026-12-22T03:00:00Z', '2026-12-22T04:03:00Z')).toBe('1h 3m');
  });
});

describe('network requests of the notifier', () => {
  it('tries again after a network blink', async () => {
    let n = 0;
    const r = await netFetch('Telegram', 'u', {}, { pause: 0, fetchImpl: async () => { if (n++ < 2) throw new TypeError('fetch failed'); return new Response('ok'); } });
    expect(await r.text()).toBe('ok');
    expect(n).toBe(3);
  });
  it('says which request failed and why', async () => {
    const err = Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });
    await expect(netFetch('Telegram sendMessage', 'u', {}, { pause: 0, fetchImpl: async () => { throw err; } }))
      .rejects.toThrow('Telegram sendMessage: no answer after 3 tries (fetch failed, ECONNRESET)');
  });
});
