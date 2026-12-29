import { BOARDING_MS } from '../engine/config';
import type { FlightEngine, Phase } from '../engine/FlightEngine';
import { settings } from '../engine/settings';
import { SPRITES, type AnimName, type ImageName, type Images } from './assets';

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const TAU = Math.PI * 2;

/** Sky colours (top, middle, horizon) by climb, where climb = ln(multiplier). */
const SKY: [number, string, string, string][] = [
  [0, '#3d9cc0', '#a4dcd3', '#ffd09c'],
  [0.9, '#2a7fbb', '#7cc7e0', '#ffe2c0'],
  [1.8, '#1b4f97', '#4c90cf', '#ffc3a6'],
  [2.8, '#0f2450', '#1f4a80', '#e58580'],
  [4, '#050b1c', '#0c1d3c', '#1f4c6c'],
];
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function sky(climb: number): string[] {
  let i = 0;
  while (i < SKY.length - 2 && climb > SKY[i + 1][0]) i++;
  const [a, b] = [SKY[i], SKY[i + 1]];
  const t = clamp((climb - a[0]) / (b[0] - a[0]));
  return [1, 2, 3].map((k) => {
    const [p, q] = [rgb(a[k] as string), rgb(b[k] as string)];
    return `rgb(${p.map((v, j) => Math.round(mix(v, q[j], t))).join(',')})`;
  });
}

interface Particle {
  kind: 'feather' | 'coin' | 'drop' | 'ring';
  x: number; y: number; vx: number; vy: number; rot: number; vr: number; size: number; age: number; life: number; variant: number;
}
interface Wing { x: number; y: number; s: number; seed: number; leaving: number }

const STARS = Array.from({ length: 170 }, (_, i) => {
  const r = (n: number) => (Math.sin(i * 127.1 + n * 311.7) * 43758.5453) % 1;
  return { x: Math.abs(r(1)), y: Math.abs(r(2)), s: 0.5 + Math.abs(r(3)) ** 3 * 1.7, p: Math.abs(r(4)) * TAU };
});
const CLOUDS = Array.from({ length: 9 }, (_, i) => ({
  img: `cloud${(i % 3) + 1}` as ImageName, x: (i * 0.377) % 1, y: (i * 0.618) % 1, z: 0.35 + ((i * 0.43) % 1) * 0.75,
}));

/** Paints the whole flight on a canvas. It only reads the engine, so it can never affect a result. */
export class FlightScene {
  private ctx: CanvasRenderingContext2D;
  private raf = 0;
  private last = 0;
  private t = 0;
  private W = 1;
  private H = 1;
  private parts: Particle[] = [];
  private flock: Wing[] = [];
  private drift = 0;
  private hero = { x: 0, y: 0, u: 60 };
  private awayFrom = { x: 0, y: 0, climb: 0 };
  private climb = 0;
  private off: () => void;
  private ro: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement, private img: Images, private engine: FlightEngine) {
    this.ctx = canvas.getContext('2d')!;
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
    this.off = engine.on((e) => {
      if (e.type === 'takeoff') {
        this.flock = Array.from({ length: 7 }, (_, i) => ({ x: -(0.34 + 0.13 * Math.ceil((i + 1) / 2)), y: (i % 2 ? 1 : -1) * 0.075 * Math.ceil((i + 1) / 2) - 0.06, s: 0.9 - i * 0.05, seed: i * 1.7, leaving: 0 }));
        if (!settings.get().calm) this.splash(this.hero.x, this.groundY(), 16);
      } else if (e.type === 'away') {
        this.awayFrom = { ...this.hero, climb: this.climb };
        this.burst('feather', 14, this.hero.x, this.hero.y);
      } else if (e.type === 'cashout') {
        this.burst('coin', 16, this.hero.x, this.hero.y);
        this.burst('feather', 4, this.hero.x, this.hero.y);
      } else if (e.type === 'flockcash') {
        const f = this.engine.store.get().flock;
        const keep = Math.ceil((7 * f.filter((p) => !p.out).length) / f.length);
        this.flock.forEach((w, i) => i >= keep && !w.leaving && (w.leaving = 0.001));
      }
    });
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.off();
  }

  private resize(): void {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = Math.max(1, r.width);
    this.H = Math.max(1, r.height);
    this.canvas.width = Math.round(this.W * dpr);
    this.canvas.height = Math.round(this.H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private frame = (now: number) => {
    const dt = Math.min(0.05, (now - this.last) / 1000 || 0);
    this.last = now;
    this.t += dt;
    this.engine.tick();
    this.draw(dt);
    this.raf = requestAnimationFrame(this.frame);
  };

  private groundY(): number {
    return this.H * 0.86;
  }

  // ------------------------------------------------------------------ drawing
  private draw(dt: number): void {
    const { ctx, W, H } = this;
    const phase = this.engine.store.get().phase;
    const ms = this.engine.elapsed();
    const calm = settings.get().calm;
    if (phase === 'flying') this.climb = (ms / 1000) * 0.1;
    else if (phase === 'boarding') this.climb = 0;
    else this.climb = this.awayFrom.climb + smooth(0, 3, ms / 1000) * 0.12;
    const c = this.climb;
    this.drift += dt * (phase === 'boarding' ? 0.008 : mix(0.05, 0.2, smooth(0.05, 1.4, c)));

    const [top, mid, low] = sky(c);
    const g = ctx.createLinearGradient(0, 0, 0, H * mix(0.62, 1, smooth(0, 1, c)));
    g.addColorStop(0, top);
    g.addColorStop(0.55, mid);
    g.addColorStop(1, low);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    this.stars(c);
    this.sun(c);
    this.clouds(c, 0, 0.72);
    this.mountain(c);
    this.lake(c, phase, calm);
    this.clouds(c, 0.72, 2);
    this.cloudSea(c);
    if (phase === 'flying' && c > 0.25 && !calm) this.wind(c);
    this.hero.u = clamp(H * 0.178, 40, W * 0.17);
    if (phase === 'flying') this.drawFlock(ms, dt);
    this.bird(phase, ms, calm);
    this.particles(dt, calm);
    if (phase === 'away') this.mist(smooth(2600, 3500, ms));
    else if (phase === 'boarding' && this.engine.store.get().results.length) this.mist(1 - smooth(0, 700, ms));
  }

  private stars(c: number): void {
    const a = smooth(1.9, 3.2, c);
    if (!a) return;
    const { ctx, W, H } = this;
    ctx.fillStyle = '#fff';
    for (const s of STARS) {
      const x = (((s.x - this.drift * 0.03) % 1) + 1) % 1;
      ctx.globalAlpha = a * (0.55 + 0.45 * Math.sin(this.t * 1.6 + s.p)) * (1 - s.y * 0.6);
      ctx.beginPath();
      ctx.arc(x * W, s.y * H, s.s, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const m = smooth(2.3, 3.4, c);
    if (m) {
      const d = Math.min(W, H) * 0.26;
      const x = W * 0.88 - c * 6;
      const y = mix(H * 1.05, H * 0.44, m);
      const halo = ctx.createRadialGradient(x, y, d * 0.3, x, y, d * 1.5);
      halo.addColorStop(0, 'rgba(255,240,214,.32)');
      halo.addColorStop(1, 'rgba(255,240,214,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(x - d * 1.5, y - d * 1.5, d * 3, d * 3);
      ctx.drawImage(this.img.moon, x - d / 2, y - d / 2, d, d);
    }
  }

  private sun(c: number): void {
    const { ctx, W, H } = this;
    const a = 1 - smooth(1.7, 2.9, c);
    if (!a) return;
    const x = W * 0.86;
    const y = H * mix(0.33, 0.62, smooth(0.2, 2.6, c));
    const r = Math.max(W, H) * 0.42;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,250,226,.95)');
    g.addColorStop(0.09, 'rgba(255,232,170,.8)');
    g.addColorStop(0.3, 'rgba(255,205,130,.28)');
    g.addColorStop(1, 'rgba(255,190,120,0)');
    ctx.globalAlpha = a;
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }

  private mountain(c: number): void {
    const show = smooth(0.42, 0.95, c);
    if (!show || c > 2.7) return;
    const { ctx, W, H } = this;
    const w = Math.max(W * 0.8, H * 1.3);
    const h = w / 2;
    const y = mix(H * 1.05, H * 0.44, show) + smooth(1.1, 2.7, c) * H * 0.75;
    ctx.drawImage(this.img.peak, W * 0.56 - w / 2 - (c - 0.7) * W * 0.12, y, w, h);
  }

  private lake(c: number, phase: Phase, calm: boolean): void {
    const { ctx, W, H, img } = this;
    const sink = smooth(0.02, 0.85, c);
    if (sink >= 1) return;
    const iw = img.lake.naturalWidth;
    const ih = img.lake.naturalHeight;
    const k = Math.max((W * 1.04) / iw, (H * 1.0) / ih) * (1 + 0.05 * sink);
    const w = iw * k;
    const h = ih * k;
    const x = (W - w) / 2 - sink * W * 0.03;
    const y = H - h + sink * h * 1.05;
    const shore = 0.545;
    ctx.drawImage(img.lake, 0, 0, iw, ih * shore, x, y, w, h * shore + 0.6);
    // the water, in strips that sway more the nearer they are
    const strips = calm ? 1 : 46;
    for (let i = 0; i < strips; i++) {
      const a = shore + ((1 - shore) * i) / strips;
      const near = i / strips;
      const dx = calm ? 0 : Math.sin(this.t * 1.7 - i * 0.85) * near * near * 2.4 + Math.sin(this.t * 0.9 + i * 0.4) * near * 1.2;
      ctx.drawImage(img.lake, 0, ih * a, iw, (ih * (1 - shore)) / strips, x + dx, y + h * a, w, (h * (1 - shore)) / strips + 0.7);
    }
    if (sink > 0.9) return;
    // a few feeding birds that move
    const f = phase === 'boarding' ? 1 : 1 - smooth(0.05, 0.4, c);
    [[0.60, 0.66, 0.5, 1], [0.71, 0.70, 0.62, -1], [0.93, 0.665, 0.52, -1], [0.09, 0.655, 0.46, 1], [0.8, 0.645, 0.4, 1]].forEach(([fx, fy, s, dir], i) => {
      const px = W * fx;
      const py = y + h * fy;
      const u = this.H * 0.105 * s;
      ctx.globalAlpha = f;
      this.sprite('wader', this.t + i * 1.3, px, py - 1.36 * u, u, { flip: dir < 0 });
      ctx.globalAlpha = f * 0.22;
      this.sprite('wader', this.t + i * 1.3, px, py + 1.36 * u, u, { flip: dir < 0, mirror: true });
      ctx.globalAlpha = 1;
    });
  }

  private clouds(c: number, zMin: number, zMax: number): void {
    const { ctx, W, H } = this;
    const fade = mix(0.75, 1, smooth(0, 0.5, c)) * (1 - smooth(2.4, 3.3, c));
    if (!fade) return;
    const rise = c * 1.15;
    for (const k of CLOUDS) {
      if (k.z < zMin || k.z >= zMax) continue;
      const im = this.img[k.img];
      const w = Math.max(W, H * 1.2) * 0.30 * k.z * k.z + 60;
      const h = (w * im.naturalHeight) / im.naturalWidth;
      const span = W + w;
      const x = ((((k.x - this.drift * k.z * 0.55) % 1) + 1) % 1) * span - w;
      // near the lake only the high clouds are in view; the rest stream down past the bird
      const cycle = 1.5;
      let y = ((k.y * cycle + rise * k.z) % cycle) - 0.35;
      if (c < 0.25 && y > 0.12) {
        if (k.z >= 0.72) continue;
        y = 0.02 + (y % 0.16);
      }
      ctx.globalAlpha = fade * (k.z >= 0.72 ? smooth(0.25, 0.55, c) * 0.95 : 0.9);
      ctx.drawImage(im, x, y * H, w, h);
    }
    ctx.globalAlpha = 1;
  }

  private cloudSea(c: number): void {
    const show = smooth(0.38, 0.8, c) * (1 - smooth(2.1, 3.1, c));
    if (!show) return;
    const { ctx, W, H, img } = this;
    const im = img.cloud4;
    for (const [z, y, a] of [[0.7, 0.70, 0.8], [1.05, 0.80, 1]]) {
      const w = Math.max(W, H * 1.4) * 1.15 * z;
      const h = (w * im.naturalHeight) / im.naturalWidth;
      const step = w * 0.80;
      let x = -((this.drift * 0.45 * z * W) % step) - w * 0.2;
      ctx.globalAlpha = a;
      for (; x < W; x += step) ctx.drawImage(im, x, mix(H * 1.05, H * y, show), w, h);
    }
    ctx.globalAlpha = 1;
  }

  private wind(c: number): void {
    const { ctx, W, H } = this;
    ctx.strokeStyle = '#fff';
    ctx.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const speed = 0.5 + (i % 4) * 0.22 + c * 0.12;
      const p = (this.t * speed + i * 0.37) % 1.4;
      const y = ((i * 0.293 + Math.floor((this.t * speed + i * 0.37) / 1.4) * 0.41) % 1) * H;
      const len = W * (0.08 + (i % 3) * 0.05);
      ctx.globalAlpha = 0.20 * smooth(0.25, 0.8, c) * Math.sin((p / 1.4) * Math.PI);
      ctx.lineWidth = 1 + (i % 3) * 0.6;
      ctx.beginPath();
      ctx.moveTo(W * (1.2 - p), y);
      ctx.lineTo(W * (1.2 - p) + len, y + len * 0.06);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /** Draws an animation frame with the bird's body centre at (x, y); u = pixels per model unit. */
  private sprite(name: AnimName, time: number, x: number, y: number, u: number, o: { rot?: number; flip?: boolean; mirror?: boolean; frame?: number } = {}): void {
    const s = SPRITES[name];
    const i = (o.frame ?? Math.floor(time * s.fps)) % s.n;
    const k = u / s.ppu;
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    if (o.rot) ctx.rotate(o.rot);
    ctx.scale(o.flip ? -k : k, o.mirror ? -k : k);
    ctx.drawImage(this.img[name], (i % s.cols) * s.w, Math.floor(i / s.cols) * s.h, s.w, s.h, -s.ox, -s.oy, s.w, s.h);
    ctx.restore();
  }

  private bird(phase: Phase, ms: number, calm: boolean): void {
    const { ctx, W, H, hero } = this;
    const u = hero.u;
    const homeX = W * 0.27;
    const standY = this.groundY() - 1.36 * u;
    const s = ms / 1000;

    if (phase === 'boarding') {
      const landing = calm ? 1 : clamp(s / 1.25);
      const left = BOARDING_MS / 1000 - s;
      if (landing < 1) {
        const e = 1 - (1 - landing) ** 2.2;
        hero.x = mix(-W * 0.25, homeX, e);
        hero.y = mix(H * 0.12, standY, e);
        const touch = Math.floor((s - 0.65) * SPRITES.land.fps);
        const rot = 0.24 * (1 - smooth(0.2, 0.9, landing));
        this.reflect(hero.x, u, 0.18 * landing);
        if (touch < 0) this.sprite('glide', s, hero.x, hero.y, u, { rot });
        else this.sprite('land', 0, hero.x, hero.y, u, { rot, frame: Math.min(touch, SPRITES.land.n - 1) });
        return;
      }
      if (s < 1.3 && s > 1.2 && this.parts.length < 10 && !calm) this.splash(homeX, this.groundY(), 8);
      hero.x = homeX;
      hero.y = standY;
      this.reflect(hero.x, u, 0.2);
      this.ripples(hero.x);
      const n = SPRITES.ready.n;
      if (left < 1.1 && left > 0) this.sprite('ready', 0, hero.x, hero.y, u, { frame: Math.min(n - 1, Math.floor((1 - left / 1.1) * n)) });
      else this.sprite('idle', s, hero.x, hero.y, u);
      return;
    }

    if (phase === 'flying') {
      const runFor = 1.2; // two strides
      const liftFor = SPRITES.lift.n / SPRITES.lift.fps;
      const up = smooth(runFor * 0.85, runFor + 2.2, s);
      const bob = calm ? 0 : Math.sin(s * 1.3) * H * 0.018 * up;
      hero.x = mix(homeX, W * 0.47, smooth(0, 3.2, s)) + (calm ? 0 : Math.sin(s * 0.7) * W * 0.012 * up);
      hero.y = mix(standY, H * 0.635, up) + bob;
      const tilt = -0.20 * smooth(0.8, 1.6, s) * (1 - 0.45 * smooth(3, 6, s)) + Math.cos(s * 1.3) * 0.02 * up;
      if (s < runFor && !calm && Math.random() < 0.5) this.splash(hero.x - u * 0.2 + Math.random() * u * 0.5, this.groundY(), 2);
      if (up < 0.6) this.reflect(hero.x, u, 0.18 * (1 - up / 0.6), s < runFor ? 'run' : 'fly', s);
      // flap hard at first, then now and then set the wings and glide
      const beat = s % 7;
      const glide = s > 5 ? smooth(4.6, 4.9, beat) * (1 - smooth(6.1, 6.4, beat)) : 0;
      if (s < runFor) this.sprite('run', s, hero.x, hero.y, u, { rot: tilt });
      else if (s < runFor + liftFor) this.sprite('lift', s - runFor, hero.x, hero.y, u, { rot: tilt });
      else {
        // `fly` picks up the wingbeat where `lift` leaves it
        if (glide < 0.99) this.sprite('fly', s - runFor, hero.x, hero.y, u, { rot: tilt });
        ctx.globalAlpha = glide;
        if (glide > 0.01) this.sprite('glide', s, hero.x, hero.y, u, { rot: tilt });
        ctx.globalAlpha = 1;
      }
      return;
    }

    // away: banks off into the distance
    const p = s / 1.7;
    if (p >= 1) return;
    const e = p * p;
    const x = mix(this.awayFrom.x, W * 1.02, e * 0.9 + p * 0.1);
    const y = mix(this.awayFrom.y, -H * 0.12, e * 0.75 + p * 0.25);
    ctx.globalAlpha = 1 - smooth(0.85, 1, p);
    this.sprite('away', s, x, y, u * mix(1, 0.2, p ** 0.8), { rot: -0.25 });
    ctx.globalAlpha = 1;
  }

  private reflect(x: number, u: number, a: number, name: AnimName = 'idle', time = 0): void {
    this.ctx.globalAlpha = a;
    this.sprite(name, time, x, this.groundY() + 1.36 * u, u, { mirror: true });
    this.ctx.globalAlpha = 1;
  }

  private ripples(x: number): void {
    const { ctx } = this;
    ctx.strokeStyle = '#fff';
    for (let i = 0; i < 3; i++) {
      const p = (this.t * 0.35 + i / 3) % 1;
      ctx.globalAlpha = 0.35 * (1 - p);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(x, this.groundY(), 8 + p * this.hero.u * 0.9, 2 + p * this.hero.u * 0.17, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private drawFlock(ms: number, dt: number): void {
    const { W, H, hero, ctx } = this;
    const join = smooth(1.2, 4.2, ms / 1000);
    if (!join) return;
    for (const f of this.flock) {
      if (f.leaving) f.leaving += dt;
      const l = f.leaving;
      if (l > 2.4) continue;
      const x = hero.x + f.x * Math.max(W, H * 1.1) * 0.62 - (1 - join) * W * 0.6 + Math.sin(this.t + f.seed) * 4 - l * l * W * 0.10;
      const y = hero.y + f.y * H * 1.5 + (1 - join) * H * 0.3 + Math.cos(this.t * 1.3 + f.seed) * 4 + l * l * H * 0.16;
      ctx.globalAlpha = 1 - smooth(1.6, 2.4, l);
      this.sprite('flock', this.t + f.seed, x, y, hero.u * 0.30 * f.s, { rot: l ? 0.35 : -0.08 });
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ particles
  private burst(kind: 'feather' | 'coin', n: number, x: number, y: number): void {
    if (settings.get().calm) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const v = (kind === 'coin' ? 150 : 90) * (0.4 + Math.random());
      this.parts.push({ kind, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (kind === 'coin' ? 170 : 30), rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 5, size: kind === 'coin' ? 22 + Math.random() * 10 : 24 + Math.random() * 20, age: 0, life: 1.4 + Math.random() * (kind === 'coin' ? 0.5 : 1.6), variant: Math.floor(Math.random() * 3) });
    }
  }
  private splash(x: number, y: number, n: number): void {
    for (let i = 0; i < n; i++)
      this.parts.push({ kind: 'drop', x: x + (Math.random() - 0.5) * 20, y, vx: -40 + (Math.random() - 0.6) * 150, vy: -60 - Math.random() * 170, rot: 0, vr: 0, size: 1.4 + Math.random() * 2.8, age: 0, life: 0.75, variant: 0 });
    this.parts.push({ kind: 'ring', x, y, vx: -60, vy: 0, rot: 0, vr: 0, size: 10, age: 0, life: 0.8, variant: 0 });
  }

  private particles(dt: number, calm: boolean): void {
    const { ctx, img } = this;
    if (calm) this.parts.length = 0;
    this.parts = this.parts.filter((p) => (p.age += dt) < p.life);
    for (const p of this.parts) {
      const g = p.kind === 'coin' ? 520 : p.kind === 'drop' ? 620 : 0;
      p.vy += g * dt;
      if (p.kind === 'feather') {
        p.vx *= 1 - 1.4 * dt;
        p.vy = mix(p.vy, 46 + Math.sin(p.age * 5 + p.rot) * 24, 1.6 * dt);
        p.vx += Math.cos(p.age * 4 + p.variant) * 70 * dt - 40 * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      const q = p.age / p.life;
      ctx.globalAlpha = 1 - smooth(0.65, 1, q);
      if (p.kind === 'drop') {
        ctx.fillStyle = '#eafaf6';
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.size * 0.8, p.size, 0, 0, TAU);
        ctx.fill();
      } else if (p.kind === 'ring') {
        ctx.strokeStyle = '#fff';
        ctx.globalAlpha = 0.5 * (1 - q);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, 6 + q * 46, 2 + q * 9, 0, 0, TAU);
        ctx.stroke();
      } else {
        ctx.save();
        ctx.translate(p.x, p.y);
        if (p.kind === 'coin') {
          const f = Math.floor(p.age * 16 + p.variant * 3) % 10;
          ctx.drawImage(img.coin, (f % 5) * 96, Math.floor(f / 5) * 96, 96, 96, -p.size / 2, -p.size / 2, p.size, p.size);
        } else {
          ctx.rotate(p.rot);
          ctx.scale(1, 0.55 + 0.45 * Math.cos(p.age * 4 + p.variant));
          ctx.drawImage(img.feather, p.variant * 120, 0, 120, 120, -p.size / 2, -p.size / 2, p.size, p.size);
        }
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }

  /** A soft bank of mist hides the jump back down to the lake. */
  private mist(a: number): void {
    if (!a) return;
    const { ctx, W, H } = this;
    ctx.globalAlpha = a;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#d8eeea');
    g.addColorStop(1, '#ffe3c4');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
  }
}
