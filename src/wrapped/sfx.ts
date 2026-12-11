/**
 * Card-flip sounds for the badge deck, synthesised with Web Audio like the score
 * (nothing downloaded, no licence). Each flip is a tap, so the browser lets the
 * context start. Bronze: a soft flick. Silver: flick and a two-note chime.
 * Gold: a low hit, a rising arpeggio and a shimmer; the last (rarest) card rings longer.
 */

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

function env(c: AudioContext, out: AudioNode, at: number, peak: number, attack: number, decay: number): GainNode {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  g.connect(out);
  return g;
}

function tone(c: AudioContext, out: AudioNode, at: number, freq: number, type: OscillatorType, peak: number, decay: number, attack = 0.005) {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  o.connect(env(c, out, at, peak, attack, decay));
  o.start(at);
  o.stop(at + attack + decay + 0.05);
}

/** The paper flick of a card turning: a short band of noise. */
function flick(c: AudioContext, out: AudioNode, at: number, peak: number) {
  const len = Math.floor(c.sampleRate * 0.09);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(2400, at);
  bp.frequency.exponentialRampToValueAtTime(900, at + 0.08);
  bp.Q.value = 0.9;
  src.connect(bp);
  bp.connect(env(c, out, at, peak, 0.004, 0.08));
  src.start(at);
}

/** The flip of one card: `tier` 1–3, `volume` 0–1 (0 = silent), `last` = the rarest card. */
export function playFlip(tier: number, volume: number, last = false) {
  if (volume <= 0) return;
  const c = audio();
  if (!c) return;
  const at = c.currentTime + 0.01;
  const out = c.createGain();
  out.gain.value = Math.min(1, volume) * 0.5;
  out.connect(c.destination);
  // a little room for the chimes
  const echo = c.createDelay(0.5);
  echo.delayTime.value = 0.16;
  const fb = c.createGain();
  fb.gain.value = 0.3;
  echo.connect(fb).connect(echo);
  echo.connect(out);

  flick(c, out, at, 0.5);
  if (tier <= 1) {
    tone(c, out, at + 0.02, hz(64), 'triangle', 0.12, 0.18);
    return;
  }
  if (tier === 2) {
    tone(c, out, at + 0.03, hz(88), 'triangle', 0.18, 0.5);
    tone(c, echo, at + 0.11, hz(95), 'triangle', 0.16, 0.7);
    tone(c, out, at + 0.11, hz(95), 'sine', 0.1, 0.7);
    return;
  }
  // gold: a low hit under a rising major arpeggio and a high shimmer
  const boom = c.createOscillator();
  boom.type = 'sine';
  boom.frequency.setValueAtTime(140, at);
  boom.frequency.exponentialRampToValueAtTime(45, at + 0.45);
  boom.connect(env(c, out, at, 0.55, 0.008, 0.5));
  boom.start(at);
  boom.stop(at + 0.6);
  const notes = last ? [72, 76, 79, 84, 88, 91] : [72, 76, 79, 84];
  notes.forEach((n, i) => {
    const t = at + 0.05 + i * 0.065;
    tone(c, out, t, hz(n), 'triangle', 0.16, last ? 1.4 : 0.9);
    tone(c, echo, t, hz(n + 12), 'sine', 0.06, 0.8);
  });
  const end = at + 0.05 + notes.length * 0.065;
  for (let i = 0; i < (last ? 10 : 6); i++) tone(c, echo, end + i * 0.045, hz(96 + ((i * 5) % 12)), 'sine', 0.035, 0.35);
}

/**
 * The player card charging before it turns: a low rumble that rises in pitch
 * and loudness for `seconds`, with a quickening tremolo (the shake you hear).
 */
export function playCharge(seconds: number, volume: number) {
  if (volume <= 0) return;
  const c = audio();
  if (!c) return;
  const at = c.currentTime + 0.01, end = at + seconds;
  const out = c.createGain();
  out.gain.setValueAtTime(0.0001, at);
  out.gain.exponentialRampToValueAtTime(Math.min(1, volume) * 0.32, end - 0.05);
  out.gain.exponentialRampToValueAtTime(0.0001, end + 0.08);
  out.connect(c.destination);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(300, at);
  lp.frequency.exponentialRampToValueAtTime(2600, end);
  lp.connect(out);
  // the tremolo: a gain wobbling faster and faster
  const trem = c.createGain();
  trem.gain.value = 0.6;
  trem.connect(lp);
  const lfo = c.createOscillator();
  lfo.frequency.setValueAtTime(7, at);
  lfo.frequency.exponentialRampToValueAtTime(28, end);
  const depth = c.createGain();
  depth.gain.value = 0.4;
  lfo.connect(depth).connect(trem.gain);
  for (const [type, from, to] of [['sawtooth', 55, 220], ['sine', 110, 660]] as const) {
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(to, end);
    o.connect(trem);
    o.start(at);
    o.stop(end + 0.1);
  }
  lfo.start(at);
  lfo.stop(end + 0.1);
}
