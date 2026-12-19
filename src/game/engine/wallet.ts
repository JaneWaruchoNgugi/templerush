import { START_BALANCE } from './config';

/** Wallet the engine debits and credits. Production: server-side ledger. */
export interface Wallet {
  balance(): number;
  debit(amount: number): void;
  credit(amount: number): void;
}

const KEY = 'templerush.demoBalance';

/** Demo balance kept in this browser only. */
export class DemoWallet implements Wallet {
  private value: number;
  constructor(private readonly storage: Storage | null = safeStorage()) {
    const saved = Number(this.storage?.getItem(KEY));
    this.value = Number.isFinite(saved) && saved > 0 ? saved : START_BALANCE;
  }
  balance(): number {
    return this.value;
  }
  debit(amount: number): void {
    if (amount > this.value + 1e-9) throw new Error('Insufficient balance');
    this.set(this.value - amount);
  }
  credit(amount: number): void {
    this.set(this.value + amount);
  }
  reset(): void {
    this.set(START_BALANCE);
  }
  private set(v: number) {
    this.value = Math.round(v * 100) / 100;
    try {
      this.storage?.setItem(KEY, String(this.value));
    } catch {
      /* storage may be unavailable */
    }
  }
}

export function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
