#!/usr/bin/env node
/**
 * Backup of what signed-in players keep on the server (Upstash Redis,
 * `lp:settings:<accountId>` → favourite heroes, roles and goals).
 *
 *   node scripts/backup-settings.mjs backup  <out.enc>             KV_REST_API_URL, KV_REST_API_READ_ONLY_TOKEN (or KV_REST_API_TOKEN), BACKUP_PASSPHRASE
 *   node scripts/backup-settings.mjs restore <in.enc> [--apply]    KV_REST_API_URL, KV_REST_API_TOKEN, BACKUP_PASSPHRASE
 *
 * The file is encrypted (AES-256-GCM, key from the passphrase via scrypt):
 * the nightly workflow keeps it as an artifact, and the repository may be
 * public. Restore is a dry run unless --apply: it says what it would write.
 */
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export const PREFIX = 'lp:settings:';
const MAGIC = Buffer.from('LPBK1');

/** One Redis command over Upstash's REST API. */
export function redis(url, token, fetchImpl = fetch) {
  return async (args) => {
    const res = await fetchImpl(url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    if (!res.ok) throw new Error(`redis ${res.status}`);
    return (await res.json()).result;
  };
}

/** Every settings key and its raw value: SCAN in pages, then MGET. */
export async function dump(cmd) {
  const keys = [];
  let cursor = '0';
  do {
    const [next, page] = await cmd(['SCAN', cursor, 'MATCH', `${PREFIX}*`, 'COUNT', '500']);
    keys.push(...page);
    cursor = String(next);
  } while (cursor !== '0');
  const unique = [...new Set(keys)].sort();
  const entries = {};
  for (let i = 0; i < unique.length; i += 100) {
    const batch = unique.slice(i, i + 100);
    const values = await cmd(['MGET', ...batch]);
    batch.forEach((k, j) => { if (typeof values[j] === 'string') entries[k] = values[j]; });
  }
  return { version: 1, takenAt: new Date().toISOString(), count: Object.keys(entries).length, entries };
}

export function encrypt(obj, passphrase) {
  if (!passphrase || passphrase.length < 16) throw new Error('BACKUP_PASSPHRASE: 16+ characters');
  const salt = randomBytes(16), iv = randomBytes(12);
  const key = scryptSync(passphrase, salt, 32);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), body]);
}

export function decrypt(buf, passphrase) {
  if (!buf.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('not a LASTPICK backup');
  let o = MAGIC.length;
  const salt = buf.subarray(o, (o += 16)), iv = buf.subarray(o, (o += 12)), tag = buf.subarray(o, (o += 16));
  const d = createDecipheriv('aes-256-gcm', scryptSync(passphrase, salt, 32), iv);
  d.setAuthTag(tag);
  return JSON.parse(Buffer.concat([d.update(buf.subarray(o)), d.final()]).toString('utf8'));
}

/** Write a backup's entries back (only lp:settings:* keys). Dry run returns what would be written. */
export async function restore(cmd, backup, apply = false) {
  const keys = Object.keys(backup.entries).filter((k) => k.startsWith(PREFIX));
  if (apply) for (const k of keys) await cmd(['SET', k, backup.entries[k]]);
  return { keys: keys.length, applied: apply };
}

async function main() {
  const [mode, file, flag] = process.argv.slice(2);
  const url = process.env.KV_REST_API_URL;
  const pass = process.env.BACKUP_PASSPHRASE;
  if (!url || !pass || !file || !['backup', 'restore'].includes(mode)) {
    console.error('usage: backup <out.enc> | restore <in.enc> [--apply]  (env: KV_REST_API_URL, token, BACKUP_PASSPHRASE)');
    process.exit(2);
  }
  if (mode === 'backup') {
    const token = process.env.KV_REST_API_READ_ONLY_TOKEN || process.env.KV_REST_API_TOKEN;
    const data = await dump(redis(url, token));
    await writeFile(file, encrypt(data, pass));
    console.log(`backed up ${data.count} accounts' settings → ${file}`);
  } else {
    const data = decrypt(await readFile(file), pass);
    const r = await restore(redis(url, process.env.KV_REST_API_TOKEN), data, flag === '--apply');
    console.log(`${r.applied ? 'restored' : 'would restore (dry run, add --apply)'} ${r.keys} accounts' settings from ${data.takenAt}`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main().catch((e) => { console.error(e.message); process.exit(1); });
