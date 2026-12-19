import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ExplorerAnimator } from '../dist/ExplorerAnimator.js';

const manifest = JSON.parse(readFileSync(new URL('../assets/sprites/explorer/explorer_sprites.json', import.meta.url)));
const anims = Object.values(manifest.animations).map((meta) => ({ meta, image: {} }));
const make = (opts = {}) => {
  const seen = [];
  const a = new ExplorerAnimator(anims, { idleVariation: false, ...opts }, { onStateChange: (to) => seen.push(to) });
  a.play('IDLE');
  return { a, seen };
};
const run = (a, ms, step = 16) => { for (let t = 0; t < ms; t += step) a.update(step); };

test('metadata has the ten animations with required fields', () => {
  assert.equal(anims.length, 10);
  for (const { meta } of anims) {
    for (const k of ['frameWidth', 'frameHeight', 'frameCount', 'frameDuration', 'name', 'loop', 'anchor']) assert.ok(k in meta, k);
  }
});

test('successful leap: IDLE > PREPARE_JUMP > JUMP > AIRBORNE > LANDING > SUCCESS > IDLE', () => {
  const { a, seen } = make();
  assert.ok(a.leap());
  run(a, 2000);
  assert.equal(a.state, 'AIRBORNE');
  assert.ok(a.resolveLeap('success'));
  run(a, 3000);
  assert.deepEqual(seen, ['IDLE', 'PREPARE_JUMP', 'JUMP', 'AIRBORNE', 'LANDING', 'SUCCESS', 'IDLE']);
});

test('plain landing: LANDING > IDLE', () => {
  const { a, seen } = make();
  a.leap(); run(a, 1000); a.resolveLeap('land'); run(a, 2000);
  assert.deepEqual(seen.slice(-2), ['LANDING', 'IDLE']);
});

test('failed leap: AIRBORNE > FALLING, and FALLING loops', () => {
  const { a } = make();
  a.leap(); run(a, 1000); a.resolveLeap('fail'); run(a, 3000);
  assert.equal(a.state, 'FALLING');
  assert.ok(a.isPlaying);
});

test('outcome given early waits until airborne', () => {
  const { a, seen } = make();
  a.leap(); a.resolveLeap('fail'); run(a, 3000);
  assert.deepEqual(seen.slice(-2), ['AIRBORNE', 'FALLING']);
});

test('cashout: IDLE > CASHOUT_CELEBRATION > IDLE; not allowed mid-air', () => {
  const { a, seen } = make();
  assert.ok(a.cashout()); run(a, 2000);
  assert.deepEqual(seen.slice(-2), ['CASHOUT_CELEBRATION', 'IDLE']);
  a.leap(); run(a, 600);
  assert.equal(a.cashout(), false);
});

test('victory only on the final stage, and queued until back at IDLE', () => {
  const { a } = make();
  assert.equal(a.completeStage(14), false);
  assert.ok(a.completeStage(15));
  assert.equal(a.state, 'VICTORY');
  const b = make().a;
  b.leap(); run(b, 1000); b.resolveLeap('success'); run(b, 100);
  assert.ok(b.completeStage(15)); run(b, 3000);
  assert.equal(b.state, 'VICTORY');
});

test('pause, resume and stop', () => {
  const { a } = make();
  run(a, 130); assert.equal(a.currentFrame, 1);
  a.pause(); run(a, 1000); assert.equal(a.currentFrame, 1);
  a.resume(); run(a, 130); assert.equal(a.currentFrame, 2);
  a.stop(); assert.equal(a.currentFrame, 0); run(a, 500); assert.equal(a.currentFrame, 0);
});

test('one-shot holds last frame when played directly', () => {
  const { a } = make();
  a.play('victory_celebration'); a.play('success', true); run(a, 5000);
  assert.equal(a.state, 'IDLE'); // success always hands back to idle
  a.play('landing'); a.stop(); assert.equal(a.state, 'LANDING');
});

test('draw anchors the feet at (x, y)', () => {
  const { a } = make();
  const calls = [];
  a.draw({ drawImage: (...args) => calls.push(args) }, 100, 200, 0.5);
  const [, sx, , sw, , dx, dy, dw] = calls[0];
  assert.equal(sx, 0); assert.equal(sw, 512); assert.equal(dw, 256);
  assert.equal(dx, 100 - 0.5 * 256);
  assert.ok(Math.abs(dy - (200 - 0.9208 * 256)) < 1e-9);
});

test('idle variation mixes in breathing', () => {
  const seen = [];
  const a = new ExplorerAnimator(anims, { idleLoopsBeforeBreathing: 2 }, { onStateChange: (to) => seen.push(to) });
  a.play('IDLE'); run(a, 6000);
  assert.ok(seen.includes('BREATHING'));
  assert.ok(seen.lastIndexOf('IDLE') > seen.indexOf('BREATHING'));
});
