import { MAX_MULTIPLIER, RTP } from './config';
import { sha256 } from './sha256';

export interface Round {
  /** Published before take-off, so the result can't be changed afterwards. */
  hash: string;
  /** Revealed after the round; sha256(seed) must equal `hash`. */
  seed: string;
  crashPoint: number;
}

/**
 * Where rounds come from. The demo draws them in the browser. A real-money game must keep the seed and
 * crash point on its server until the round ends, and settle every bet there.
 */
export interface RoundSource {
  next(): Round;
}

/** Turns a seed into the multiplier at which the flamingo flies away. P(crash ≥ x) = RTP / x. */
export function crashPointFor(seed: string): number {
  const r = parseInt(sha256(`${seed}:flight`).slice(0, 13), 16) / 2 ** 52;
  return Math.min(MAX_MULTIPLIER, Math.max(1, Math.floor((100 * RTP) / (1 - r)) / 100));
}

export class DemoRoundSource implements RoundSource {
  next(): Round {
    const seed = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
    return { seed, hash: sha256(seed), crashPoint: crashPointFor(seed) };
  }
}
