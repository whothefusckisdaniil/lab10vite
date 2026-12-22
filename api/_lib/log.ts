import { env } from './env.js';
import { redisCmd, type Redis } from './wrappedQueue.js';

/**
 * Server errors, seen instead of swallowed.
 *
 * - Vercel's logs (Project → Logs): one JSON line per error — where, what,
 *   the first lines of the stack, the request's path (never its query, a
 *   cookie or a token).
 * - Telegram, when TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are set in Vercel's
 *   environment (the same bot as the GitHub Actions messages): the same error
 *   from the same place at most once an hour (Redis when there is one, else
 *   per running instance), so a broken service is one message, not thousands.
 *
 * The page still gets its fallback (the plain page, the site's own image…):
 * logging never changes what a visitor sees, and never throws.
 */

const HOUR_S = 3600;
const STACK_LINES = 4;
const seen = new Map<string, number>();

export interface ErrorInfo {
  where: string;
  name: string;
  message: string;
  stack: string[];
  path?: string;
}

export function describe(where: string, error: unknown, req?: Request): ErrorInfo {
  const e = error instanceof Error ? error : new Error(String(error));
  const stack = (e.stack ?? '').split('\n').slice(1, 1 + STACK_LINES).map((l) => l.trim()).filter(Boolean);
  let path: string | undefined;
  try { if (req) path = new URL(req.url).pathname; } catch { /* no path */ }
  return { where, name: e.name, message: e.message.slice(0, 300), stack, ...(path ? { path } : {}) };
}

/** The Telegram text of one error (HTML). */
export function alertText(info: ErrorInfo, site: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return [
    `🔥 <b>Server error</b> · ${esc(site.replace(/^https?:\/\//, ''))}`,
    `<b>${esc(info.where)}</b>${info.path ? ` · ${esc(info.path)}` : ''}`,
    `${esc(info.name)}: ${esc(info.message)}`,
    info.stack.length ? `<pre>${esc(info.stack.join('\n'))}</pre>` : '',
    'At most once an hour per error · Vercel → Logs for every one',
  ].filter(Boolean).join('\n');
}

/** True the first time this key is seen within the hour. */
async function firstThisHour(key: string, redis: Redis | null, now: number): Promise<boolean> {
  const last = seen.get(key);
  if (last && now - last < HOUR_S * 1000) return false;
  seen.set(key, now);
  if (!redis) return true;
  try {
    return (await redis(['SET', `lp:err:${key}`, '1', 'NX', 'EX', HOUR_S])) === 'OK';
  } catch {
    return true; // Redis down: this instance's own memory decides
  }
}

/** A short key of where + what (numbers out, so "match 123" and "match 456" are one error). */
export function errorKey(info: ErrorInfo): string {
  const s = `${info.where}|${info.name}|${info.message.replace(/\d+/g, '#')}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

interface Deps {
  redis?: Redis | null;
  fetchImpl?: typeof fetch;
  now?: number;
  bot?: string;
  chat?: string;
}

/** Log a server error and, once an hour per kind, ring Telegram. Never throws. */
export async function logError(where: string, error: unknown, req?: Request, deps: Deps = {}): Promise<void> {
  try {
    const info = describe(where, error, req);
    // a service that did not answer in time is not our bug: the log only, no ring
    const slow = info.name === 'TimeoutError' || info.name === 'AbortError';
    console.error(JSON.stringify({ level: slow ? 'warn' : 'error', ...info }));
    if (slow) return;
    const bot = (deps.bot ?? env.telegramBot()).trim();
    const chat = (deps.chat ?? env.telegramChat()).trim();
    if (!bot || !chat) return;
    const redis = deps.redis === undefined ? redisCmd() : deps.redis;
    if (!(await firstThisHour(errorKey(info), redis, deps.now ?? Date.now()))) return;
    await (deps.fetchImpl ?? fetch)(`https://api.telegram.org/bot${bot}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text: alertText(info, env.siteUrl()), parse_mode: 'HTML', disable_web_page_preview: true }),
      signal: AbortSignal.timeout(3_000),
    });
  } catch {
    /* logging must never break the answer */
  }
}
