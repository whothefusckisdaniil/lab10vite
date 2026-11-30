import { trackEvent } from './index';
import type { EventProps } from './types';

/**
 * Error reporting through the same anonymous analytics: an uncaught error,
 * an unhandled promise rejection or a crash caught by an error boundary
 * becomes one `app_error` event. No stack, no URL, no IDs — the text keeps
 * only its words (digits, links and quoted parts are cut), the place is the
 * bundle file and line. At most a few per page load, each kind once.
 */
export const ERRORS = { perPage: 5, text: 40 } as const;

type Kind = EventProps['app_error']['kind'];
type Page = EventProps['app_error']['page'];

/** The words of an error message: no numbers (IDs), links or quoted values. */
export function errorText(message: string): string {
  return message
    .replace(/https?:\/\/\S+/g, '<url>')
    .replace(/(["'`]).*?\1/g, '<q>')
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, ERRORS.text);
}

/** "MatchPage-ab12.js:3" from a stack line or an error event: the file of our bundle, never a full URL. */
export function errorWhere(stackOrFile: string | undefined, line?: number): string {
  if (!stackOrFile) return 'unknown';
  const m = /([\w.-]+\.(?:js|mjs|tsx?|jsx))(?::(\d+))?/.exec(stackOrFile);
  if (!m) return 'unknown';
  return `${m[1]}:${line ?? m[2] ?? '?'}`.slice(0, ERRORS.text);
}

export function errorProps(kind: Kind, err: unknown, page: Page, file?: string, line?: number): EventProps['app_error'] {
  const e = err instanceof Error ? err : null;
  const message = e ? e.message : typeof err === 'string' ? err : 'non-error value';
  return {
    kind,
    type: (e?.name || typeof err).slice(0, ERRORS.text),
    where: errorWhere(file ?? e?.stack?.split('\n').find((l) => /\.(js|mjs|tsx?)/.test(l)), line),
    page,
    text: errorText(message),
  };
}

let sent = 0;
const seen = new Set<string>();

/** Report one error (deduplicated, capped per page load). Never throws. */
export function reportError(kind: Kind, err: unknown, file?: string, line?: number): void {
  try {
    if (sent >= ERRORS.perPage) return;
    const props = errorProps(kind, err, currentPage(), file, line);
    const sig = `${props.kind}|${props.type}|${props.where}|${props.text}`;
    if (seen.has(sig)) return;
    seen.add(sig);
    sent++;
    trackEvent('app_error', props);
  } catch { /* reporting never breaks the app */ }
}

export function resetErrorReporting() { sent = 0; seen.clear(); }

function currentPage(): Page {
  try {
    const p = new URLSearchParams(window.location.search);
    if (p.has('match')) return 'match';
    if (p.has('profile') || p.has('player')) return 'profile';
    return 'main';
  } catch { return 'main'; }
}

/** Listen for uncaught errors and rejections (once). */
export function installErrorReporting(): void {
  if (typeof window === 'undefined' || (window as { __lpErrors?: boolean }).__lpErrors) return;
  (window as { __lpErrors?: boolean }).__lpErrors = true;
  window.addEventListener('error', (e) => {
    // a failed <img>/<script> load has no error object: not a code error
    if (!e.error && !e.message) return;
    reportError('error', e.error ?? e.message, e.filename, e.lineno);
  });
  window.addEventListener('unhandledrejection', (e) => reportError('rejection', e.reason));
}
