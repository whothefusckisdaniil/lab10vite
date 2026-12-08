/**
 * Wrapped music.
 *
 * Two sources behind one control (on / off, volume, fades):
 *  - a licensed track file: set WRAPPED_TRACK.url (e.g. '/audio/wrapped-2026.mp3'
 *    in public/) once a track with a licence for the site exists. Nothing is
 *    connected yet, and no random file is put in its place;
 *  - until then, LastPick's own score: an original slow cinematic loop
 *    synthesised in the browser with Web Audio (pad, pulse, arpeggio,
 *    an impact on every phrase). Nothing is downloaded and no licence is needed.
 *
 * Starts only from a user gesture (browsers require it anyway), fades in and
 * out, pauses while the tab is hidden, and `dispose()` closes the audio
 * context when Wrapped is left.
 */

export const WRAPPED_TRACK: { url: string | null; title: string | null; licence: string | null } = {
  url: null,
  title: null,
  licence: null,
};

export const MUSIC_FADE_IN_S = 2.5;
export const MUSIC_FADE_OUT_S = 0.8;

export interface WrappedMusic {
  readonly source: 'track' | 'synth';
  start(): Promise<void>;
  stop(): void;
  setVolume(v: number): void;
  readonly playing: boolean;
  /** Playing and actually audible: the browser has let the audio run (it waits for a touch or a key). */
  readonly running: boolean;
  dispose(): void;
}

type Ctx = AudioContext;

const BPM = 84;
const BEAT = 60 / BPM;
const BAR = BEAT * 4;
/** A minor, F, C, G — i, VI, III, VII: the classic "epic" turn. Root MIDI notes. */
const CHORDS: number[][] = [
  [57, 60, 64], // Am
  [53, 57, 60], // F
  [48, 52, 55], // C
  [55, 59, 62], // G
];
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** The synthesised score: scheduled a little ahead with a timer (the usual Web Audio pattern). */
class Synth {
  private bus: GainNode;
  private delay: DelayNode;
  private timer: number | null = null;
  private nextBar = 0;
  private bar = 0;

  constructor(private ctx: Ctx, out: AudioNode) {
    this.bus = ctx.createGain();
    this.bus.gain.value = 1;
    // a soft echo for the arpeggio
    this.delay = ctx.createDelay(2);
    this.delay.delayTime.value = BEAT * 0.75;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    this.delay.connect(fb).connect(this.delay);
    this.delay.connect(wet).connect(out);
    this.bus.connect(out);
  }

  start() {
    this.nextBar = this.ctx.currentTime + 0.1;
    this.bar = 0;
    const tick = () => {
      while (this.nextBar < this.ctx.currentTime + 1.2) {
        this.scheduleBar(this.nextBar, this.bar);
        this.nextBar += BAR;
        this.bar++;
      }
    };
    tick();
    this.timer = window.setInterval(tick, 200);
  }

  stop() {
    if (this.timer != null) window.clearInterval(this.timer);
    this.timer = null;
  }

  private scheduleBar(t: number, bar: number) {
    const chord = CHORDS[bar % CHORDS.length];
    const phrase = bar % 8;
    this.pad(t, chord, BAR);
    if (phrase === 0) this.impact(t);
    // the pulse enters after the first phrase, the arpeggio after two bars
    for (let b = 0; b < 4; b++) {
      if (bar >= 2) this.bass(t + b * BEAT, hz(chord[0] - 24), b === 0 ? 0.5 : 0.32);
      if (bar >= 1 && b % 2 === 1) this.tick(t + b * BEAT);
    }
    if (bar >= 2) {
      const notes = [chord[0], chord[1], chord[2], chord[1] + 12, chord[2] + 12, chord[1] + 12, chord[2], chord[1]];
      notes.forEach((n, i) => this.pluck(t + (i * BEAT) / 2, hz(n + 12), phrase >= 4 ? 0.09 : 0.06));
    }
  }

  private pad(t: number, chord: number[], len: number) {
    const ctx = this.ctx;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(700, t);
    lp.frequency.linearRampToValueAtTime(1300, t + len / 2);
    lp.frequency.linearRampToValueAtTime(700, t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.11, t + 1.2);
    g.gain.setValueAtTime(0.11, t + len - 0.6);
    g.gain.linearRampToValueAtTime(0.0001, t + len + 0.4);
    lp.connect(g).connect(this.bus);
    for (const n of chord) {
      for (const detune of [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = hz(n - 12);
        o.detune.value = detune;
        o.connect(lp);
        o.start(t);
        o.stop(t + len + 0.5);
      }
    }
  }

  private bass(t: number, f: number, level: number) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + BEAT * 0.9);
    o.connect(g).connect(this.bus);
    o.start(t);
    o.stop(t + BEAT);
  }

  private pluck(t: number, f: number, level: number) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(g);
    g.connect(this.bus);
    g.connect(this.delay);
    o.start(t);
    o.stop(t + 0.4);
  }

  /** A soft hi-hat: filtered noise. */
  private tick(t: number) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * 0.05);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7000;
    const g = ctx.createGain();
    g.gain.value = 0.05;
    src.connect(hp).connect(g).connect(this.bus);
    src.start(t);
  }

  /** The phrase opener: a low boom falling in pitch. */
  private impact(t: number) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 1.1);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.55, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    o.connect(g).connect(this.bus);
    o.start(t);
    o.stop(t + 1.7);
  }
}

/** Music for Wrapped; null where Web Audio is missing. */
export function createWrappedMusic(track = WRAPPED_TRACK): WrappedMusic | null {
  const AC: typeof AudioContext | undefined = typeof window !== 'undefined'
    ? window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    : undefined;
  if (!AC) return null;

  let ctx: Ctx | null = null;
  let master: GainNode | null = null;
  let synth: Synth | null = null;
  let audio: HTMLAudioElement | null = null;
  let volume = 0.6;
  let playing = false;
  let stopTimer: number | null = null;

  const onVisibility = () => {
    if (!ctx || !playing) return;
    if (document.hidden) void ctx.suspend();
    else void ctx.resume();
  };

  const ensure = () => {
    if (ctx) return ctx;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    master.connect(comp).connect(ctx.destination);
    if (track.url) {
      audio = new Audio(track.url);
      audio.loop = true;
      audio.crossOrigin = 'anonymous';
      ctx.createMediaElementSource(audio).connect(master);
    }
    document.addEventListener('visibilitychange', onVisibility);
    return ctx;
  };

  return {
    source: track.url ? 'track' : 'synth',
    get playing() { return playing; },
    get running() { return playing && ctx?.state === 'running'; },
    async start() {
      const c = ensure();
      if (stopTimer != null) { window.clearTimeout(stopTimer); stopTimer = null; }
      // resume() is asked right away, inside the touch that called start (browsers allow sound only then);
      // without a touch it may wait — the next touch calls start again and it goes on
      const resumed = c.resume().catch(() => undefined);
      if (!playing) {
        playing = true;
        if (audio) void audio.play().catch(() => undefined);
        else if (!synth) { synth = new Synth(c, master!); synth.start(); }
        const g = master!.gain;
        g.cancelScheduledValues(c.currentTime);
        g.setValueAtTime(g.value, c.currentTime);
        g.linearRampToValueAtTime(volume, c.currentTime + MUSIC_FADE_IN_S);
      }
      await resumed;
    },
    stop() {
      if (!ctx || !master || !playing) return;
      playing = false;
      const g = master.gain;
      g.cancelScheduledValues(ctx.currentTime);
      g.setValueAtTime(g.value, ctx.currentTime);
      g.linearRampToValueAtTime(0, ctx.currentTime + MUSIC_FADE_OUT_S);
      stopTimer = window.setTimeout(() => {
        synth?.stop();
        synth = null;
        audio?.pause();
        void ctx?.suspend();
      }, MUSIC_FADE_OUT_S * 1000 + 50);
    },
    setVolume(v: number) {
      volume = Math.min(1, Math.max(0, v));
      if (ctx && master && playing) {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setTargetAtTime(volume, ctx.currentTime, 0.08);
      }
    },
    dispose() {
      if (stopTimer != null) window.clearTimeout(stopTimer);
      synth?.stop();
      synth = null;
      audio?.pause();
      audio = null;
      document.removeEventListener('visibilitychange', onVisibility);
      void ctx?.close().catch(() => undefined);
      ctx = null;
      master = null;
      playing = false;
    },
  };
}
