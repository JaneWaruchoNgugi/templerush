import { BET_LADDER, MAX_BET, MIN_BET, STEPS, multiplierAt } from './config';
import type { OutcomeProvider } from './outcome';
import { Store } from './store';
import type { Wallet } from './wallet';

export type Phase =
  | 'ready' //       no round running: LEAP starts one
  | 'leaping' //     a leap is being resolved and animated
  | 'active' //      standing on a platform mid-round: LEAP or CASH OUT
  | 'settling'; //   cash-out, victory or fall animation playing

export type RoundResult = 'cashed' | 'lost' | 'completed';

export interface Round {
  id: string;
  stake: number;
  step: number;
  result: RoundResult | null;
  payout: number;
}

export interface HistoryEntry {
  id: string;
  time: number;
  bet: number;
  step: number;
  multiplier: number;
  payout: number;
  result: RoundResult;
}

export interface GameState {
  balance: number;
  bet: number;
  phase: Phase;
  round: Round | null;
  history: HistoryEntry[];
  /** Short message for the player after a round ends. */
  notice: { kind: 'win' | 'loss' | 'info'; text: string; at: number } | null;
}

/** What the scene does when the engine moves. Every call resolves when its animation is done. */
export interface Presenter {
  startRound(): Promise<void>;
  leap(toStep: number, success: boolean): Promise<void>;
  cashOut(step: number, payout: number): Promise<void>;
  victory(payout: number): Promise<void>;
}

const noPresenter: Presenter = {
  startRound: async () => {},
  leap: async () => {},
  cashOut: async () => {},
  victory: async () => {},
};

const HISTORY_KEY = 'templerush.history';

/**
 * Round logic for Temple Rush. No UI code here: the React layer reads `store`, the canvas scene
 * implements `Presenter`. Money moves only through the Wallet, outcomes only through the OutcomeProvider.
 */
export class GameEngine {
  readonly store: Store<GameState>;
  private presenter: Presenter = noPresenter;

  constructor(
    private readonly wallet: Wallet,
    private readonly outcomes: OutcomeProvider,
    private readonly storage: Storage | null = null,
  ) {
    this.store = new Store<GameState>({
      balance: wallet.balance(),
      bet: Math.min(100, Math.max(MIN_BET, Math.floor(wallet.balance()))),
      phase: 'ready',
      round: null,
      history: this.loadHistory(),
      notice: null,
    });
  }

  setPresenter(p: Presenter | null): void {
    this.presenter = p ?? noPresenter;
  }

  get state(): GameState {
    return this.store.get();
  }

  // ------------------------------------------------------------------ betting

  get canChangeBet(): boolean {
    return this.state.phase === 'ready';
  }

  get maxBet(): number {
    return Math.max(0, Math.min(MAX_BET, Math.floor(this.state.balance)));
  }

  setBet(amount: number): void {
    if (!this.canChangeBet) return;
    const v = Math.round(amount);
    this.store.set({ bet: Math.max(MIN_BET, Math.min(v, Math.max(MIN_BET, this.maxBet))) });
  }

  stepBet(dir: 1 | -1): void {
    const { bet } = this.state;
    const ladder = BET_LADDER.filter((v) => v <= Math.max(MIN_BET, this.maxBet));
    const next = dir > 0 ? ladder.find((v) => v > bet) ?? ladder[ladder.length - 1] : [...ladder].reverse().find((v) => v < bet) ?? ladder[0];
    this.setBet(next);
  }

  // ------------------------------------------------------------------ play

  get canLeap(): boolean {
    const { phase, bet, balance } = this.state;
    if (phase === 'active') return true;
    return phase === 'ready' && bet >= MIN_BET && bet <= balance;
  }

  get canCashOut(): boolean {
    const r = this.state.round;
    return this.state.phase === 'active' && !!r && r.step >= 1;
  }

  /** Potential cash-out right now (0 when not available). */
  get cashOutValue(): number {
    const r = this.state.round;
    return this.canCashOut && r ? round2(r.stake * multiplierAt(r.step)) : 0;
  }

  /** LEAP: starts a round when none is running, otherwise jumps to the next platform. */
  async leap(): Promise<void> {
    if (!this.canLeap) return;
    let round = this.state.round;
    if (this.state.phase === 'ready') {
      const stake = this.state.bet;
      this.wallet.debit(stake);
      round = { id: newId(), stake, step: 0, result: null, payout: 0 };
      this.store.set({ phase: 'leaping', round, balance: this.wallet.balance(), notice: null });
      await this.presenter.startRound();
    } else {
      this.store.set({ phase: 'leaping', notice: null });
    }
    if (!round) return;

    let success: boolean;
    try {
      ({ success } = await this.outcomes.leap(round.id, round.step));
    } catch {
      // the leap was never resolved: the explorer stays where she is
      this.store.set({ phase: 'active', notice: { kind: 'info', text: 'Connection problem. Try the leap again.', at: Date.now() } });
      return;
    }
    const toStep = round.step + 1;
    await this.presenter.leap(toStep, success);

    if (!success) {
      const done: Round = { ...round, result: 'lost', payout: 0 };
      this.store.set({ phase: 'settling', round: done });
      this.record(done);
      this.store.set({
        phase: 'ready',
        notice: { kind: 'loss', text: `The leap failed. ${fmt(round.stake)} lost.`, at: Date.now() },
      });
      return;
    }

    const advanced: Round = { ...round, step: toStep };
    if (toStep < STEPS) {
      this.store.set({ phase: 'active', round: advanced });
      return;
    }
    // reached the final platform: the round pays out in full
    const payout = round2(advanced.stake * multiplierAt(STEPS));
    this.wallet.credit(payout);
    const done: Round = { ...advanced, result: 'completed', payout };
    this.store.set({ phase: 'settling', round: done, balance: this.wallet.balance() });
    this.record(done);
    await this.presenter.victory(payout);
    this.store.set({ phase: 'ready', notice: { kind: 'win', text: `Temple conquered! You won ${fmt(payout)}.`, at: Date.now() } });
  }

  async cashOut(): Promise<void> {
    if (!this.canCashOut) return;
    const r = this.state.round!;
    const payout = this.cashOutValue;
    this.wallet.credit(payout);
    const done: Round = { ...r, result: 'cashed', payout };
    this.store.set({ phase: 'settling', round: done, balance: this.wallet.balance() });
    this.record(done);
    await this.presenter.cashOut(r.step, payout);
    this.store.set({ phase: 'ready', notice: { kind: 'win', text: `Cashed out ${fmt(payout)}.`, at: Date.now() } });
  }

  clearNotice(): void {
    this.store.set({ notice: null });
  }

  clearHistory(): void {
    this.store.set({ history: [] });
    this.saveHistory([]);
  }

  /** Refresh the balance from the wallet (e.g. after a demo top-up). */
  syncBalance(): void {
    this.store.set({ balance: this.wallet.balance() });
    if (this.state.bet > this.maxBet) this.setBet(this.maxBet);
  }

  // ------------------------------------------------------------------ history

  private record(r: Round): void {
    const entry: HistoryEntry = {
      id: r.id,
      time: Date.now(),
      bet: r.stake,
      step: r.step,
      multiplier: r.result === 'lost' ? 0 : multiplierAt(r.step),
      payout: r.payout,
      result: r.result!,
    };
    const history = [entry, ...this.state.history].slice(0, 100);
    this.store.set({ history });
    this.saveHistory(history);
  }

  private loadHistory(): HistoryEntry[] {
    try {
      const raw = this.storage?.getItem(HISTORY_KEY);
      const list = raw ? (JSON.parse(raw) as HistoryEntry[]) : [];
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  private saveHistory(h: HistoryEntry[]): void {
    try {
      this.storage?.setItem(HISTORY_KEY, JSON.stringify(h));
    } catch {
      /* ignore */
    }
  }
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Date.now()) + Math.random();
}
function fmt(v: number): string {
  return `KSh ${v.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
