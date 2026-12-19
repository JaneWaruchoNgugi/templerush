import { settingsStore } from '../engine/settings';

type Sfx = 'click' | 'leap' | 'land' | 'coin' | 'fail' | 'victory';

/**
 * Sound effects and music, synthesised with the Web Audio API (no audio files were supplied).
 * Audio starts on the first tap, as browsers require.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private nextNoteTime = 0;
  private noteIndex = 0;

  constructor() {
    settingsStore.subscribe(() => this.applySettings());
  }

  /** Call from a user gesture. */
  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.sfxGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain.connect(this.ctx.destination);
      this.musicGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    this.applySettings();
  }

  private applySettings(): void {
    const s = settingsStore.get();
    if (!this.ctx || !this.sfxGain || !this.musicGain) return;
    const t = this.ctx.currentTime;
    this.sfxGain.gain.setTargetAtTime(s.sound ? s.soundVolume : 0, t, 0.02);
    this.musicGain.gain.setTargetAtTime(s.music ? s.musicVolume * 0.32 : 0, t, 0.2);
    if (s.music && this.musicTimer === null) this.startMusic();
    if (!s.music && this.musicTimer !== null) this.stopMusic();
  }

  play(name: Sfx): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || !settingsStore.get().sound) return;
    const t = ctx.currentTime;
    switch (name) {
      case 'click':
        this.tone(880, t, 0.05, 'triangle', 0.25);
        break;
      case 'leap':
        this.sweep(220, 660, t, 0.28, 0.35);
        this.noise(t, 0.3, 1800, 0.18);
        break;
      case 'land':
        this.sweep(160, 70, t, 0.16, 0.5);
        this.noise(t, 0.12, 600, 0.25);
        break;
      case 'coin':
        [988, 1319, 1568, 1976].forEach((f, i) => this.tone(f, t + i * 0.07, 0.18, 'square', 0.12));
        break;
      case 'fail':
        this.sweep(440, 90, t, 0.9, 0.35);
        break;
      case 'victory':
        [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, t + i * 0.13, 0.25, 'triangle', 0.3));
        break;
    }
  }

  private tone(freq: number, t: number, dur: number, type: OscillatorType, vol: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfxGain!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private sweep(f0: number, f1: number, t: number, dur: number, vol: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfxGain!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(t: number, dur: number, cutoff: number, vol: number): void {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(this.sfxGain!);
    src.start(t);
  }

  // ------------------------------------------------------------------ music: a light jungle marimba loop
  private static readonly SCALE = [0, 2, 4, 7, 9, 12, 14, 16];
  private static readonly MELODY = [0, 2, 4, 2, 5, 4, 2, 1, 0, 2, 4, 6, 5, 4, 3, 2];
  private static readonly BASS = [0, 0, 5, 5, 3, 3, 4, 4];

  private startMusic(): void {
    if (!this.ctx) return;
    this.nextNoteTime = this.ctx.currentTime + 0.1;
    this.musicTimer = window.setInterval(() => this.schedule(), 100);
  }

  private stopMusic(): void {
    if (this.musicTimer !== null) window.clearInterval(this.musicTimer);
    this.musicTimer = null;
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicGain) return;
    const beat = 0.22;
    while (this.nextNoteTime < ctx.currentTime + 0.3) {
      const i = this.noteIndex++;
      const root = 392; // G4
      const m = AudioManager.MELODY[i % 16];
      this.marimba(root * 2 ** (AudioManager.SCALE[m] / 12), this.nextNoteTime, 0.5);
      if (i % 4 === 0) {
        const b = AudioManager.BASS[(i / 4) % 8];
        this.marimba((root / 4) * 2 ** (AudioManager.SCALE[b] / 12), this.nextNoteTime, 0.9, 0.7);
      }
      if (i % 2 === 1) this.shaker(this.nextNoteTime);
      this.nextNoteTime += beat;
    }
  }

  private marimba(freq: number, t: number, dur: number, vol = 0.45): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o2.type = 'sine';
    o.frequency.value = freq;
    o2.frequency.value = freq * 4;
    const g2 = ctx.createGain();
    g2.gain.value = 0.15;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    o2.connect(g2).connect(g);
    g.connect(this.musicGain!);
    o.start(t);
    o2.start(t);
    o.stop(t + dur);
    o2.stop(t + dur);
  }

  private shaker(t: number): void {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * 0.05);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 6000;
    const g = ctx.createGain();
    g.gain.value = 0.12;
    src.connect(f).connect(g).connect(this.musicGain!);
    src.start(t);
  }
}

export const audio = new AudioManager();
