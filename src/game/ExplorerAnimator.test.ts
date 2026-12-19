import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ExplorerAnimator, type ExplorerState, type LoadedAnimation, type SpriteManifest } from './ExplorerAnimator';

const manifest = JSON.parse(
  readFileSync(new URL('../../public/assets/game/character/explorer_sprites.json', import.meta.url), 'utf8'),
) as SpriteManifest;
const anims: LoadedAnimation[] = Object.values(manifest.animations).map((meta) => ({ meta, image: {} as CanvasImageSource }));

function make(idleVariation = false, idleLoopsBeforeBreathing = 3) {
  const seen: ExplorerState[] = [];
  const a = new ExplorerAnimator(anims, { idleVariation, idleLoopsBeforeBreathing }, { onStateChange: (to) => seen.push(to) });
  a.play('IDLE');
  return { a, seen };
}
const run = (a: ExplorerAnimator, ms: number, step = 16) => {
  for (let t = 0; t < ms; t += step) a.update(step);
};

describe('sprite metadata', () => {
  it('has the ten animations with every required field', () => {
    expect(anims).toHaveLength(10);
    for (const { meta } of anims) {
      for (const k of ['frameWidth', 'frameHeight', 'frameCount', 'frameDuration', 'name', 'loop', 'anchor']) {
        expect(meta).toHaveProperty(k);
      }
    }
  });
});

describe('game flow', () => {
  it('successful leap: IDLE > PREPARE_JUMP > JUMP > AIRBORNE > LANDING > SUCCESS > IDLE', () => {
    const { a, seen } = make();
    expect(a.leap()).toBe(true);
    run(a, 2000);
    expect(a.state).toBe('AIRBORNE');
    expect(a.resolveLeap('success')).toBe(true);
    run(a, 3000);
    expect(seen).toEqual(['IDLE', 'PREPARE_JUMP', 'JUMP', 'AIRBORNE', 'LANDING', 'SUCCESS', 'IDLE']);
  });

  it('plain landing: LANDING > IDLE', () => {
    const { a, seen } = make();
    a.leap();
    run(a, 1000);
    a.resolveLeap('land');
    run(a, 2000);
    expect(seen.slice(-2)).toEqual(['LANDING', 'IDLE']);
  });

  it('failed leap: AIRBORNE > FALLING, and FALLING loops', () => {
    const { a } = make();
    a.leap();
    run(a, 1000);
    a.resolveLeap('fail');
    run(a, 3000);
    expect(a.state).toBe('FALLING');
    expect(a.isPlaying).toBe(true);
  });

  it('an outcome given early waits until airborne', () => {
    const { a, seen } = make();
    a.leap();
    a.resolveLeap('fail');
    run(a, 3000);
    expect(seen.slice(-2)).toEqual(['AIRBORNE', 'FALLING']);
  });

  it('cashout: IDLE > CASHOUT_CELEBRATION > IDLE, and not mid-air', () => {
    const { a, seen } = make();
    expect(a.cashout()).toBe(true);
    run(a, 2000);
    expect(seen.slice(-2)).toEqual(['CASHOUT_CELEBRATION', 'IDLE']);
    a.leap();
    run(a, 600);
    expect(a.cashout()).toBe(false);
  });

  it('victory only on the final stage, queued until back at IDLE', () => {
    const { a } = make();
    expect(a.completeStage(14)).toBe(false);
    expect(a.completeStage(15)).toBe(true);
    expect(a.state).toBe('VICTORY');
    const b = make().a;
    b.leap();
    run(b, 1000);
    b.resolveLeap('success');
    run(b, 100);
    expect(b.completeStage(15)).toBe(true);
    run(b, 3000);
    expect(b.state).toBe('VICTORY');
  });

  it('idle variation mixes in breathing', () => {
    const { a, seen } = make(true, 2);
    run(a, 6000);
    expect(seen).toContain('BREATHING');
    expect(seen.lastIndexOf('IDLE')).toBeGreaterThan(seen.indexOf('BREATHING'));
  });
});

describe('playback controls', () => {
  it('pause, resume and stop', () => {
    const { a } = make();
    run(a, 130);
    expect(a.currentFrame).toBe(1);
    a.pause();
    run(a, 1000);
    expect(a.currentFrame).toBe(1);
    a.resume();
    run(a, 130);
    expect(a.currentFrame).toBe(2);
    a.stop();
    expect(a.currentFrame).toBe(0);
    run(a, 500);
    expect(a.currentFrame).toBe(0);
  });

  it('draw anchors the feet at (x, y)', () => {
    const { a } = make();
    const meta = manifest.animations.idle;
    const calls: number[][] = [];
    const ctx = { drawImage: (...args: unknown[]) => calls.push(args.slice(1) as number[]) } as unknown as CanvasRenderingContext2D;
    a.draw(ctx, 100, 200, 0.5);
    const [sx, , sw, , dx, dy, dw, dh] = calls[0];
    expect(sx).toBe(0);
    expect(sw).toBe(meta.frameWidth);
    expect(dw).toBe(meta.frameWidth * 0.5);
    expect(dx).toBeCloseTo(100 - meta.anchor.x * dw);
    expect(dy).toBeCloseTo(200 - meta.anchor.y * dh);
  });
});
