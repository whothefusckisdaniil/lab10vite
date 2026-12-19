import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

const ACTIVE = '.nav-item[aria-pressed="true"], .nav-item[aria-current="page"]';
/** How long a link waits for the pill to arrive before the page changes. */
export const NAV_GLIDE_MS = 190;

type Box = { left: number; right: number; dir: 1 | -1 | 0; carn: boolean } | null;

/**
 * The lit section of the header capsule as one pill that glides between the
 * sections: the leading edge runs ahead and the trailing one catches up (it
 * stretches on the way), then it squashes a little as it lands. `target`
 * overrides the lit section for a moment (a link that is about to open).
 */
export function NavPill({ nav, target }: { nav: RefObject<HTMLElement | null>; target: HTMLElement | null }) {
  const [box, setBox] = useState<Box>(null);
  const [land, setLand] = useState(0);
  const prev = useRef<Box>(null);
  const first = useRef(true);

  const measure = useCallback(() => {
    const el = nav.current;
    if (!el) return;
    const item = target ?? el.querySelector<HTMLElement>(ACTIVE);
    if (!item) { setBox(null); prev.current = null; return; }
    const left = item.offsetLeft;
    const right = el.clientWidth - (item.offsetLeft + item.offsetWidth);
    const p = prev.current;
    const dir: 1 | -1 | 0 = !p ? 0 : left > p.left ? 1 : left < p.left ? -1 : 0;
    const carn = item.classList.contains('nav-carn');
    if (p && p.left === left && p.right === right && p.carn === carn) return;
    const next = { left, right, dir, carn };
    prev.current = next;
    setBox(next);
    if (dir !== 0) setLand((n) => n + 1);
  }, [nav, target]);

  useLayoutEffect(() => { measure(); first.current = false; }, [measure]);

  useEffect(() => {
    const el = nav.current;
    if (!el) return;
    // the lit section changes (aria-pressed), labels and fonts change the widths
    const mo = new MutationObserver(() => measure());
    mo.observe(el, { attributes: true, subtree: true, attributeFilter: ['aria-pressed', 'aria-current', 'class'] });
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    el.querySelectorAll('.nav-item').forEach((x) => ro.observe(x));
    return () => { mo.disconnect(); ro.disconnect(); };
  }, [nav, measure]);

  if (!box) return <span className="nav-pill is-gone" aria-hidden="true" />;
  // moving right: the right edge leads, the left one follows (and the other way round)
  const fast = 260, slow = 420;
  const [l, r] = box.dir === 1 ? [slow, fast] : box.dir === -1 ? [fast, slow] : [fast, fast];
  return (
    <span
      aria-hidden="true"
      // two names for the same squash: switching between them re-runs it on every move
      className={`nav-pill ${box.carn ? 'carn' : ''} ${land ? `land-${land % 2}` : ''}`}
      style={{
        left: box.left,
        right: box.right,
        transition: first.current ? 'none' : `left ${l}ms cubic-bezier(0.34, 1.3, 0.64, 1), right ${r}ms cubic-bezier(0.34, 1.3, 0.64, 1), opacity 160ms ease-out`,
      }}
    />
  );
}
