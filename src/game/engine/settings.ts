import { Store } from './store';
import { safeStorage } from './wallet';

export interface Settings {
  sound: boolean;
  music: boolean;
  /** 'full' = parallax, birds, particles; 'reduced' = calmer scene and quicker moves. */
  animations: 'full' | 'reduced';
  /** Shorter leap animations. */
  fastLeaps: boolean;
  /** Vibrate on landings and falls (phones that support it). */
  haptics: boolean;
  musicVolume: number;
  soundVolume: number;
}

const KEY = 'templerush.settings';
const DEFAULTS: Settings = {
  sound: true,
  music: true,
  animations: 'full',
  fastLeaps: false,
  haptics: true,
  musicVolume: 0.5,
  soundVolume: 0.8,
};

function load(): Settings {
  const prefersReduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  try {
    const raw = safeStorage()?.getItem(KEY);
    if (raw) return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    /* ignore */
  }
  return { ...DEFAULTS, animations: prefersReduced ? 'reduced' : 'full' };
}

export const settingsStore = new Store<Settings>(load());
settingsStore.subscribe(() => {
  try {
    safeStorage()?.setItem(KEY, JSON.stringify(settingsStore.get()));
  } catch {
    /* ignore */
  }
});

export function updateSettings(patch: Partial<Settings>): void {
  settingsStore.set(patch);
}
