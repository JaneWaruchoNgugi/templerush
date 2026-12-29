import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { AWAY_MS, BOARDING_MS, GROWTH, RTP, multiplierAt } from './config';
import { FlightEngine, type FlightEvent } from './FlightEngine';
import { crashPointFor, DemoRoundSource } from './rounds';
import { sha256 } from './sha256';

/** Engine with a fixed crash point and a hand-moved clock. */
function game(crashPoint: number) {
  let now = 0;
  const e = new FlightEngine({ next: () => ({ seed: 's', hash: 'h', crashPoint }) }, () => now);
  const events: FlightEvent[] = [];
  e.on((x) => events.push(x));
  const go = (ms: number) => ((now += ms), e.tick());
  /** Jump to the moment the multiplier reaches m. */
  const toMultiplier = (m: number) => go((Math.log(m) / GROWTH) * 1000 + 1 - e.elapsed());
  return { e, go, toMultiplier, events, s: () => e.store.get() };
}

describe('rounds', () => {
  it('hashes like SHA-256', () => {
    for (const t of ['', 'abc', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(200), 'Ziwa Nakuru ✓'])
      expect(sha256(t)).toBe(createHash('sha256').update(t).digest('hex'));
  });
  it('publishes a hash that the seed proves', () => {
    const r = new DemoRoundSource().next();
    expect(sha256(r.seed)).toBe(r.hash);
    expect(crashPointFor(r.seed)).toBe(r.crashPoint);
  });
  it('returns the RTP at any target', () => {
    const n = 60_000;
    const points = Array.from({ length: n }, (_, i) => crashPointFor(`seed${i}`));
    for (const x of [1.01, 1.5, 2, 5]) {
      const back = (points.filter((p) => p >= x).length / n) * x;
      expect(back).toBeGreaterThan(RTP - 0.03);
      expect(back).toBeLessThan(RTP + 0.03);
    }
    expect(Math.min(...points)).toBe(1);
  });
  it('climbs from 1.00x', () => {
    expect(multiplierAt(0)).toBe(1);
    expect(multiplierAt(6940)).toBe(2);
  });
});

describe('FlightEngine', () => {
  it('charges at take-off and pays the cash-out', () => {
    const { e, go, toMultiplier, s } = game(5);
    expect(e.place(0, { stake: 100, auto: null })).toBeNull();
    expect(s().balance).toBe(1000);
    expect(e.available()).toBe(900);
    go(BOARDING_MS);
    expect(s().balance).toBe(900);
    toMultiplier(2.5);
    expect(e.cashOut(0)).toBe(true);
    expect(s().balance).toBe(1150);
    expect(e.cashOut(0)).toBe(false);
    toMultiplier(5);
    expect(s().phase).toBe('away');
    expect(s().history[0]).toMatchObject({ stake: 100, cashedAt: 2.5, payout: 250, crashPoint: 5 });
  });
  it('loses the stake when the flamingo flies away', () => {
    const { e, go, toMultiplier, s, events } = game(1.4);
    e.place(1, { stake: 200, auto: null });
    go(BOARDING_MS);
    toMultiplier(3);
    expect(e.cashOut(1)).toBe(false);
    expect(s().balance).toBe(800);
    expect(s().results[0]).toBe(1.4);
    expect(events.at(-1)).toEqual({ type: 'away', at: 1.4, lost: 200 });
  });
  it('refuses a cash-out pressed after the crash, before any tick', () => {
    let now = 0;
    const e = new FlightEngine({ next: () => ({ seed: 's', hash: 'h', crashPoint: 1.5 }) }, () => now);
    e.place(0, { stake: 100, auto: null });
    now = BOARDING_MS;
    e.tick();
    now += 9000;
    expect(e.cashOut(0)).toBe(false);
    expect(e.store.get().balance).toBe(900);
  });
  it('auto cashes out at the exact target even if ticks skip it, and at the crash point itself', () => {
    const { e, go, toMultiplier, s } = game(3);
    e.place(0, { stake: 100, auto: 2 });
    e.place(1, { stake: 100, auto: 3 });
    go(BOARDING_MS);
    toMultiplier(50);
    expect(s().slots[0].live).toMatchObject({ cashedAt: 2, payout: 200 });
    expect(s().slots[1].live).toMatchObject({ cashedAt: 3, payout: 300 });
    expect(s().balance).toBe(1300);
  });
  it('does not pay an auto target above the crash point', () => {
    const { e, go, toMultiplier, s } = game(1.99);
    e.place(0, { stake: 100, auto: 2 });
    go(BOARDING_MS);
    toMultiplier(9);
    expect(s().balance).toBe(900);
  });
  it('queues a bet for the next round and lets it be cancelled', () => {
    const { e, go, toMultiplier, s } = game(2);
    go(BOARDING_MS);
    expect(e.place(0, { stake: 100, auto: null })).toBeNull();
    expect(s().slots[0].live).toBeNull();
    e.cancel(0);
    expect(e.available()).toBe(1000);
    e.place(0, { stake: 50, auto: null });
    toMultiplier(2);
    go(AWAY_MS);
    expect(s().phase).toBe('boarding');
    go(BOARDING_MS);
    expect(s().slots[0].live?.stake).toBe(50);
  });
  it('checks limits and never lets two bets exceed the balance', () => {
    const { e, go, s } = game(2);
    expect(e.place(0, { stake: 5, auto: null })).toMatch(/smallest/);
    expect(e.place(0, { stake: NaN, auto: null })).toMatch(/smallest/);
    expect(e.place(0, { stake: 6000, auto: null })).toMatch(/largest/);
    expect(e.place(0, { stake: 100, auto: 1 })).toMatch(/Auto/);
    expect(e.place(0, { stake: 700, auto: null })).toBeNull();
    expect(e.place(1, { stake: 400, auto: null })).toMatch(/balance/);
    go(BOARDING_MS);
    expect(s().balance).toBe(300);
    expect(e.place(0, { stake: 10, auto: null })).toMatch(/flying/);
  });
});
