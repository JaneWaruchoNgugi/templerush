export const START_BALANCE = 1000;
export const MIN_BET = 10;
export const MAX_BET = 5000;
export const QUICK_BETS = [50, 100, 500];

/** Share of stakes returned to players on average, whatever multiplier they aim for. */
export const RTP = 0.97;
export const MAX_MULTIPLIER = 10_000;
export const MIN_AUTO = 1.01;

/** Multiplier = e^(GROWTH × seconds): 2x after about 7 s, 10x after 23 s. */
export const GROWTH = 0.1;
export const BOARDING_MS = 7000;
export const AWAY_MS = 3600;

export function multiplierAt(ms: number): number {
  return Math.min(MAX_MULTIPLIER, Math.floor(100 * Math.exp((GROWTH * Math.max(0, ms)) / 1000) + 1e-9) / 100);
}

export const money = (n: number): string =>
  `KSh ${n.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const times = (n: number): string => `${n.toFixed(2)}x`;
