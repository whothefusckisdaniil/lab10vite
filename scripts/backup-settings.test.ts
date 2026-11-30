import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain .mjs script
import { decrypt, dump, encrypt, PREFIX, restore } from './backup-settings.mjs';

/** A fake Upstash: SCAN in pages of 2, MGET, SET. */
function fakeRedis(store: Record<string, string>) {
  const calls: string[][] = [];
  const cmd = async (args: string[]) => {
    calls.push(args);
    if (args[0] === 'SCAN') {
      const keys = Object.keys(store).filter((k) => k.startsWith(PREFIX)).sort();
      const at = Number(args[1]);
      const page = keys.slice(at, at + 2);
      return [at + 2 >= keys.length ? '0' : String(at + 2), page];
    }
    if (args[0] === 'MGET') return args.slice(1).map((k) => store[k] ?? null);
    if (args[0] === 'SET') { store[args[1]] = args[2]; return 'OK'; }
    throw new Error('unexpected ' + args[0]);
  };
  return { cmd, calls };
}

const PASS = 'a-long-enough-passphrase';

describe('settings backup', () => {
  it('reads every settings key across SCAN pages, and nothing else', async () => {
    const store = { [`${PREFIX}1`]: '{"favorites":[1]}', [`${PREFIX}2`]: '{"favorites":[2]}', [`${PREFIX}3`]: '{"favorites":[3]}', 'other:key': 'x' };
    const { cmd } = fakeRedis(store);
    const b = await dump(cmd);
    expect(b.count).toBe(3);
    expect(Object.keys(b.entries)).toEqual([`${PREFIX}1`, `${PREFIX}2`, `${PREFIX}3`]);
  });

  it('encrypted: the file holds no readable data; the right passphrase opens it, a wrong one fails', () => {
    const data = { version: 1, takenAt: 'now', count: 1, entries: { [`${PREFIX}841655458`]: '{"favorites":[8]}' } };
    const file = encrypt(data, PASS);
    expect(file.toString('utf8')).not.toContain('841655458');
    expect(decrypt(file, PASS)).toEqual(data);
    expect(() => decrypt(file, 'another-long-passphrase')).toThrow();
    expect(() => encrypt(data, 'short')).toThrow(/16/);
  });

  it('restore is a dry run unless asked; it writes only settings keys', async () => {
    const store: Record<string, string> = {};
    const { cmd, calls } = fakeRedis(store);
    const backup = { entries: { [`${PREFIX}1`]: 'a', [`${PREFIX}2`]: 'b', 'evil:key': 'c' } };
    expect(await restore(cmd, backup)).toEqual({ keys: 2, applied: false });
    expect(calls).toHaveLength(0);
    expect(await restore(cmd, backup, true)).toEqual({ keys: 2, applied: true });
    expect(store).toEqual({ [`${PREFIX}1`]: 'a', [`${PREFIX}2`]: 'b' });
  });
});
