import { AWAY_MS, BOARDING_MS, MAX_BET, MIN_AUTO, MIN_BET, START_BALANCE, multiplierAt } from './config';
import { makeFlock, type FlockPlayer } from './flock';
import { DemoRoundSource, type Round, type RoundSource } from './rounds';
import { Store, saved } from './store';

export type Phase = 'boarding' | 'flying' | 'away';
export type SlotId = 0 | 1;

export interface Bet {
  stake: number;
  /** Cash out by itself at this multiplier, or null. */
  auto: number | null;
}
export interface LiveBet extends Bet {
  cashedAt: number | null;
  payout: number;
}
export interface Slot {
  /** Bet riding on the current flight. */
  live: LiveBet | null;
  /** Bet waiting for the next take-off. Nothing is charged until then. */
  next: Bet | null;
}
export interface HistoryItem {
  id: number;
  time: number;
  stake: number;
  cashedAt: number | null;
  payout: number;
  crashPoint: number;
  seed: string;
  hash: string;
}
export interface FlightState {
  phase: Phase;
  round: number;
  hash: string;
  balance: number;
  slots: [Slot, Slot];
  /** Latest first. */
  results: number[];
  history: HistoryItem[];
  flock: FlockPlayer[];
}
export type FlightEvent =
  | { type: 'boarding' }
  | { type: 'takeoff' }
  | { type: 'away'; at: number; lost: number }
  | { type: 'cashout'; slot: SlotId; at: number; payout: number; stake: number }
  | { type: 'flockcash' };

const cents = (n: number) => Math.round(n * 100) / 100;

/** The whole game, with no UI: phases, two bet slots, wallet and history. Drive it with `tick(now)`. */
export class FlightEngine {
  readonly store: Store<FlightState>;
  /** Changes many times a second, so it has its own store. */
  readonly live = new Store<{ multiplier: number }>({ multiplier: 1 });
  private listeners = new Set<(e: FlightEvent) => void>();
  private current: Round;
  private phaseStart: number;

  constructor(
    private readonly source: RoundSource = new DemoRoundSource(),
    private readonly clock: () => number = () => performance.now(),
  ) {
    this.current = source.next();
    this.phaseStart = clock();
    const balance = saved.get('balance', START_BALANCE);
    this.store = new Store<FlightState>({
      phase: 'boarding',
      round: saved.get('round', 0) + 1,
      hash: this.current.hash,
      balance: Number.isFinite(balance) && balance >= 0 ? balance : START_BALANCE,
      slots: [{ live: null, next: null }, { live: null, next: null }],
      results: saved.get<number[]>('results', []),
      history: saved.get<HistoryItem[]>('history', []),
      flock: makeFlock(),
    });
  }

  on(l: (e: FlightEvent) => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
  private emit(e: FlightEvent) {
    this.listeners.forEach((l) => l(e));
  }

  /** Milliseconds since the current phase began. */
  elapsed(): number {
    return this.clock() - this.phaseStart;
  }

  /** Balance not already promised to bets waiting for take-off. */
  available(): number {
    const s = this.store.get();
    return cents(s.balance - s.slots.reduce((sum, x) => sum + (x.next?.stake ?? 0), 0));
  }

  /** Returns a message when the bet can't be placed. */
  place(id: SlotId, bet: Bet): string | null {
    const { slots, phase } = this.store.get();
    const slot = slots[id];
    if (slot.next) return 'This bet is already placed.';
    if (phase === 'flying' && slot.live && slot.live.cashedAt === null) return 'This bet is still flying.';
    if (!Number.isFinite(bet.stake) || bet.stake < MIN_BET) return `The smallest bet is KSh ${MIN_BET}.`;
    if (bet.stake > MAX_BET) return `The largest bet is KSh ${MAX_BET.toLocaleString('en-KE')}.`;
    if (bet.stake > this.available()) return 'Not enough balance for this bet.';
    if (bet.auto !== null && !(bet.auto >= MIN_AUTO)) return `Auto cash-out starts at ${MIN_AUTO}x.`;
    this.patch(id, { next: { stake: cents(bet.stake), auto: bet.auto === null ? null : cents(bet.auto) } });
    return null;
  }

  cancel(id: SlotId): void {
    this.patch(id, { next: null });
  }

  cashOut(id: SlotId): boolean {
    this.tick(); // the flamingo may already be gone
    const s = this.store.get();
    const bet = s.slots[id].live;
    if (s.phase !== 'flying' || !bet || bet.cashedAt !== null) return false;
    this.settle(id, this.live.get().multiplier);
    return true;
  }

  refill(): void {
    this.setBalance(START_BALANCE);
    this.store.set({ slots: this.store.get().slots.map((s) => ({ ...s, next: null })) as [Slot, Slot] });
  }

  tick(): void {
    const t = this.elapsed();
    const { phase } = this.store.get();
    if (phase === 'boarding' && t >= BOARDING_MS) this.takeOff();
    else if (phase === 'flying') this.fly(t);
    else if (phase === 'away' && t >= AWAY_MS) this.board();
  }

  private takeOff(): void {
    this.phaseStart = this.clock();
    const s = this.store.get();
    let { balance } = s;
    const slots = s.slots.map(({ next }) => {
      if (!next || next.stake > balance) return { live: null, next: null };
      balance = cents(balance - next.stake);
      return { live: { ...next, cashedAt: null, payout: 0 }, next: null };
    }) as [Slot, Slot];
    this.live.set({ multiplier: 1 });
    this.setBalance(balance);
    this.store.set({ phase: 'flying', slots });
    this.emit({ type: 'takeoff' });
  }

  private fly(t: number): void {
    const crash = this.current.crashPoint;
    const reached = multiplierAt(t);
    const m = Math.min(reached, crash);
    // Auto cash-outs settle first and at their exact target, even when a slow tab skips past it.
    this.store.get().slots.forEach(({ live }, i) => {
      if (live && live.cashedAt === null && live.auto !== null && live.auto <= m) this.settle(i as SlotId, live.auto);
    });
    if (m !== this.live.get().multiplier) this.live.set({ multiplier: m });
    const flock = this.store.get().flock;
    if (flock.some((p) => !p.out && p.target <= m)) {
      this.store.set({ flock: flock.map((p) => (!p.out && p.target <= m ? { ...p, out: true } : p)) });
      this.emit({ type: 'flockcash' });
    }
    if (reached >= crash) this.flyAway(crash);
  }

  private flyAway(at: number): void {
    this.phaseStart = this.clock();
    const s = this.store.get();
    const bets = s.slots.flatMap((x) => (x.live ? [x.live] : []));
    const { seed, hash, crashPoint } = this.current;
    const time = Date.now();
    const items = bets.map((b, i) => ({ id: time * 2 + i, time, stake: b.stake, cashedAt: b.cashedAt, payout: b.payout, crashPoint, seed, hash }));
    const history = [...items, ...s.history].slice(0, 60);
    const results = [at, ...s.results].slice(0, 30);
    saved.set('history', history);
    saved.set('results', results);
    saved.set('round', s.round);
    this.store.set({ phase: 'away', history, results });
    this.emit({ type: 'away', at, lost: bets.reduce((n, b) => n + (b.cashedAt === null ? b.stake : 0), 0) });
  }

  private board(): void {
    this.phaseStart = this.clock();
    this.current = this.source.next();
    const s = this.store.get();
    this.live.set({ multiplier: 1 });
    this.store.set({
      phase: 'boarding',
      round: s.round + 1,
      hash: this.current.hash,
      slots: s.slots.map((x) => ({ live: null, next: x.next })) as [Slot, Slot],
      flock: makeFlock(),
    });
    this.emit({ type: 'boarding' });
  }

  private settle(id: SlotId, at: number): void {
    const s = this.store.get();
    const bet = s.slots[id].live!;
    const payout = cents(bet.stake * at);
    this.setBalance(cents(s.balance + payout));
    this.patch(id, { live: { ...bet, cashedAt: at, payout } });
    this.emit({ type: 'cashout', slot: id, at, payout, stake: bet.stake });
  }

  private setBalance(balance: number): void {
    saved.set('balance', balance);
    this.store.set({ balance });
  }

  private patch(id: SlotId, p: Partial<Slot>): void {
    const slots = this.store.get().slots.map((x, i) => (i === id ? { ...x, ...p } : x)) as [Slot, Slot];
    this.store.set({ slots });
  }
}
