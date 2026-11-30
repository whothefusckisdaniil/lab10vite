/**
 * Scrolling to a key moment happens once per click — never again on a
 * re-render, a remount of the slide, or a return to it — and not at all if
 * the user has started scrolling themselves in the meantime.
 */
const done = new Set<string>();
let userMoved = 0;
if (typeof window !== 'undefined') {
  const mark = () => { userMoved = Date.now(); };
  for (const ev of ['wheel', 'touchmove', 'keydown'] as const) window.addEventListener(ev, mark, { passive: true });
}

/** Scroll `get()` into view after `delay` ms, once for this request key. Returns a cancel. */
export function scrollOnce(key: string, get: () => HTMLElement | null, delay: number, block: ScrollLogicalPosition): () => void {
  if (done.has(key)) return () => {};
  done.add(key);
  const asked = Date.now();
  const id = window.setTimeout(() => {
    if (userMoved > asked) return; // the user took over
    get()?.scrollIntoView({ behavior: 'smooth', block });
  }, delay);
  return () => window.clearTimeout(id);
}
