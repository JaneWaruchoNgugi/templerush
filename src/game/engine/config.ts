/** Game rules. Shared by the engine (logic) and the UI (display). */

export const CURRENCY = 'KSh';
export const STEPS = 15;
export const START_BALANCE = 1000;

/** Multiplier paid when cashing out after landing on step k (index k-1). */
export const MULTIPLIERS = [1.05, 1.25, 1.5, 1.85, 2.3, 2.9, 3.7, 4.8, 6.3, 8.3, 11, 15, 20.5, 28, 40] as const;

/**
 * Return to player of the demo outcome model. The chance of reaching step k is RTP / multiplier(k),
 * so cashing out at any step has the same expected value: RTP × stake.
 */
export const RTP = 0.96;

/** Chance that the leap onto step k (1-based) succeeds, given the explorer is on step k-1. */
export function stepSuccessChance(k: number): number {
  const reach = (i: number) => (i === 0 ? 1 : RTP / MULTIPLIERS[i - 1]);
  return reach(k) / reach(k - 1);
}

export const BET_PRESETS = [1, 10, 50, 100] as const;
/** Values the − / + buttons step through. */
export const BET_LADDER = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000] as const;
export const MIN_BET = 1;
export const MAX_BET = 5000;

export function multiplierAt(step: number): number {
  return step <= 0 ? 1 : MULTIPLIERS[Math.min(step, STEPS) - 1];
}

export function formatMoney(v: number): string {
  return `${CURRENCY} ${v.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatAmount(v: number): string {
  return `${CURRENCY} ${Number.isInteger(v) ? v.toLocaleString('en-KE') : v.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatMultiplier(m: number): string {
  return `${m.toFixed(2)}x`;
}
