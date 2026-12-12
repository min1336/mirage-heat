/**
 * Sound: everything is synthesised at runtime with the Web Audio API, so the
 * game ships with no audio files and no licensing questions. Three radio
 * stations are seeded generative pieces (bass, pads, arp, drums) and the
 * engine, tyres, sirens and impacts are continuous synth voices.
 */

import { Rng } from '../core/rng';
import { clamp, clamp01, damp } from '../core/math';

type Station = {
  name: string;
  tag: string;
  bpm: number;
  root: number;
  scale: number[];
  prog: number[];
  swing: number;
  drive: number;
  tense: boolean;
};

export const STATIONS: Station[] = [
  {
    name: 'NEON FM 98.6',
    tag: 'synthwave',
    bpm: 96,
    root: 45,
    scale: [0, 2, 3, 5, 7, 8, 10],
    prog: [0, -4, 3, -2],
    swing: 0.06,
    drive: 0.35,
    tense: false,
  },
  {
    name: 'CALLE 8 RADIO',
    tag: 'latin electro',
    bpm: 108,
    root: 50,
    scale: [0, 2, 3, 5, 7, 8, 11],
    prog: [0, 5, 3, 7],
    swing: 0.14,
    drive: 0.5,
    tense: false,
  },
  {
    name: 'HEAT AM 1130',
    tag: 'chase score',
    bpm: 132,
    root: 41,
    scale: [0, 1, 3, 5, 6, 8, 10],
    prog: [0, 0, 1, -2],
    swing: 0,
    drive: 0.8,
    tense: true,
  },
];

const midi = (n: number): number => 440 * Math.pow(2, (n - 69) / 12);

export class SoundEngine {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  musicBus: GainNode | null = null;
  sfxBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private stationIndex = 0;
  private step = 0;
  private bar = 0;
  private lastChord = 0;
  private nextNoteTime = 0;
  private timer: number | null = null;
  private rng = new Rng(99);
  private started = false;

  // continuous voices
  private engine: { osc: OscillatorNode; sub: OscillatorNode; gain: GainNode; filter: BiquadFilterNode } | null = null;
  private skid: { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode } | null = null;
  private siren: { osc: OscillatorNode; lfo: OscillatorNode; gain: GainNode } | null = null;

  musicOn = true;
  sfxOn = true;
  voiceOn = true;

  get running(): boolean {
    return this.started;
  }

  get stationName(): string {
    return STATIONS[this.stationIndex].name;
  }

  start(): void {
    if (this.started) {
      void this.ctx?.resume();
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = this.musicOn ? 0.5 : 0;
    this.musicBus.connect(this.master);
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = this.sfxOn ? 0.75 : 0;
    this.sfxBus.connect(this.master);

    this.noise = this.makeNoise(2);
    this.buildEngine();
    this.buildSkid();
    this.buildSiren();
    this.started = true;
    this.nextNoteTime = this.ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.scheduleAhead(), 40);
  }

  private makeNoise(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  setMusic(on: boolean): void {
    this.musicOn = on;
    if (this.musicBus && this.ctx) {
      this.musicBus.gain.setTargetAtTime(on ? 0.5 : 0, this.ctx.currentTime, 0.1);
    }
  }

  setSfx(on: boolean): void {
    this.sfxOn = on;
    if (this.sfxBus && this.ctx) {
      this.sfxBus.gain.setTargetAtTime(on ? 0.75 : 0, this.ctx.currentTime, 0.1);
    }
  }

  cycleStation(dir = 1): string {
    this.stationIndex = (this.stationIndex + dir + STATIONS.length) % STATIONS.length;
    if (this.ctx) this.nextNoteTime = this.ctx.currentTime + 0.05;
    this.step = 0;
    return this.stationName;
  }

  setStation(index: number): void {
    this.stationIndex = clamp(index, 0, STATIONS.length - 1);
    this.step = 0;
  }

  // ---- generative music -------------------------------------------------

  private scheduleAhead(): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    while (this.nextNoteTime < ctx.currentTime + 0.25) {
      this.playStep(this.step, this.nextNoteTime);
      const st = STATIONS[this.stationIndex];
      const sixteenth = 60 / st.bpm / 4;
      const swing = this.step % 2 === 1 ? sixteenth * st.swing * 2 : 0;
      this.nextNoteTime += sixteenth;
      this.step = (this.step + 1) % 16;
      if (this.step === 0) this.bar = (this.bar + 1) % 4;
      void swing;
    }
  }

  private playStep(step: number, when: number): void {
    const ctx = this.ctx!;
    const st = STATIONS[this.stationIndex];
    const rootShift = st.prog[this.bar % st.prog.length] ?? 0;
    const root = st.root + rootShift;
    this.lastChord = root;

    if (!this.musicOn) return;

    // kick
    if (step === 0 || step === 8 || (st.drive > 0.6 && step === 14 && this.rng.chance(0.5))) {
      this.kick(when, st.drive);
    }
    // snare
    if (step === 4 || step === 12) this.snare(when, 0.35 + st.drive * 0.3);
    // hats
    if (step % 2 === 0) this.hat(when, step % 4 === 0 ? 0.18 : 0.1);
    if (st.drive > 0.6 && step % 2 === 1) this.hat(when, 0.07);

    // bass
    if ([0, 3, 6, 8, 11, 14].includes(step)) {
      const oct = step === 8 ? 0 : step === 14 ? 12 : 0;
      this.bass(midi(root + oct), when, 0.14, st.drive);
    }

    // arp
    const chord = [0, 3, 7, 10];
    if (step % 1 === 0) {
      const idx = step % chord.length;
      const note = root + 24 + chord[idx] + (step > 11 ? 12 : 0);
      this.arp(midi(note), when, st.tense ? 0.05 : 0.075);
    }

    // pad at the top of every bar
    if (step === 0) {
      const third = st.scale[2];
      const fifth = st.scale[4];
      this.pad([midi(root + 12), midi(root + 12 + third), midi(root + 12 + fifth)], when, 60 / st.bpm * 4);
    }
  }

  private get time(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  private kick(when: number, drive: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, when);
    osc.frequency.exponentialRampToValueAtTime(42, when + 0.16);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(0.55 + drive * 0.2, when + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.32);
    osc.connect(g).connect(this.musicBus!);
    osc.start(when);
    osc.stop(when + 0.35);
  }

  private snare(when: number, amp: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1900;
    f.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(amp, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.18);
    src.connect(f).connect(g).connect(this.musicBus!);
    src.start(when);
    src.stop(when + 0.2);
  }

  private hat(when: number, amp: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(amp, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.05);
    src.connect(f).connect(g).connect(this.musicBus!);
    src.start(when);
    src.stop(when + 0.06);
  }

  private bass(freq: number, when: number, amp: number, drive: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc2.type = 'square';
    osc.frequency.value = freq;
    osc2.frequency.value = freq * 0.5;
    f.type = 'lowpass';
    f.frequency.setValueAtTime(380 + drive * 500, when);
    f.frequency.exponentialRampToValueAtTime(180, when + 0.22);
    f.Q.value = 6;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(amp, when + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.25);
    osc.connect(f);
    osc2.connect(f);
    f.connect(g).connect(this.musicBus!);
    osc.start(when);
    osc2.start(when);
    osc.stop(when + 0.28);
    osc2.stop(when + 0.28);
  }

  private arp(freq: number, when: number, amp: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    f.type = 'lowpass';
    f.frequency.value = 5200;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(amp, when + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.12);
    osc.connect(f).connect(g).connect(this.musicBus!);
    osc.start(when);
    osc.stop(when + 0.14);
  }

  private pad(freqs: number[], when: number, dur: number): void {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1200;
    f.Q.value = 0.6;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(0.06, when + 0.6);
    g.gain.linearRampToValueAtTime(0.0001, when + dur);
    freqs.forEach((freq, i) => {
      for (const det of [-6, 6]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = freq;
        osc.detune.value = det + i;
        osc.connect(f);
        osc.start(when);
        osc.stop(when + dur + 0.1);
      }
    });
    f.connect(g).connect(this.musicBus!);
  }

  // ---- continuous voices -------------------------------------------------

  private buildEngine(): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    sub.type = 'square';
    filter.type = 'lowpass';
    filter.frequency.value = 600;
    filter.Q.value = 3;
    gain.gain.value = 0;
    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain).connect(this.sfxBus!);
    osc.start();
    sub.start();
    this.engine = { osc, sub, gain, filter };
  }

  private buildSkid(): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2600;
    filter.Q.value = 6;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.sfxBus!);
    src.start();
    this.skid = { src, gain, filter };
  }

  private buildSiren(): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 760;
    lfo.type = 'sine';
    lfo.frequency.value = 3.1;
    lfoGain.gain.value = 120;
    lfo.connect(lfoGain).connect(osc.frequency);
    gain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1800;
    osc.connect(filter).connect(gain).connect(this.sfxBus!);
    osc.start();
    lfo.start();
    this.siren = { osc, lfo, gain };
  }

  /** Called every frame with the live world. */
  update(state: {
    speed: number;
    vmax: number;
    throttle: number;
    drifting: boolean;
    nitro: boolean;
    copDistance: number;
    heat: number;
    paused: boolean;
  }, dt: number): void {
    if (!this.ctx || !this.engine || !this.skid || !this.siren) return;
    const t = this.ctx.currentTime;
    const rpm = clamp01(state.speed / Math.max(1, state.vmax));
    const idle = 0.16;
    this.engine.osc.frequency.setTargetAtTime(52 + rpm * 160 + (state.nitro ? 30 : 0), t, 0.05);
    this.engine.sub.frequency.setTargetAtTime(26 + rpm * 80, t, 0.05);
    this.engine.filter.frequency.setTargetAtTime(320 + rpm * 1500 + (state.nitro ? 700 : 0), t, 0.08);
    const vol = state.paused ? 0 : idle + rpm * 0.16 + (state.throttle > 0.1 ? 0.05 : 0);
    this.engine.gain.gain.setTargetAtTime(vol, t, 0.06);

    const skidVol = state.drifting && !state.paused ? 0.06 + clamp01(state.speed / 600) * 0.08 : 0;
    this.skid.gain.gain.setTargetAtTime(skidVol, t, 0.03);
    this.skid.filter.frequency.setTargetAtTime(2200 + rpm * 1800, t, 0.1);

    const near = clamp01(1 - state.copDistance / 900);
    const sirenVol = state.heat > 0 && !state.paused ? 0.02 + near * 0.055 : 0;
    this.siren.gain.gain.setTargetAtTime(sirenVol, t, 0.15);
    this.siren.lfo.frequency.setTargetAtTime(2.4 + state.heat * 0.45, t, 0.4);
    void dt;
    void damp;
  }

  crash(power: number): void {
    if (!this.ctx || !this.noise || !this.sfxOn) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(4200, t);
    f.frequency.exponentialRampToValueAtTime(500, t + 0.28);
    const g = ctx.createGain();
    const amp = clamp(0.12 + power * 0.35, 0.1, 0.7);
    g.gain.setValueAtTime(amp, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    src.connect(f).connect(g).connect(this.sfxBus!);
    src.start(t);
    src.stop(t + 0.45);

    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.frequency.setValueAtTime(120, t);
    osc.frequency.exponentialRampToValueAtTime(40, t + 0.25);
    og.gain.setValueAtTime(amp * 0.7, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    osc.connect(og).connect(this.sfxBus!);
    osc.start(t);
    osc.stop(t + 0.32);
  }

  whoosh(): void {
    if (!this.ctx || !this.noise || !this.sfxOn) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(600, t);
    f.frequency.exponentialRampToValueAtTime(3000, t + 0.22);
    f.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    src.connect(f).connect(g).connect(this.sfxBus!);
    src.start(t);
    src.stop(t + 0.3);
  }

  blip(freq = 660, amp = 0.12): void {
    if (!this.ctx || !this.sfxOn) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(amp, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    osc.connect(g).connect(this.sfxBus!);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  boost(): void {
    if (!this.ctx || !this.sfxOn) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(120, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.35);
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    osc.connect(g).connect(this.sfxBus!);
    osc.start(t);
    osc.stop(t + 0.42);
  }

  say(text: string, speaker: string): void {
    if (!this.voiceOn || typeof speechSynthesis === 'undefined') return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.02;
      u.pitch = speaker === 'VOLT' ? 1.15 : speaker === 'DISPATCH' ? 0.82 : speaker === 'MOTH' ? 0.72 : 1.0;
      u.volume = 0.75;
      u.lang = 'en-US';
      const voices = speechSynthesis.getVoices();
      const en = voices.find((v) => v.lang.startsWith('en'));
      if (en) u.voice = en;
      speechSynthesis.speak(u);
    } catch {
      /* voices are a bonus, never a dependency */
    }
  }

  suspend(): void {
    void this.ctx?.suspend();
  }

  resume(): void {
    void this.ctx?.resume();
  }
}

void Rng;
