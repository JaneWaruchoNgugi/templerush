import { stepSuccessChance } from './config';

/**
 * Decides whether a leap succeeds. In production this must be a call to the game server,
 * which settles the wager and returns a signed result; the browser must never decide real-money outcomes.
 */
export interface OutcomeProvider {
  /** Leap from step `from` to step `from + 1` in round `roundId`. */
  leap(roundId: string, from: number): Promise<{ success: boolean }>;
}

/** Demo-only outcomes from the browser's cryptographic RNG, using the published step chances. */
export class DemoOutcomeProvider implements OutcomeProvider {
  async leap(_roundId: string, from: number): Promise<{ success: boolean }> {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const roll = buf[0] / 2 ** 32;
    return { success: roll < stepSuccessChance(from + 1) };
  }
}
