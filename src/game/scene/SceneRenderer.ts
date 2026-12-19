import { ExplorerAnimator, type LoadedAnimation, type SpriteManifest } from '../ExplorerAnimator';
import { audio } from '../audio/AudioManager';
import { STEPS, formatMultiplier, multiplierAt } from '../engine/config';
import type { Presenter } from '../engine/GameEngine';
import { settingsStore } from '../engine/settings';

const BASE = '/assets/game/';

/** Design width of the game frame. Height follows the screen's shape (901 on the reference). */
export const DESIGN_W = 830;
/** Tallest height/width ratio drawn at full design width. */
const MAX_ASPECT = 1.4;

const SKY: [number, number[]][] = [[0, [47, 134, 216]], [0.55, [111, 183, 238]], [1, [201, 231, 247]]];

/** The sky gradient's colour at fraction t of its height, as "r,g,b". */
function skyColour(t: number): string {
  const f = Math.min(1, Math.max(0, t));
  let i = 0;
  while (i < SKY.length - 2 && f > SKY[i + 1][0]) i++;
  const [a, ca] = SKY[i];
  const [b, cb] = SKY[i + 1];
  const k = (f - a) / (b - a);
  return ca.map((v, j) => Math.round(v + (cb[j] - v) * k)).join(',');
}

interface Sheet {
  img: HTMLImageElement;
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  frameDuration: number;
}
interface Tile {
  img: HTMLImageElement;
  width: number;
  height: number;
  surface: number;
}
interface EnvManifest {
  waterfall: { image: string; frameWidth: number; frameHeight: number; frameCount: number; frameDuration: number };
  bird: { image: string; frameWidth: number; frameHeight: number; frameCount: number; frameDuration: number };
  platforms: Record<string, { image: string; width: number; height: number; surface: number }>;
}

/** Platform tile for each step: 0 is the start, 15 the crown. */
const STEP_TILES = [
  'gold_rune', 'plain_2', 'plain_1', 'leafy', 'rune_square', 'plain_3', 'crystal', 'treasure_chest',
  'plain_4', 'torches', 'carved_face', 'gold_circle', 'star', 'plain_2', 'finish_flag', 'crown',
];
const LAYERS = ['mountains', 'floating_islands', 'temple_ruins', 'jungle_trees'] as const;

const SPACING = 240; //    world units between platforms
const SCREEN_X = 108; //   where the current platform sits on screen
const PLATFORM_W = 182; // drawn width of a platform
const CHAR_SCALE = 1.32;

interface Coin { x: number; y: number; vx: number; vy: number; spin: number; life: number; size: number }
interface Bird { x: number; y: number; speed: number; scale: number; t: number }

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${src}`));
    img.src = src;
  });
}

/** Canvas scene: parallax jungle, waterfalls, birds, platforms and the explorer. Implements the engine's Presenter. */
export class SceneRenderer implements Presenter {
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private scale = 1;
  private H = 901;
  private W = DESIGN_W;
  private hudScale = 1;
  private raf = 0;
  private last = 0;
  private ready = false;

  private explorer!: ExplorerAnimator;
  private layers: Record<string, HTMLImageElement> = {};
  private waterfall!: Sheet;
  private bird!: Sheet;
  private tiles: Tile[] = [];

  // world state
  private camX = 0;
  private camTarget = 0;
  /** 0..1 fade for the explorer after she reappears on the start platform. */
  private fadeIn = 1;
  private charX = 0;
  private charY = 0;
  private step = 0;
  private time = 0;
  private coins: Coin[] = [];
  private birds: Bird[] = [];
  private nextBird = 2500;
  private hidden = false;

  private arc: { t: number; dur: number; x0: number; y0: number; x1: number; y1: number; h: number; success: boolean; done: () => void } | null = null;
  private fall: { vy: number; vx: number; done: () => void } | null = null;
  private pendingJump: (() => void) | null = null;
  private waitLanding: (() => void) | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
  }

  async load(): Promise<void> {
    const [manifest, env] = await Promise.all([
      fetch(BASE + 'character/explorer_sprites.json').then((r) => r.json() as Promise<SpriteManifest>),
      fetch(BASE + 'environment/environment.json').then((r) => r.json() as Promise<EnvManifest>),
    ]);
    const anims: LoadedAnimation[] = await Promise.all(
      Object.values(manifest.animations).map(async (meta) => ({ meta, image: await loadImage(BASE + 'character/' + meta.image) })),
    );
    this.explorer = new ExplorerAnimator(anims, { finalStage: STEPS, idleVariation: false });
    this.explorer.play('IDLE');

    const layerImgs = await Promise.all(LAYERS.map((l) => loadImage(`${BASE}environment/layer_${l}.png`)));
    LAYERS.forEach((l, i) => (this.layers[l] = layerImgs[i]));
    const [wf, bd] = await Promise.all([loadImage(BASE + 'environment/' + env.waterfall.image), loadImage(BASE + 'environment/' + env.bird.image)]);
    this.waterfall = { img: wf, ...env.waterfall };
    this.bird = { img: bd, ...env.bird };
    const names = [...new Set(STEP_TILES)];
    const imgs = await Promise.all(names.map((n) => loadImage(BASE + 'environment/' + env.platforms[n].image)));
    const byName = new Map(names.map((n, i) => [n, imgs[i]]));
    this.tiles = STEP_TILES.map((n) => ({ img: byName.get(n)!, ...env.platforms[n] }));

    this.placeAt(0);
    this.ready = true;
  }

  start(): void {
    this.last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(50, now - this.last);
      this.last = now;
      if (!this.hidden) {
        this.update(dt);
        this.draw();
      }
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    document.removeEventListener('visibilitychange', this.onVisibility);
  }

  private onVisibility = () => {
    this.hidden = document.hidden;
    this.last = performance.now();
  };

  /** Match the canvas to its box. Call on resize. */
  resize(cssW: number, cssH: number): void {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
    // Wide or square boxes fit the 830-unit design width. Tall phone screens fit a
    // 1162-unit height instead, so the scene fills the screen and shows fewer platforms.
    const tall = cssH / cssW > MAX_ASPECT;
    const pxPerUnit = tall ? cssH / (DESIGN_W * MAX_ASPECT) : cssW / DESIGN_W;
    this.scale = pxPerUnit * this.dpr;
    this.W = cssW / pxPerUnit;
    this.H = cssH / pxPerUnit;
    // the HUD is sized by width, so keep the platforms the same distance above it
    this.hudScale = cssW / DESIGN_W / pxPerUnit;
    if (this.ready) this.placeAt(this.step, true);
  }

  // ------------------------------------------------------------------ layout helpers

  /** Height of the platform row: tied to the bottom of the frame so the UI never covers it. */
  private get baseY(): number {
    return this.H - 231 * this.hudScale - 164;
  }
  private platformX(k: number): number {
    return k * SPACING + PLATFORM_W / 2;
  }
  private platformTop(k: number): number {
    if (k === 0) return this.baseY + 8;
    return this.baseY - 8 - 22 * Math.sin(k * 1.9) - 6 * Math.cos(k * 3.1);
  }
  /** Where the explorer's feet stand on platform k. */
  private standPoint(k: number): { x: number; y: number } {
    const t = this.tiles[k];
    const drawH = (PLATFORM_W / t.width) * t.height;
    return { x: this.platformX(k) - 12, y: this.platformTop(k) + drawH * (t.surface + 0.07) };
  }
  private placeAt(k: number, keepCamera = false): void {
    this.step = k;
    const p = this.standPoint(k);
    this.charX = p.x;
    this.charY = p.y;
    this.camTarget = this.platformX(k) - SCREEN_X;
    if (!keepCamera) this.camX = this.camTarget;
  }
  private get speed(): number {
    const s = settingsStore.get();
    return s.fastLeaps ? 1.7 : 1;
  }
  private get reduced(): boolean {
    return settingsStore.get().animations === 'reduced';
  }

  // ------------------------------------------------------------------ Presenter

  async startRound(): Promise<void> {
    await this.until(() => this.ready);
    this.coins = [];
    if (this.step !== 0 || this.explorer.state !== 'IDLE') {
      this.placeAt(0, true); // camera glides back to the start
      this.explorer.reset();
      await this.wait(this.reduced ? 150 : 450);
    }
  }

  leap(toStep: number, success: boolean): Promise<void> {
    return new Promise((resolve) => {
      // from a celebration the flow table has no direct path, so start the leap explicitly
      if (!this.explorer.leap()) this.explorer.play('PREPARE_JUMP', true);
      audio.play('click');
      const from = this.standPoint(toStep - 1);
      const to = this.standPoint(toStep);
      // a failed leap falls short: it ends below the gap between the platforms
      const x1 = success ? to.x : from.x + (to.x - from.x) * 0.66;
      const y1 = success ? to.y : Math.max(from.y, to.y) + 70;
      this.pendingJump = () => {
        audio.play('leap');
        this.arc = {
          t: 0, dur: 820, x0: from.x, y0: from.y, x1, y1, h: success ? 150 : 120, success,
          done: () => {
            if (success) {
              this.step = toStep;
              this.explorer.resolveLeap('success');
              audio.play('land');
              this.vibrate(25);
              this.waitLanding = resolve;
            } else {
              this.explorer.resolveLeap('fail');
              audio.play('fail');
              this.vibrate([40, 60, 40]);
              this.fall = {
                vy: 0.25,
                vx: 0.08,
                done: () => {
                  // back to the starting platform, standing idle, ready for a new round
                  this.placeAt(0, true);
                  this.explorer.reset();
                  this.fadeIn = 0;
                  resolve();
                },
              };
            }
          },
        };
      };
    });
  }

  async cashOut(_step: number, _payout: number): Promise<void> {
    this.explorer.play('CASHOUT_CELEBRATION', true);
    audio.play('coin');
    this.burstCoins(this.reduced ? 10 : 28);
    await this.wait(950);
  }

  async victory(_payout: number): Promise<void> {
    this.explorer.play('VICTORY', true);
    audio.play('victory');
    this.burstCoins(this.reduced ? 16 : 50);
    await this.wait(2200);
  }

  // ------------------------------------------------------------------ update

  private update(dt: number): void {
    if (!this.ready) return;
    const sp = this.speed;
    this.time += dt;
    const prevState = this.explorer.state;
    this.explorer.update(dt * sp);
    const st = this.explorer.state;

    if (this.pendingJump && prevState !== 'JUMP' && st === 'JUMP') {
      this.pendingJump();
      this.pendingJump = null;
    }
    if (this.arc) {
      const a = this.arc;
      a.t = Math.min(1, a.t + (dt * sp) / a.dur);
      const e = a.t;
      this.charX = a.x0 + (a.x1 - a.x0) * e;
      this.charY = a.y0 + (a.y1 - a.y0) * e - a.h * 4 * e * (1 - e);
      if (a.t >= 1) {
        this.arc = null;
        a.done();
      }
    }
    if (this.waitLanding && st !== 'LANDING') {
      const r = this.waitLanding;
      this.waitLanding = null;
      r();
    }
    if (this.fall) {
      const f = this.fall;
      f.vy += 0.0016 * dt * sp;
      this.charY += f.vy * dt * sp;
      this.charX += f.vx * dt * sp;
      if (this.charY > this.H + 260) {
        this.fall = null;
        f.done();
      }
    }
    // camera follows the explorer, but not down a fall
    if (!this.fall) this.camTarget = Math.max(0, this.charX + 12 - SCREEN_X);
    const k = 1 - Math.pow(0.004, dt / 1000);
    this.camX += (this.camTarget - this.camX) * k;

    // coins
    for (const c of this.coins) {
      c.vy += 0.0011 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.spin += dt * 0.012;
      c.life -= dt;
    }
    this.coins = this.coins.filter((c) => c.life > 0);

    // birds
    if (!this.reduced) {
      this.nextBird -= dt;
      if (this.nextBird <= 0) {
        this.nextBird = 7000 + Math.random() * 9000;
        const n = 1 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) {
          this.birds.push({ x: -80 - i * 70, y: this.baseY - 300 + Math.random() * 120 + i * 18, speed: 0.11 + Math.random() * 0.04, scale: 0.22 + Math.random() * 0.08, t: i * 130 });
        }
      }
    }
    for (const b of this.birds) {
      b.x += b.speed * dt;
      b.t += dt;
      b.y += Math.sin(b.t / 400) * 0.05 * dt * 0.1;
    }
    this.birds = this.birds.filter((b) => b.x < this.W + 120);
  }

  // ------------------------------------------------------------------ draw

  private draw(): void {
    const { ctx } = this;
    const W = this.W;
    const H = this.H;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    ctx.imageSmoothingQuality = 'high';

    // sky
    const g = ctx.createLinearGradient(0, 0, 0, this.baseY);
    for (const [at, c] of SKY) g.addColorStop(at, `rgb(${c.join(',')})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    if (!this.ready) return;

    const cam = this.camX;
    const by = this.baseY;
    // tall phone screens have extra sky: grow the mountains to fill it
    const extra = Math.max(0, by - 506);
    const ms = 1.2 * (1 + extra / 300);
    const mTop = by - 74 - 213 * ms;
    this.layer('mountains', 0.06, ms, mTop, 0, 300);
    // blend the strip's top edge into the sky
    const sky = skyColour(mTop / by);
    const fade = ctx.createLinearGradient(0, mTop - 2, 0, mTop + 60);
    fade.addColorStop(0, `rgba(${sky},1)`);
    fade.addColorStop(1, `rgba(${sky},0)`);
    ctx.fillStyle = fade;
    ctx.fillRect(0, mTop - 2, W, 62);
    this.layer('floating_islands', 0.14, 1.1, by - 300, Math.sin(this.time / 2600) * (this.reduced ? 0 : 4), 200);
    // the golden pyramid (centre of the strip) starts centre-right, as in the reference
    this.layer('temple_ruins', 0.28, 1.3, by - 255, 0, 1672 * 0.5 * 1.3 - 600);

    // valley mist hides the base of the ruins, as in the reference
    const mist = ctx.createLinearGradient(0, by - 70, 0, by + 60);
    mist.addColorStop(0, 'rgba(225,240,250,0)');
    mist.addColorStop(0.6, 'rgba(225,240,250,0.85)');
    mist.addColorStop(1, 'rgba(210,232,246,0.95)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, by - 70, W, 130);
    ctx.fillStyle = '#2f6b2a';
    ctx.fillRect(0, by + 150, W, H - by - 150);

    // animated waterfalls between the temple and the platforms
    const wf = this.waterfall;
    const wfFrame = Math.floor(this.time / wf.frameDuration) % wf.frameCount;
    const wfW = 210;
    const wfH = (wfW / wf.frameWidth) * wf.frameHeight;
    const wfPar = 0.45;
    for (let i = -1; i < 12; i++) {
      const wx = 360 + i * 620 - cam * wfPar;
      if (wx < -wfW || wx > W + wfW) continue;
      ctx.drawImage(wf.img, wfFrame * wf.frameWidth, 0, wf.frameWidth, wf.frameHeight, wx, by - 60, wfW, wfH);
    }

    this.layer('jungle_trees', 0.55, 1.2, by - 15);

    // birds
    const bd = this.bird;
    for (const b of this.birds) {
      const f = Math.floor(b.t / bd.frameDuration) % bd.frameCount;
      ctx.drawImage(bd.img, f * bd.frameWidth, 0, bd.frameWidth, bd.frameHeight, b.x, b.y, bd.frameWidth * b.scale, bd.frameHeight * b.scale);
    }

    // platforms, nearest last
    for (let k = 0; k <= STEPS; k++) {
      const sx = this.platformX(k) - cam;
      if (sx < -PLATFORM_W || sx > W + PLATFORM_W) continue;
      const t = this.tiles[k];
      const dh = (PLATFORM_W / t.width) * t.height;
      const top = this.platformTop(k);
      if (k === this.step + 1 && (this.explorer.state === 'IDLE' || this.explorer.state === 'BREATHING')) {
        // soft golden glow under the next platform
        const pulse = 0.35 + 0.2 * Math.sin(this.time / 300);
        const rg = ctx.createRadialGradient(sx, top + dh * 0.3, 10, sx, top + dh * 0.3, PLATFORM_W * 0.7);
        rg.addColorStop(0, `rgba(255,214,90,${pulse})`);
        rg.addColorStop(1, 'rgba(255,214,90,0)');
        ctx.fillStyle = rg;
        ctx.fillRect(sx - PLATFORM_W, top - dh * 0.4, PLATFORM_W * 2, dh * 1.4);
      }
      ctx.drawImage(t.img, sx - PLATFORM_W / 2, top, PLATFORM_W, dh);
      if (k > this.step || (k === STEPS && k !== this.step)) this.plaque(sx, top + dh * Math.max(0.42, t.surface + 0.22), formatMultiplier(multiplierAt(k)), k === this.step + 1);
    }

    // explorer
    const st = this.explorer.state;
    if (this.fadeIn < 1) this.fadeIn = Math.min(1, this.fadeIn + 0.04);
    ctx.globalAlpha = this.fadeIn;
    if (st !== 'FALLING' && st !== 'JUMP' && st !== 'AIRBORNE') {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(this.charX - cam, this.charY - 4, 38, 9, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    this.explorer.draw(ctx, this.charX - cam, this.charY, CHAR_SCALE);
    ctx.globalAlpha = 1;

    // coins
    for (const c of this.coins) {
      const sxs = Math.abs(Math.cos(c.spin));
      ctx.globalAlpha = Math.min(1, c.life / 300);
      ctx.fillStyle = '#b8780f';
      ctx.beginPath();
      ctx.ellipse(c.x - cam, c.y, c.size * Math.max(0.2, sxs), c.size, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd34d';
      ctx.beginPath();
      ctx.ellipse(c.x - cam, c.y, c.size * 0.78 * Math.max(0.15, sxs), c.size * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillRect(c.x - cam - c.size * 0.25 * sxs, c.y - c.size * 0.5, c.size * 0.2 * sxs, c.size * 0.35);
      ctx.globalAlpha = 1;
    }

    // foreground jungle along the bottom (behind the betting panel)
    this.layer('jungle_trees', 1.1, 1.05, H - 200);
  }

  /** Draw a parallax layer tiled across the screen. */
  private layer(name: string, parallax: number, scale: number, y: number, dy = 0, offset = 0): void {
    const img = this.layers[name];
    const w = img.width * scale;
    const h = img.height * scale;
    let x = -((this.camX * parallax + offset) % w);
    if (x > 0) x -= w;
    for (; x < this.W; x += w) this.ctx.drawImage(img, x, y + dy, w + 1, h);
  }

  private plaque(x: number, y: number, text: string, next: boolean): void {
    const { ctx } = this;
    const w = 86;
    const h = 36;
    ctx.save();
    ctx.translate(x, y);
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 3;
    const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    g.addColorStop(0, '#c2a27a');
    g.addColorStop(1, '#8d6c48');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, 7);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = next ? '#ffd54a' : '#5c4329';
    ctx.stroke();
    ctx.font = "26px 'Lilita One', sans-serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#5a3510';
    ctx.strokeText(text, 0, 2);
    const tg = ctx.createLinearGradient(0, -12, 0, 12);
    tg.addColorStop(0, '#fff3a6');
    tg.addColorStop(1, '#f2a91b');
    ctx.fillStyle = tg;
    ctx.fillText(text, 0, 2);
    ctx.restore();
  }

  private burstCoins(n: number): void {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
      const v = 0.35 + Math.random() * 0.45;
      this.coins.push({ x: this.charX, y: this.charY - 120, vx: Math.cos(a) * v * 0.7, vy: Math.sin(a) * v, spin: Math.random() * 6, life: 1400 + Math.random() * 600, size: 9 + Math.random() * 5 });
    }
  }

  private vibrate(p: number | number[]): void {
    if (settingsStore.get().haptics && 'vibrate' in navigator) {
      try {
        navigator.vibrate(p);
      } catch {
        /* ignore */
      }
    }
  }

  private wait(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms / this.speed));
  }

  private until(cond: () => boolean): Promise<void> {
    return new Promise((r) => {
      const check = () => (cond() ? r() : setTimeout(check, 30));
      check();
    });
  }
}
