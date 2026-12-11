import { playFlip } from './sfx';
import { reducedMotion } from './slides';

/**
 * Screen effects for the big moments (a record lands, a gold card turns):
 * a light shake of the slide, a flash over the screen, the gold chime.
 * Nothing with reduced motion (the sound still follows the music toggle).
 */

export function shakeScreen(strength = 1) {
  if (reducedMotion()) return;
  const el = document.querySelector<HTMLElement>('.wr-slide');
  if (!el?.animate) return;
  const a = 7 * strength;
  el.animate(
    [
      { translate: '0 0' }, { translate: `${-a}px ${a * 0.4}px` }, { translate: `${a * 0.8}px ${-a * 0.5}px` },
      { translate: `${-a * 0.6}px ${-a * 0.3}px` }, { translate: `${a * 0.35}px ${a * 0.3}px` }, { translate: '0 0' },
    ],
    { duration: 420, easing: 'ease-out' },
  );
}

export function flashScreen() {
  if (reducedMotion()) return;
  const root = document.querySelector('.wr-root') ?? document.body;
  const f = document.createElement('div');
  f.className = 'wr-flash';
  f.style.animationDelay = '0ms';
  f.setAttribute('aria-hidden', 'true');
  root.appendChild(f);
  window.setTimeout(() => f.remove(), 1200);
}

/** A record on screen: flash, shake, the gold chime. */
export function celebrate(volume: number) {
  flashScreen();
  shakeScreen(1);
  playFlip(3, volume, true);
}

/* ── tilt: the hero and the cards lean with the phone (gyroscope) or the mouse ── */

type Stop = () => void;

/** iOS asks for motion access, and only from a tap: call it from the first one. */
export function askMotion() {
  const D = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
  if (typeof D?.requestPermission === 'function') void D.requestPermission().catch(() => undefined);
}

/** Writes --tx, --ty (−1…1) and --tm (their length) on `el`, eased every frame. */
export function startTilt(el: HTMLElement): Stop {
  if (reducedMotion()) return () => undefined;
  const target = { x: 0, y: 0 }, cur = { x: 0, y: 0 };
  let raf = 0;
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  const frame = () => {
    cur.x += (target.x - cur.x) * 0.12;
    cur.y += (target.y - cur.y) * 0.12;
    el.style.setProperty('--tx', cur.x.toFixed(3));
    el.style.setProperty('--ty', cur.y.toFixed(3));
    el.style.setProperty('--tm', Math.min(1, Math.hypot(cur.x, cur.y)).toFixed(3));
    raf = Math.abs(target.x - cur.x) + Math.abs(target.y - cur.y) > 0.002 ? requestAnimationFrame(frame) : 0;
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };

  const onPointer = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    target.x = clamp((e.clientX / window.innerWidth) * 2 - 1);
    target.y = clamp((e.clientY / window.innerHeight) * 2 - 1);
    kick();
  };
  // the phone's own angle drifts back to "straight" in a few seconds: only movement tilts
  let base: { b: number; g: number } | null = null;
  const onTilt = (e: DeviceOrientationEvent) => {
    if (e.beta == null || e.gamma == null) return;
    base ??= { b: e.beta, g: e.gamma };
    base.b += (e.beta - base.b) * 0.02;
    base.g += (e.gamma - base.g) * 0.02;
    target.x = clamp((e.gamma - base.g) / 18);
    target.y = clamp((e.beta - base.b) / 18);
    kick();
  };
  const onLeave = () => { target.x = 0; target.y = 0; kick(); };
  window.addEventListener('pointermove', onPointer, { passive: true });
  document.addEventListener('pointerleave', onLeave);
  window.addEventListener('deviceorientation', onTilt);
  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('pointermove', onPointer);
    document.removeEventListener('pointerleave', onLeave);
    window.removeEventListener('deviceorientation', onTilt);
  };
}
