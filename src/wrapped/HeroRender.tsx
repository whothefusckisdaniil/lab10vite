import { useEffect, useRef, useState } from 'react';
import type { Hero } from '../types';
import { d, HeroArt, reducedMotion } from './slides';

/**
 * Valve's animated hero renders (the ones on dota2.com hero pages): transparent
 * 1440×1440 loops. Chrome / Firefox / Android play the VP9-alpha `.webm`; WebKit
 * (Safari, every iOS browser) can't do webm alpha but plays the HEVC-alpha `.mov`.
 * Reduced motion and data saver get the still `.png` of the same render.
 */
const RENDER_BASE = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/videos/dota_react/heroes/renders/';

const renderName = (hero: Hero) => hero.key.replace('npc_dota_hero_', '');
export const renderUrl = (hero: Hero, ext: 'webm' | 'mov' | 'png') => `${RENDER_BASE}${renderName(hero)}.${ext}`;

/** WebKit-only browsers: desktop Safari, any browser on iPhone/iPad. */
export function isWebKitOnly(ua: string, touchMac = false): boolean {
  if (/iPad|iPhone|iPod/.test(ua) || touchMac) return true;
  return /Safari\//.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS|Android/.test(ua);
}

type Mode = 'video' | 'png' | 'portrait';

function startMode(): Mode {
  if (typeof window === 'undefined' || reducedMotion()) return 'png';
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  return saveData ? 'png' : 'video';
}

function videoExt(): 'webm' | 'mov' {
  const touchMac = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return isWebKitOnly(navigator.userAgent, touchMac) ? 'mov' : 'webm';
}

/**
 * One <video> per hero, kept for the page's life: `preloadHeroRender` starts the
 * download a slide early, and the slide adopts that very element, so the clip is
 * buffered (and keeps its place) instead of being fetched again.
 */
const videos = new Map<number, HTMLVideoElement>();

function heroVideo(hero: Hero): HTMLVideoElement {
  let v = videos.get(hero.id);
  if (!v) {
    v = document.createElement('video');
    v.muted = true;
    v.defaultMuted = true;
    v.loop = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.setAttribute('aria-hidden', 'true');
    v.className = 'art';
    v.src = renderUrl(hero, videoExt());
    videos.set(hero.id, v);
  }
  return v;
}

export function preloadHeroRender(hero: Hero | undefined) {
  if (hero && startMode() === 'video') heroVideo(hero);
}

/** The big moving hero: no frame, standing on a gold glow. Falls back to the still render, then to the portrait. */
export function HeroRender({ hero, delay = 0, alt = '' }: { hero: Hero | undefined; delay?: number; alt?: string }) {
  const [mode, setMode] = useState<Mode>(startMode);
  const [ready, setReady] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!hero || mode !== 'video' || !el) return;
    const v = heroVideo(hero);
    const fail = () => setMode('png');
    const show = () => setReady(true);
    // autoplay refused (iOS Low Power Mode, Safari "never autoplay", some webviews):
    // keep the first frame on screen and start on the next tap or key press
    const kick = () => { void v.play().catch(() => {}); };
    const gestures = ['pointerdown', 'keydown', 'touchstart'] as const;
    const play = () => {
      show();
      v.play().catch((e: unknown) => {
        if ((e as DOMException)?.name === 'NotAllowedError') gestures.forEach((g) => window.addEventListener(g, kick, { once: true, capture: true }));
      });
    };
    v.addEventListener('error', fail);
    v.addEventListener('playing', show);
    el.appendChild(v);
    if (v.error) fail();
    else if (v.readyState >= 2) play();
    else v.addEventListener('loadeddata', play, { once: true });
    return () => {
      gestures.forEach((g) => window.removeEventListener(g, kick, { capture: true }));
      v.removeEventListener('error', fail);
      v.removeEventListener('playing', show);
      v.removeEventListener('loadeddata', play);
      v.pause();
      v.remove();
    };
  }, [hero, mode]);

  if (!hero) return null;
  if (mode === 'portrait') return <HeroArt hero={hero} delay={delay} alt={alt} />;
  return (
    <div className={`wr-render wr-pop${ready || mode === 'png' ? ' ready' : ''}`} style={d(delay)} data-mode={mode} role="img" aria-label={alt}>
      <div ref={box} className="stage">
        {mode === 'png' && <img className="art" src={renderUrl(hero, 'png')} alt="" decoding="async" onError={() => setMode('portrait')} />}
      </div>
    </div>
  );
}
