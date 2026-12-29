import type { FlightEvent } from './engine/FlightEngine';
import { settings } from './engine/settings';

/** Every sound is synthesised, so there are no audio files to license. Starts on the first tap. */
export class Audio {
  private ctx: AudioContext | null = null;
  private fx!: GainNode;
  private band!: GainNode;
  private timer = 0;
  private flapTimer = 0;
  private next = 0;
  private step = 0;

  constructor() {
    settings.subscribe(() => this.apply());
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
  }

  unlock(): void {
    if (!this.ctx) {
      if (!window.AudioContext) return;
      this.ctx = new AudioContext();
      this.fx = this.ctx.createGain();
      this.band = this.ctx.createGain();
      this.fx.connect(this.ctx.destination);
      this.band.connect(this.ctx.destination);
      this.next = this.ctx.currentTime + 0.1;
      this.timer = window.setInterval(() => this.music(), 120);
      this.apply();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private apply(): void {
    if (!this.ctx) return;
    const s = settings.get();
    const t = this.ctx.currentTime;
    this.fx.gain.setTargetAtTime(s.sound ? s.volume : 0, t, 0.03);
    this.band.gain.setTargetAtTime(s.music ? s.volume * 0.35 : 0, t, 0.2);
  }

  on(e: FlightEvent): void {
    if (e.type !== 'cashout') window.clearInterval(this.flapTimer);
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    if (e.type === 'takeoff') {
      for (let i = 0; i < 6; i++) this.noise(t + i * 0.15, 0.13, 'bandpass', 1500 + i * 130, 0.35);
      this.honk(t + 0.1, 1);
      this.flapTimer = window.setInterval(() => this.ctx?.state === 'running' && this.noise(this.ctx.currentTime, 0.3, 'lowpass', 420, 0.22), 800);
    } else if (e.type === 'away') {
      this.honk(t, 1.05);
      this.honk(t + 0.28, 0.9);
      this.noise(t, 1.3, 'bandpass', 700, 0.25);
    } else if (e.type === 'cashout') {
      [784, 988, 1175, 1568].forEach((f, i) => this.pluck(f, t + i * 0.065, 0.45, 0.32, this.fx));
    } else if (e.type === 'boarding') {
      this.pluck(523, t + 0.8, 0.5, 0.15, this.fx);
    }
  }
  click(): void {
    if (this.ctx) this.pluck(660, this.ctx.currentTime, 0.09, 0.2, this.fx);
  }

  /** A goose-like double honk. */
  private honk(t: number, pitch: number): void {
    const c = this.ctx!;
    const o = c.createOscillator();
    const f = c.createBiquadFilter();
    const g = c.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(330 * pitch, t);
    o.frequency.linearRampToValueAtTime(410 * pitch, t + 0.05);
    o.frequency.linearRampToValueAtTime(285 * pitch, t + 0.2);
    f.type = 'bandpass';
    f.frequency.value = 1050 * pitch;
    f.Q.value = 3;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.4, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(f).connect(g).connect(this.fx);
    o.start(t);
    o.stop(t + 0.25);
  }

  private noise(t: number, dur: number, type: BiquadFilterType, freq: number, vol: number): void {
    const c = this.ctx!;
    const n = Math.floor(c.sampleRate * dur);
    const b = c.createBuffer(1, n, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / n);
    const s = c.createBufferSource();
    s.buffer = b;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = c.createGain();
    g.gain.value = vol;
    s.connect(f).connect(g).connect(this.fx);
    s.start(t);
  }

  private pluck(freq: number, t: number, dur: number, vol: number, out: GainNode): void {
    const c = this.ctx!;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(out);
    for (const [k, a] of [[1, 1], [2, 0.28], [5.4, 0.07]]) {
      const o = c.createOscillator();
      const og = c.createGain();
      o.frequency.value = freq * k;
      og.gain.value = a;
      o.connect(og).connect(g);
      o.start(t);
      o.stop(t + dur + 0.02);
    }
  }

  /** A slow pentatonic thumb-piano loop in 12/8. */
  private music(): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    if (this.next < c.currentTime) this.next = c.currentTime + 0.05;
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19];
    const tune = [4, -1, 5, 3, -1, 2, 4, -1, 3, 1, -1, 2, 5, -1, 7, 6, -1, 5, 3, -1, 4, 2, -1, 0];
    while (this.next < c.currentTime + 0.35) {
      const i = this.step++;
      const n = tune[i % 24];
      if (n >= 0) this.pluck(349.2 * 2 ** (scale[n] / 12), this.next, 0.9, 0.3, this.band);
      if (i % 6 === 0) this.pluck([87.3, 87.3, 116.5, 130.8][Math.floor(i / 6) % 4], this.next, 1.4, 0.6, this.band);
      this.next += 0.2;
    }
  }
}
