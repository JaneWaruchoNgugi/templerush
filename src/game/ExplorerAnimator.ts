/**
 * ExplorerAnimator: sprite animation controller for the Temple Rush explorer.
 *
 * - Plays one-shot and looping sprite-sheet animations described by explorer_sprites.json.
 * - Draws each frame anchored at the character's feet, so every state lines up on the same spot.
 * - Drives the game flow:
 *     IDLE -> PREPARE_JUMP -> JUMP -> AIRBORNE -> LANDING -> IDLE
 *     successful leap:  ... AIRBORNE -> LANDING -> SUCCESS -> IDLE
 *     failed leap:      ... AIRBORNE -> FALLING
 *     cashout:          IDLE -> CASHOUT_CELEBRATION -> IDLE
 *     stage 15 done:    IDLE -> VICTORY
 *
 * Time is in milliseconds, matching frameDuration in the metadata.
 */

export type ExplorerState =
  | 'IDLE'
  | 'BREATHING'
  | 'PREPARE_JUMP'
  | 'JUMP'
  | 'AIRBORNE'
  | 'LANDING'
  | 'SUCCESS'
  | 'FALLING'
  | 'CASHOUT_CELEBRATION'
  | 'VICTORY';

export interface SpriteAnimationMeta {
  name: string;
  state: ExplorerState;
  image: string;
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  /** Milliseconds per frame. */
  frameDuration: number;
  loop: boolean;
  /** Anchor (the ground point between the feet) as a fraction of the frame. */
  anchor: { x: number; y: number };
}

export interface SpriteManifest {
  animations: Record<string, SpriteAnimationMeta>;
}

export interface LoadedAnimation {
  meta: SpriteAnimationMeta;
  image: CanvasImageSource;
}

export type LeapOutcome = 'success' | 'land' | 'fail';

export interface ExplorerAnimatorOptions {
  /** Stage whose completion triggers VICTORY. Default 15. */
  finalStage?: number;
  /** Mix BREATHING into long idles. Default true. */
  idleVariation?: boolean;
  /** Idle loops before a breathing break. Default 3. */
  idleLoopsBeforeBreathing?: number;
  /** Mirror horizontally (for leaps to the left). Default false. */
  flipX?: boolean;
}

export interface ExplorerAnimatorEvents {
  onStateChange?: (to: ExplorerState, from: ExplorerState | null) => void;
  /** Fires when a one-shot finishes, or each time a loop wraps. */
  onAnimationEnd?: (state: ExplorerState, looped: boolean) => void;
}

/** Every state change the game flow allows. play() itself is not restricted. */
export const TRANSITIONS: Readonly<Record<ExplorerState, readonly ExplorerState[]>> = {
  IDLE: ['BREATHING', 'PREPARE_JUMP', 'CASHOUT_CELEBRATION', 'VICTORY'],
  BREATHING: ['IDLE', 'PREPARE_JUMP', 'CASHOUT_CELEBRATION', 'VICTORY'],
  PREPARE_JUMP: ['JUMP'],
  JUMP: ['AIRBORNE'],
  AIRBORNE: ['LANDING', 'FALLING'],
  LANDING: ['IDLE', 'SUCCESS'],
  SUCCESS: ['IDLE'],
  FALLING: ['IDLE'],
  CASHOUT_CELEBRATION: ['IDLE'],
  VICTORY: ['IDLE'],
};

const IDLE_LIKE: ReadonlySet<ExplorerState> = new Set<ExplorerState>(['IDLE', 'BREATHING']);

export class ExplorerAnimator {
  private readonly anims = new Map<string, LoadedAnimation>();
  private readonly byState = new Map<ExplorerState, LoadedAnimation>();
  private readonly opts: Required<ExplorerAnimatorOptions>;

  private current: LoadedAnimation | null = null;
  private frame = 0;
  private elapsed = 0;
  private playing = false;
  private paused = false;
  private idleLoops = 0;
  private breathingLoops = 0;

  /** Outcome of a leap requested before the explorer was airborne. */
  private pendingOutcome: LeapOutcome | null = null;
  /** Victory requested during a landing or success; played once back at IDLE. */
  private pendingVictory = false;
  /** Where LANDING goes when it finishes. */
  private afterLanding: 'IDLE' | 'SUCCESS' = 'IDLE';

  events: ExplorerAnimatorEvents;

  constructor(animations: LoadedAnimation[], options: ExplorerAnimatorOptions = {}, events: ExplorerAnimatorEvents = {}) {
    this.opts = {
      finalStage: options.finalStage ?? 15,
      idleVariation: options.idleVariation ?? true,
      idleLoopsBeforeBreathing: options.idleLoopsBeforeBreathing ?? 3,
      flipX: options.flipX ?? false,
    };
    this.events = events;
    for (const a of animations) {
      this.anims.set(a.meta.name, a);
      this.byState.set(a.meta.state, a);
    }
    if (!this.byState.has('IDLE')) throw new Error('ExplorerAnimator: an IDLE animation is required');
  }

  /** Load explorer_sprites.json and its sheets from a folder URL (browser). */
  static async load(
    baseUrl: string,
    options?: ExplorerAnimatorOptions,
    events?: ExplorerAnimatorEvents,
    manifestFile = 'explorer_sprites.json',
  ): Promise<ExplorerAnimator> {
    const base = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
    const res = await fetch(base + manifestFile);
    if (!res.ok) throw new Error(`ExplorerAnimator: could not load ${manifestFile} (${res.status})`);
    const manifest = (await res.json()) as SpriteManifest;
    const loaded = await Promise.all(
      Object.values(manifest.animations).map(
        (meta) =>
          new Promise<LoadedAnimation>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve({ meta, image: img });
            img.onerror = () => reject(new Error(`ExplorerAnimator: could not load ${meta.image}`));
            img.src = base + meta.image;
          }),
      ),
    );
    const animator = new ExplorerAnimator(loaded, options, events);
    animator.play('IDLE');
    return animator;
  }

  // ------------------------------------------------------------------ core API

  /**
   * Play an animation by state (e.g. 'AIRBORNE') or by animation name (e.g. 'airborne').
   * Restarts from frame 0 unless the same animation is already playing.
   */
  play(animationName: ExplorerState | string, restart = false): void {
    const next = this.lookup(animationName);
    if (!next) throw new Error(`ExplorerAnimator: unknown animation "${animationName}"`);
    const prev = this.current;
    if (prev === next && this.playing && !restart) {
      this.paused = false;
      return;
    }
    this.current = next;
    this.frame = 0;
    this.elapsed = 0;
    this.playing = true;
    this.paused = false;
    if (next.meta.state === 'IDLE') this.idleLoops = 0;
    if (next.meta.state === 'BREATHING') this.breathingLoops = 0;
    if (prev !== next) this.events.onStateChange?.(next.meta.state, prev ? prev.meta.state : null);
  }

  /** Stop playback and hold the first frame of the current animation. */
  stop(): void {
    this.playing = false;
    this.paused = false;
    this.frame = 0;
    this.elapsed = 0;
  }

  /** Freeze on the current frame. */
  pause(): void {
    if (this.playing) this.paused = true;
  }

  /** Continue after pause(). */
  resume(): void {
    if (this.playing) this.paused = false;
  }

  /** Advance by deltaTime milliseconds. Handles long frames (several sprite frames per update). */
  update(deltaTime: number): void {
    const anim = this.current;
    if (!anim || !this.playing || this.paused || !(deltaTime > 0)) return;
    const { frameDuration, frameCount, loop } = anim.meta;
    this.elapsed += deltaTime;
    while (this.elapsed >= frameDuration && this.current === anim && this.playing) {
      this.elapsed -= frameDuration;
      if (this.frame < frameCount - 1) {
        this.frame++;
      } else if (loop) {
        this.frame = 0;
        this.events.onAnimationEnd?.(anim.meta.state, true);
        this.onLoopWrapped(anim.meta.state);
      } else {
        this.elapsed = 0;
        this.playing = false; // hold the last frame unless the flow moves on
        this.events.onAnimationEnd?.(anim.meta.state, false);
        this.onOneShotFinished(anim.meta.state);
      }
    }
  }

  /**
   * Draw the current frame with its anchor (the ground point between the feet) at (x, y).
   * scale 1 draws a frame at its native size (512 px).
   */
  draw(ctx: CanvasRenderingContext2D, x: number, y: number, scale = 1): void {
    const anim = this.current;
    if (!anim) return;
    const { frameWidth: w, frameHeight: h, anchor } = anim.meta;
    const dw = w * scale;
    const dh = h * scale;
    const sx = this.frame * w;
    if (this.opts.flipX) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(-1, 1);
      ctx.drawImage(anim.image, sx, 0, w, h, -anchor.x * dw, -anchor.y * dh, dw, dh);
      ctx.restore();
    } else {
      ctx.drawImage(anim.image, sx, 0, w, h, x - anchor.x * dw, y - anchor.y * dh, dw, dh);
    }
  }

  // ------------------------------------------------------------------ game flow

  /** Start a leap: IDLE -> PREPARE_JUMP -> JUMP -> AIRBORNE. Returns false if not allowed now. */
  leap(): boolean {
    this.pendingOutcome = null;
    return this.transition('PREPARE_JUMP');
  }

  /**
   * Resolve the current leap.
   *  'success': LANDING -> SUCCESS -> IDLE
   *  'land':    LANDING -> IDLE
   *  'fail':    FALLING
   * Called early (still preparing or taking off), the outcome waits until the explorer is airborne.
   */
  resolveLeap(outcome: LeapOutcome): boolean {
    const s = this.state;
    if (s === 'PREPARE_JUMP' || s === 'JUMP') {
      this.pendingOutcome = outcome;
      return true;
    }
    if (s !== 'AIRBORNE') return false;
    return this.applyOutcome(outcome);
  }

  /** Cash out from idle: IDLE -> CASHOUT_CELEBRATION -> IDLE. */
  cashout(): boolean {
    return this.transition('CASHOUT_CELEBRATION');
  }

  /** Report a completed stage. Completing the final stage plays VICTORY (now, or once back at IDLE). */
  completeStage(stage: number): boolean {
    if (stage < this.opts.finalStage) return false;
    if (this.state !== null && IDLE_LIKE.has(this.state)) return this.transition('VICTORY');
    if (this.state === 'LANDING' || this.state === 'SUCCESS') {
      this.pendingVictory = true;
      return true;
    }
    return false;
  }

  /** Return to IDLE from FALLING, VICTORY or any state that allows it (for a new round). */
  reset(): void {
    this.pendingOutcome = null;
    this.pendingVictory = false;
    this.play('IDLE', true);
  }

  /** Move to a state if the flow allows it from the current one. */
  transition(to: ExplorerState): boolean {
    const from = this.state;
    if (from !== null && !TRANSITIONS[from].includes(to)) return false;
    this.play(to, true);
    return true;
  }

  canTransition(to: ExplorerState): boolean {
    const from = this.state;
    return from === null || TRANSITIONS[from].includes(to);
  }

  // ------------------------------------------------------------------ queries

  get state(): ExplorerState | null {
    return this.current ? this.current.meta.state : null;
  }
  get animationName(): string | null {
    return this.current ? this.current.meta.name : null;
  }
  get currentFrame(): number {
    return this.frame;
  }
  get isPlaying(): boolean {
    return this.playing && !this.paused;
  }
  get isPaused(): boolean {
    return this.paused;
  }
  get flipX(): boolean {
    return this.opts.flipX;
  }
  set flipX(v: boolean) {
    this.opts.flipX = v;
  }

  // ------------------------------------------------------------------ internals

  private lookup(name: string): LoadedAnimation | undefined {
    return this.byState.get(name as ExplorerState) ?? this.anims.get(name) ?? this.anims.get(name.toLowerCase());
  }

  private applyOutcome(outcome: LeapOutcome): boolean {
    this.pendingOutcome = null;
    if (outcome === 'fail') return this.transition('FALLING');
    this.afterLanding = outcome === 'success' ? 'SUCCESS' : 'IDLE';
    return this.transition('LANDING');
  }

  private onOneShotFinished(state: ExplorerState): void {
    switch (state) {
      case 'PREPARE_JUMP':
        this.transition('JUMP');
        break;
      case 'JUMP':
        this.transition('AIRBORNE');
        break;
      case 'LANDING':
        this.transition(this.afterLanding);
        if (this.afterLanding === 'IDLE') this.enterIdle();
        break;
      case 'SUCCESS':
      case 'CASHOUT_CELEBRATION':
        this.transition('IDLE');
        this.enterIdle();
        break;
      default:
        break;
    }
  }

  private onLoopWrapped(state: ExplorerState): void {
    if (state === 'AIRBORNE' && this.pendingOutcome) {
      this.applyOutcome(this.pendingOutcome);
    } else if (state === 'IDLE' && this.opts.idleVariation && this.byState.has('BREATHING')) {
      if (++this.idleLoops >= this.opts.idleLoopsBeforeBreathing) this.transition('BREATHING');
    } else if (state === 'BREATHING') {
      if (++this.breathingLoops >= 2) this.transition('IDLE');
    }
  }

  private enterIdle(): void {
    if (this.pendingVictory && this.state === 'IDLE') {
      this.pendingVictory = false;
      this.transition('VICTORY');
    }
  }
}

export default ExplorerAnimator;
