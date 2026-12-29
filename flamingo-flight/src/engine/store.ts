/** Tiny observable store, read by React through useSyncExternalStore. */
export class Store<T extends object> {
  private listeners = new Set<() => void>();
  constructor(private state: T) {}
  get = (): T => this.state;
  set(patch: Partial<T>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }
  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
}

/** localStorage that never throws. */
export const saved = {
  get<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(`flamingoflight.${key}`);
      return raw === null ? fallback : (JSON.parse(raw) as T);
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown): void {
    try {
      localStorage.setItem(`flamingoflight.${key}`, JSON.stringify(value));
    } catch {
      /* storage may be unavailable */
    }
  },
};
