import { describe, expect, it } from 'vitest';
import { MULTIPLIERS, RTP, STEPS, stepSuccessChance } from './config';
import { GameEngine } from './GameEngine';
import type { OutcomeProvider } from './outcome';
import type { Wallet } from './wallet';

class MemWallet implements Wallet {
  constructor(public v = 1000) {}
  balance() { return this.v; }
  debit(a: number) { if (a > this.v) throw new Error('Insufficient'); this.v = Math.round((this.v - a) * 100) / 100; }
  credit(a: number) { this.v = Math.round((this.v + a) * 100) / 100; }
}
/** Scripted outcomes: true = safe landing. */
class Script implements OutcomeProvider {
  calls = 0;
  constructor(private readonly seq: boolean[]) {}
  async leap() { return { success: this.seq[this.calls++] ?? true }; }
}
const make = (seq: boolean[], balance = 1000) => {
  const w = new MemWallet(balance);
  const e = new GameEngine(w, new Script(seq));
  return { w, e };
};

describe('odds table', () => {
  it('every platform pays the same expected value (RTP)', () => {
    let reach = 1;
    for (let k = 1; k <= STEPS; k++) {
      reach *= stepSuccessChance(k);
      expect(reach * MULTIPLIERS[k - 1]).toBeCloseTo(RTP, 10);
      expect(stepSuccessChance(k)).toBeGreaterThan(0);
      expect(stepSuccessChance(k)).toBeLessThan(1);
    }
  });
});

describe('a round', () => {
  it('LEAP starts the round, takes the bet and lands on platform 1', async () => {
    const { w, e } = make([true]);
    e.setBet(100);
    await e.leap();
    expect(w.v).toBe(900);
    expect(e.state.phase).toBe('active');
    expect(e.state.round?.step).toBe(1);
    expect(e.cashOutValue).toBe(105);
  });

  it('cash out pays stake × current multiplier and records a win', async () => {
    const { w, e } = make([true, true, true]);
    e.setBet(100);
    await e.leap();
    await e.leap();
    await e.leap();
    expect(e.cashOutValue).toBe(150);
    await e.cashOut();
    expect(w.v).toBe(1050);
    expect(e.state.phase).toBe('ready');
    expect(e.state.history[0]).toMatchObject({ bet: 100, step: 3, multiplier: 1.5, payout: 150, result: 'cashed' });
  });

  it('a failed leap loses the stake and ends the round', async () => {
    const { w, e } = make([true, false]);
    e.setBet(50);
    await e.leap();
    await e.leap();
    expect(w.v).toBe(950);
    expect(e.state.phase).toBe('ready');
    expect(e.state.round?.result).toBe('lost');
    expect(e.state.history[0]).toMatchObject({ bet: 50, step: 1, payout: 0, result: 'lost' });
    expect(e.state.notice?.kind).toBe('loss');
  });

  it('reaching platform 15 pays the top multiplier automatically', async () => {
    const { w, e } = make(Array(15).fill(true));
    e.setBet(10);
    for (let i = 0; i < 15; i++) await e.leap();
    expect(w.v).toBe(1000 - 10 + 10 * 40);
    expect(e.state.history[0].result).toBe('completed');
    expect(e.state.phase).toBe('ready');
  });

  it('cash out is not available before the first safe landing or when no round runs', async () => {
    const { e } = make([true]);
    expect(e.canCashOut).toBe(false);
    await e.cashOut();
    expect(e.state.history).toHaveLength(0);
  });

  it('ignores a second LEAP while one is in flight', async () => {
    const s = new Script([true, true]);
    const e = new GameEngine(new MemWallet(), s);
    const a = e.leap();
    const b = e.leap();
    await Promise.all([a, b]);
    expect(s.calls).toBe(1);
    expect(e.state.round?.step).toBe(1);
  });
});

describe('betting', () => {
  it('presets, − and + respect the balance and are locked during a round', async () => {
    const { e } = make([true], 60);
    e.setBet(100);
    expect(e.state.bet).toBe(60);
    e.setBet(10);
    e.stepBet(1);
    expect(e.state.bet).toBe(20);
    e.stepBet(-1);
    expect(e.state.bet).toBe(10);
    await e.leap();
    e.setBet(1);
    expect(e.state.bet).toBe(10);
  });

  it('cannot start a round with a bet above the balance', async () => {
    const { w, e } = make([true], 5);
    e.setBet(5);
    await e.leap(); // stake 5, balance 0
    await e.cashOut(); // +5.25
    expect(w.v).toBe(5.25);
    e.store.set({ bet: 10 });
    expect(e.canLeap).toBe(false);
  });
});
