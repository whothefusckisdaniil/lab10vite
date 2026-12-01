import type { AnalyticsProvider } from './types';

/**
 * PostHog over its plain capture API — no SDK, so no autocapture of clicks,
 * no session replay, no cookies. Events are "personless"
 * ($process_person_profile: false) and grouped by a random ID that lives only
 * in memory, for this page visit: nothing is stored on the device (so no
 * consent banner is needed under the EU ePrivacy rules), and a return visit
 * is a new, unconnected ID. Enough for funnels within a visit.
 */
const OLD_AID_KEY = 'lp.aid';

let pageAid: string | null = null;

function randomId(): string {
  try { return crypto.randomUUID(); } catch { return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`; }
}

/** The anonymous ID of this page visit (memory only). */
export function anonymousId(): string {
  if (!pageAid) {
    pageAid = randomId();
    // an ID kept by an earlier version is removed: nothing of analytics stays on the device
    try { localStorage.removeItem(OLD_AID_KEY); } catch { /* storage blocked */ }
  }
  return pageAid;
}

/** Context sent with every event: coarse, nothing identifying. */
function context(): Record<string, string | boolean> {
  const standalone = typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
  return {
    lang: document.documentElement.lang || 'en',
    device: window.innerWidth < 768 ? 'mobile' : window.innerWidth < 1280 ? 'tablet' : 'desktop',
    installed: !!standalone,
  };
}

function send(url: string, body: string) {
  // text/plain keeps it a "simple" request: no CORS preflight, and sendBeacon
  // still delivers when the tab is closed right after the action
  try {
    if (navigator.sendBeacon?.(url, new Blob([body], { type: 'text/plain' }))) return;
  } catch { /* fall back to fetch */ }
  fetch(url, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(() => { /* analytics never breaks the app */ });
}

export function posthogProvider(apiKey: string, host = 'https://us.i.posthog.com'): AnalyticsProvider {
  const url = `${host.replace(/\/$/, '')}/i/v0/e/`;
  return {
    name: 'posthog',
    track(event, props) {
      send(url, JSON.stringify({
        api_key: apiKey,
        event,
        distinct_id: anonymousId(),
        timestamp: new Date().toISOString(),
        properties: { ...context(), ...props, $process_person_profile: false, $lib: 'lastpick' },
      }));
    },
  };
}
