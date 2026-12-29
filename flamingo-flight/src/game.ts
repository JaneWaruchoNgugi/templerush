import { useRef, useSyncExternalStore } from 'react';
import { Audio } from './audio';
import { FlightEngine, type FlightState } from './engine/FlightEngine';
import { settings, type Settings } from './engine/settings';
import type { Store } from './engine/store';

export const engine = new FlightEngine();
export const audio = new Audio();

// Keeps rounds and auto cash-outs moving when the canvas isn't painting (hidden tab, art still loading).
window.setInterval(() => engine.tick(), 100);

engine.on((e) => {
  audio.on(e);
  if (e.type === 'cashout' && settings.get().haptics) navigator.vibrate?.(30);
  if (e.type === 'away' && e.lost && settings.get().haptics) navigator.vibrate?.([60, 40, 60]);
});

function useStore<S extends object, T>(store: Store<S>, pick: (s: S) => T): T {
  const cache = useRef<T | undefined>(undefined);
  const get = () => {
    const v = pick(store.get());
    if (!Object.is(cache.current, v)) cache.current = v;
    return cache.current as T;
  };
  return useSyncExternalStore(store.subscribe, get, get);
}
/** Select primitives or stable references only. */
export const useFlight = <T,>(pick: (s: FlightState) => T) => useStore(engine.store, pick);
export const useMultiplier = () => useStore(engine.live, (s) => s.multiplier);
export const useSettings = <T,>(pick: (s: Settings) => T) => useStore(settings, pick);
