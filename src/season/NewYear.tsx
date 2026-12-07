import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { newYearOn, sparksAlways } from './season';

/** Whether the New Year look is on for this visit (the season, or ?ny=1 / ?ny=0). */
export function useNewYear(): boolean {
  const on = useMemo(() => typeof window !== 'undefined' && newYearOn(window.location.search, new Date()), []);
  useEffect(() => {
    document.documentElement.classList.toggle('ny', on);
    // the tab icon wears the hat too
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"][type="image/svg+xml"]');
    const before = icon?.getAttribute('href');
    if (on && icon) icon.href = '/favicon-ny.svg';
    return () => {
      document.documentElement.classList.remove('ny');
      if (icon && before) icon.setAttribute('href', before);
    };
  }, [on]);
  return on;
}

const SNOW_KEY = 'lp.snow';
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** The visitor's snow switch (a display setting, like the language). */
export function useSnowSetting(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => {
    try { return localStorage.getItem(SNOW_KEY) !== 'off'; } catch { return true; }
  });
  const set = (v: boolean) => {
    setOn(v);
    try { if (v) localStorage.removeItem(SNOW_KEY); else localStorage.setItem(SNOW_KEY, 'off'); } catch { /* private mode */ }
  };
  return [on, set];
}

/**
 * Light snowfall over the page: a few dozen flakes on one canvas, clicks pass
 * through, paused in a hidden tab, none for people who asked for less motion.
 */
export function Snow() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || reducedMotion()) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    type Flake = { x: number; y: number; r: number; v: number; a: number; p: number };
    let w = 0, h = 0, flakes: Flake[] = [], raf = 0, last = 0;
    const make = (top: boolean): Flake => ({ x: Math.random() * w, y: top ? -5 : Math.random() * h, r: 0.8 + Math.random() * 1.9, v: 18 + Math.random() * 34, a: 0.3 + Math.random() * 0.5, p: Math.random() * Math.PI * 2 });
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(Math.min(70, Math.max(24, w / 22)));
      flakes = Array.from({ length: n }, () => make(false));
    };
    const frame = (t: number) => {
      const dt = last ? Math.min(0.05, (t - last) / 1000) : 0;
      last = t;
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += f.v * dt;
        f.p += dt * 0.8;
        f.x += Math.sin(f.p) * 12 * dt;
        if (f.y > h + 5) Object.assign(f, make(true));
        ctx.globalAlpha = f.a;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = '#EAF4FF';
        ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    };
    const visibility = () => {
      cancelAnimationFrame(raf);
      last = 0;
      if (!document.hidden) raf = requestAnimationFrame(frame);
    };
    resize();
    raf = requestAnimationFrame(frame);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);
  return <canvas ref={ref} className="ny-snow" aria-hidden="true" />;
}

const BULBS = 24;
const BULB_COLORS = ['#FFB43A', '#6FB7FF', '#3DDC97', '#FF6B6B'];

/** A string of lights hanging along the bottom of the header. */
export function Garland() {
  const wire = Array.from({ length: BULBS }, (_, k) => `${k ? '' : 'M0,0 '}Q${k + 0.5},12 ${k + 1},0`).join(' ');
  return (
    <div className="ny-garland" aria-hidden="true">
      <svg viewBox={`0 0 ${BULBS} 10`} preserveAspectRatio="none"><path d={wire} /></svg>
      {Array.from({ length: BULBS }, (_, k) => (
        <i key={k} style={{ left: `${((k + 0.5) / BULBS) * 100}%`, '--c': BULB_COLORS[k % BULB_COLORS.length], '--d': `${(k % 6) * 0.35}s` } as React.CSSProperties} />
      ))}
    </div>
  );
}

/** The footer's snow switch: on a phone the header has no room for the snowflake. */
export function SnowFooterToggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const { t } = useI18n();
  if (reducedMotion()) return null;
  return (
    <button type="button" onClick={() => onChange(!on)} aria-pressed={on} className="btn btn-sm !min-h-[36px] !border-0 text-muted hover:text-ink sm:!hidden">
      <SnowflakeIcon />{t(on ? 'ny.snowOff' : 'ny.snowOn')}
    </button>
  );
}

/** The header's snowflake: snow on or off. */
export function SnowToggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const { t } = useI18n();
  if (reducedMotion()) return null;
  return (
    <button type="button" onClick={() => onChange(!on)} aria-pressed={on} title={t(on ? 'ny.snowOff' : 'ny.snowOn')} aria-label={t(on ? 'ny.snowOff' : 'ny.snowOn')}
      className={`btn btn-sm btn-ghost !hidden !min-h-[36px] !px-2.5 sm:!inline-flex ${on ? 'text-[#9FD0FF]' : 'text-muted'}`}>
      <SnowflakeIcon />
    </button>
  );
}

function SnowflakeIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M12 2v20M4.5 6.5l15 11M19.5 6.5l-15 11" />
      <path d="M9.5 3.5 12 6l2.5-2.5M9.5 20.5 12 18l2.5 2.5M3.3 9.7l3.4.9-.9 3.4M20.7 14.3l-3.4-.9.9-3.4M3.3 14.3l3.4-.9-.9-3.4M20.7 9.7l-3.4.9.9 3.4" />
    </svg>
  );
}

/** Snow piled along the top edge of a card (the win-chance card). The card needs `relative`. */
export function SnowCap() {
  return (
    <svg className="ny-cap" viewBox="0 0 200 12" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="ny-cap-g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#CFE2F7" />
        </linearGradient>
      </defs>
      <path d="M0 9C10 2 22 3 30 6C40 1 58 2 66 6C78 0 96 2 104 5C118 1 132 3 140 6C152 1 170 2 178 5C188 2 196 4 200 8L200 12C160 10 140 13 100 11C60 13 40 10 0 12Z" fill="url(#ny-cap-g)" />
    </svg>
  );
}

const SPARK_COLORS = ['#FFB43A', '#FFC857', '#6FB7FF', '#3DDC97', '#FF6B6B', '#EAF4FF'];

/**
 * A short burst of sparks over the card (about two seconds, then gone): three
 * small fireworks in the site's colours. Nothing for people who asked for less motion.
 */
export function Sparks() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || reducedMotion()) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    type P = { x: number; y: number; vx: number; vy: number; life: number; age: number; r: number; c: string; delay: number };
    const ps: P[] = [];
    [[0.3, 0.32, 0], [0.7, 0.26, 0.22], [0.5, 0.42, 0.45]].forEach(([fx, fy, delay]) => {
      for (let i = 0; i < 34; i++) {
        const a = (i / 34) * Math.PI * 2 + Math.random() * 0.2;
        const v = 70 + Math.random() * 110;
        ps.push({ x: w * fx, y: h * fy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.8 + Math.random() * 0.5, age: 0, r: 1.3 + Math.random() * 1.3, c: SPARK_COLORS[(Math.random() * SPARK_COLORS.length) | 0], delay });
      }
    });
    let raf = 0, last = 0, t = 0;
    const frame = (now: number) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now; t += dt;
      ctx.clearRect(0, 0, w, h);
      let alive = false;
      for (const p of ps) {
        if (t < p.delay) { alive = true; continue; }
        p.age += dt;
        if (p.age > p.life) continue;
        alive = true;
        p.vy += 160 * dt; p.vx *= 0.985; p.vy *= 0.985;
        p.x += p.vx * dt; p.y += p.vy * dt;
        ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
        ctx.fillStyle = p.c;
        ctx.shadowColor = p.c; ctx.shadowBlur = 6;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      }
      if (alive) raf = requestAnimationFrame(frame); else ctx.clearRect(0, 0, w, h);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className="ny-sparks" aria-hidden="true" />;
}

/** Whether to fire the sparks: each time the chance rises above `over` (and on first show when it already is). */
export function useSparkBurst(on: boolean, value: number | null, limit = 60): number {
  const over = typeof window !== 'undefined' && sparksAlways(window.location.search) ? -1 : limit;
  const [burst, setBurst] = useState(0);
  const prev = useRef<number | null>(null);
  useEffect(() => {
    if (value == null) return;
    if (on && value > over && (prev.current == null || prev.current <= over)) setBurst((b) => b + 1);
    prev.current = value;
  }, [on, value, over]);
  return burst;
}
