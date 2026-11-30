/**
 * A mouse wheel scrolls sideways strips sideways — every one on the site
 * (rank chips, attribute tabs, ban suggestions, item rows, segmented
 * controls), without wiring each: one listener on the document.
 *
 * Under the pointer, the nearest element that scrolls horizontally and can
 * still move in the wheel's direction takes a mostly vertical wheel; a
 * vertically scrolling area met first keeps its own scrolling, and at a
 * strip's end the page scrolls as usual. Trackpads (horizontal deltas),
 * pinch-zoom (ctrl) and handlers that already took the event are left alone.
 */

export interface Box {
  scrollLeft: number; scrollWidth: number; clientWidth: number;
  scrollHeight: number; clientHeight: number;
  parentElement: Box | null;
}

/** The element a vertical wheel of `dy` pixels should scroll sideways, or null. */
export function sidewaysTarget(start: Box | null, dy: number, style: (el: Box) => { overflowX: string; overflowY: string }, stop: Box | null): Box | null {
  for (let el = start; el && el !== stop; el = el.parentElement) {
    const s = style(el);
    const scrollsY = /(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 1;
    if (scrollsY) return null; // a vertical list under the pointer keeps the wheel
    const scrollsX = /(auto|scroll)/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 1;
    if (!scrollsX) continue;
    const max = el.scrollWidth - el.clientWidth;
    const canMove = dy < 0 ? el.scrollLeft > 0 : el.scrollLeft < max - 1;
    return canMove ? el : null; // at its end: the page scrolls
  }
  return null;
}

export function installWheelScroll(): void {
  if (typeof window === 'undefined' || (window as { __lpWheel?: boolean }).__lpWheel) return;
  (window as { __lpWheel?: boolean }).__lpWheel = true;
  document.addEventListener('wheel', (e) => {
    if (e.defaultPrevented || e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    const dy = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaMode === 2 ? e.deltaY * window.innerHeight : e.deltaY;
    const el = sidewaysTarget(e.target instanceof Element ? (e.target as unknown as Box) : null, dy,
      (x) => getComputedStyle(x as unknown as Element), document.body as unknown as Box) as unknown as HTMLElement | null;
    if (!el) return;
    e.preventDefault();
    el.scrollLeft += dy;
  }, { passive: false });
}
