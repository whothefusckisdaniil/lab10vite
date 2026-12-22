/**
 * A tab left open across a deploy still runs the old build; its lazy chunks
 * (match, profile, Wrapped…) are gone from the server, so opening one fails.
 * That is not a crash of the page: reload once to get the new build. A guard
 * in sessionStorage stops a reload loop if the chunk is missing for real.
 */
const KEY = 'lp.staleReload';
const GUARD_MS = 30_000;

/** The error a failed dynamic import throws, in Chrome, Firefox and Safari. */
export function isChunkLoadError(e: unknown): boolean {
  const msg = e instanceof Error ? `${e.name} ${e.message}` : String(e ?? '');
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|ChunkLoadError|Unable to preload CSS/i.test(msg);
}

/** Reload for the new build, unless that was just tried. True when a reload is under way. */
export function reloadForNewBuild(now = Date.now()): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (now - last < GUARD_MS) return false;
    sessionStorage.setItem(KEY, String(now));
  } catch {
    return false; // no storage: no guard, so no automatic reload
  }
  window.location.reload();
  return true;
}

/** Vite fires vite:preloadError when a chunk (or its CSS) of an old build fails to load. */
export function installStaleBuildReload(): void {
  window.addEventListener('vite:preloadError', (e) => {
    if (reloadForNewBuild()) e.preventDefault();
  });
}
