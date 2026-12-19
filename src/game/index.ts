import { GameEngine } from './engine/GameEngine';
import { DemoOutcomeProvider } from './engine/outcome';
import { DemoWallet, safeStorage } from './engine/wallet';

/**
 * Demo wiring: browser wallet and browser outcomes. For real-money play, swap these two for
 * implementations that call the game server, which owns the balance and decides every leap.
 */
export const wallet = new DemoWallet();
export const engine = new GameEngine(wallet, new DemoOutcomeProvider(), safeStorage());
