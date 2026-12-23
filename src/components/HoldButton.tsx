import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * A button that acts only after being held down (pointer, Enter or Space):
 * a fill sweeps across while it is held, letting go early rolls it back, a
 * short tap shakes the button and shows the hint instead.
 *
 * The hint floats over the page (a portal, position: fixed) next to the
 * button and is kept inside the screen: a card's overflow cannot cut it.
 */
export function HoldButton({ onConfirm, children, hint, holdingLabel, ms = 900, className = '', hintAlign = 'end' }: {
  onConfirm: () => void;
  children: ReactNode;
  /** Shown after a short tap, and read by screen readers. */
  hint: string;
  /** The label while it is being held. */
  holdingLabel?: string;
  ms?: number;
  className?: string;
  /** Which edge of the button the hint prefers to line up with (it is moved back on screen anyway). */
  hintAlign?: 'start' | 'end';
}) {
  const [state, setState] = useState<'idle' | 'holding' | 'done'>('idle');
  const [nudge, setNudge] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const timer = useRef<number | null>(null);
  const started = useRef(0);
  const hintTimer = useRef<number | null>(null);
  const wrap = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  // where the hint goes: under the button (over it when there is no room), lined up with an edge, within the screen
  useLayoutEffect(() => {
    if (!showHint) { setPos(null); return; }
    const place = () => {
      const b = wrap.current?.getBoundingClientRect();
      const h = tip.current?.getBoundingClientRect();
      if (!b || !h) return;
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      const M = 8;
      let left = hintAlign === 'start' ? b.left : b.right - h.width;
      left = Math.max(M, Math.min(left, vw - M - h.width));
      let top = b.bottom + 6;
      if (top + h.height > vh - M) top = b.top - 6 - h.height;
      setPos({ left, top });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); };
  }, [showHint, hintAlign]);

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
    if (hintTimer.current) window.clearTimeout(hintTimer.current);
  }, []);

  const start = () => {
    if (state !== 'idle') return;
    started.current = Date.now();
    setState('holding');
    setShowHint(false);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setState('done');
      try { navigator.vibrate?.([12, 40, 18]); } catch { /* unsupported */ }
      // let the full bar be seen for a moment
      window.setTimeout(onConfirm, 160);
    }, ms);
  };
  const cancel = () => {
    if (state !== 'holding' || !timer.current) return;
    window.clearTimeout(timer.current);
    timer.current = null;
    setState('idle');
    // a tap, not a hold: say how it works
    if (Date.now() - started.current < Math.min(300, ms / 2)) {
      setNudge((n) => n + 1);
      setShowHint(true);
      if (hintTimer.current) window.clearTimeout(hintTimer.current);
      hintTimer.current = window.setTimeout(() => setShowHint(false), 1800);
    }
  };

  return (
    <span className="hold-wrap" ref={wrap}>
      <button
        type="button"
        aria-label={hint}
        className={`btn hold-btn ${state !== 'idle' ? 'is-holding' : ''} ${state === 'done' ? 'is-done' : ''} ${nudge ? `nudge-${nudge % 2}` : ''} ${className}`}
        style={{ ['--hold-ms' as string]: `${ms}ms` }}
        onPointerDown={(e) => { if (e.button === 0) { (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); start(); } }}
        onPointerUp={cancel}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
        onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); start(); } }}
        onKeyUp={(e) => { if (e.key === 'Enter' || e.key === ' ') cancel(); }}
        onBlur={cancel}
        onContextMenu={(e) => e.preventDefault()}
      >
        <span className="hold-fill" aria-hidden="true" />
        <span className="relative">{state === 'holding' && holdingLabel ? holdingLabel : children}</span>
      </button>
      <span className="sr-only" role="status">{showHint ? hint : ''}</span>
      {showHint && typeof document !== 'undefined' && createPortal(
        <span ref={tip} className={`hold-hint ${pos ? 'is-on' : ''}`} aria-hidden="true" style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}>{hint}</span>,
        document.body,
      )}
    </span>
  );
}
