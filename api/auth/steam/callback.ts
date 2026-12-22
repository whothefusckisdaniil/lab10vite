import { env } from '../../_lib/env.js';
import { safeReturn, sessionCookie } from '../../_lib/http.js';
import { signSession } from '../../_lib/session.js';
import { verifyCallback } from '../../_lib/steam.js';
import { logError } from '../../_lib/log.js';

/** Steam's answer: verified with Steam, then a session cookie and back to the page. */
export async function GET(req: Request): Promise<Response> {
  const secret = env.sessionSecret();
  const url = new URL(req.url);
  const back = safeReturn(url.searchParams.get('r'));
  const site = env.siteUrl();
  const fail = (reason: string) => new Response(null, { status: 302, headers: { Location: `${site}${back}${back.includes('?') ? '&' : '?'}signin=${reason}` } });
  if (!secret) return fail('unavailable');
  // Steam not answering is logged (a refused sign-in is just "failed": no error)
  const accountId = await verifyCallback(url.searchParams, `${site}/api/auth/steam/callback`).catch(async (e) => { await logError('steam sign-in', e, req); return null; });
  if (!accountId) return fail('failed');
  return new Response(null, { status: 302, headers: { Location: `${site}${back}`, 'Set-Cookie': sessionCookie(await signSession(accountId, secret)) } });
}
