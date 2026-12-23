import { json } from './http.js';
import { redisCmd, type Redis } from './wrappedQueue.js';

/**
 * How often one caller (or everyone together) may reach an endpoint that costs
 * something: a Redis command, a picture drawn. Over Hobby's limits Vercel
 * pauses the whole site, so one script hammering one endpoint must not get there.
 *
 * A fixed window per rule. Counted in this instance's memory first (a flood
 * from one address stops there without a Redis call), then in Redis so every
 * instance shares the count. Redis absent or failing: memory alone decides —
 * a limit never takes the site down with it.
 */

export interface Rule {
  /** Counter name, e.g. `img:ip:<hash>`. */
  key: string;
  /** Requests allowed per window. */
  max: number;
  /** Window, seconds. */
  windowS: number;
}

export type Verdict = { ok: true } | { ok: false; retryAfter: number; rule: Rule };

interface Slot { n: number; resetAt: number }
const local = new Map<string, Slot>();
const MAX_LOCAL = 5000;

function countLocally(rule: Rule, now: number): Slot {
  let s = local.get(rule.key);
  if (!s || s.resetAt <= now) {
    if (local.size >= MAX_LOCAL) for (const [k, v] of local) if (v.resetAt <= now) local.delete(k);
    s = { n: 0, resetAt: now + rule.windowS * 1000 };
    local.set(rule.key, s);
  }
  s.n++;
  return s;
}

/** INCR every key, the window set on the first hit; back: [count, ttl] per key. One command for all the rules. */
const SCRIPT = `local r = {}
for i, k in ipairs(KEYS) do
  local n = redis.call('INCR', k)
  if n == 1 then redis.call('EXPIRE', k, ARGV[i]) end
  r[#r + 1] = n
  r[#r + 1] = redis.call('TTL', k)
end
return r`;

export async function hit(rules: Rule[], redis: Redis | null = redisCmd(), now = Date.now()): Promise<Verdict> {
  // memory first: past the limit here, it is past it everywhere
  const slots = rules.map((r) => countLocally(r, now));
  for (let i = 0; i < rules.length; i++) {
    if (slots[i].n > rules[i].max) return { ok: false, retryAfter: Math.max(1, Math.ceil((slots[i].resetAt - now) / 1000)), rule: rules[i] };
  }
  if (!redis) return { ok: true };
  try {
    const keys = rules.map((r) => `lp:rl:${r.key}`);
    const res = (await redis(['EVAL', SCRIPT, keys.length, ...keys, ...rules.map((r) => r.windowS)])) as number[];
    for (let i = 0; i < rules.length; i++) {
      const n = Number(res[2 * i]);
      const ttl = Number(res[2 * i + 1]);
      if (n > rules[i].max) return { ok: false, retryAfter: ttl > 0 ? ttl : rules[i].windowS, rule: rules[i] };
    }
  } catch { /* Redis down: memory has decided */ }
  return { ok: true };
}

/** The caller's address as a short hash (Vercel sets x-forwarded-for; the address itself is never stored). */
export function ipKey(req: Request): string {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
  let h = 2166136261;
  for (let i = 0; i < ip.length; i++) h = Math.imul(h ^ ip.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

/** 429 with when to come back; never cached. */
export const tooMany = (retryAfter: number) =>
  json({ error: 'too many requests', retryAfter }, 429, { 'Retry-After': String(retryAfter) });

/** The limits, in one place. */
export const LIMITS = {
  /** Synced settings: per signed-in account (an internet café shares one address). */
  settingsPerAccount: { max: 30, windowS: 60 },
  /** /api/health: per address, memory only (it exists to check Redis; counting in Redis would spend what it protects). */
  healthPerIp: { max: 10, windowS: 60 },
  /** Card pictures drawn (moment, Wrapped, tier list): the CDN serves repeats, so these are only new pictures. */
  imagesPerIp: { max: 20, windowS: 60 },
  /** …and all addresses together: a flood from many addresses cannot burn the month's CPU either. */
  imagesTotal: { max: 100, windowS: 600 },
};

/** For tests. */
export const resetLocal = () => local.clear();
