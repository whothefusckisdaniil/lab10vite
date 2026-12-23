import { env } from './_lib/env.js';
import { accountOf, clearCookie, cookie, json } from './_lib/http.js';
import { SESSION_COOKIE } from './_lib/session.js';

/** Who is signed in: { signedIn, accountId } — or that sign-in is not set up on this deployment. */
export async function GET(req: Request): Promise<Response> {
  if (!env.sessionSecret()) return json({ available: false, signedIn: false });
  const accountId = await accountOf(req);
  // a cookie that is no session any more (expired, signed out everywhere): gone from this browser too
  const stale = accountId == null && cookie(req, SESSION_COOKIE) != null;
  return json({ available: true, signedIn: accountId != null, accountId }, 200, stale ? { 'Set-Cookie': clearCookie() } : {});
}
