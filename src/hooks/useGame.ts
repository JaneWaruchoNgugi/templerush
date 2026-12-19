import { useRef, useSyncExternalStore } from 'react';
import { engine } from '../game';
import type { GameState } from '../game/engine/GameEngine';
import { settingsStore, type Settings } from '../game/engine/settings';
import type { Store } from '../game/engine/store';

function shallowEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** Subscribe to a slice of a store; re-renders only when that slice changes (shallow compare). */
function useStoreSelector<S, T>(store: Store<S>, selector: (s: S) => T): T {
  const cache = useRef<{ value: T } | null>(null);
  const get = () => {
    const next = selector(store.get());
    if (cache.current && shallowEqual(cache.current.value, next)) return cache.current.value;
    cache.current = { value: next };
    return next;
  };
  return useSyncExternalStore(store.subscribe, get, get);
}

export const useGame = <T,>(selector: (s: GameState) => T): T => useStoreSelector(engine.store, selector);
export const useSettings = <T,>(selector: (s: Settings) => T): T => useStoreSelector(settingsStore, selector);
