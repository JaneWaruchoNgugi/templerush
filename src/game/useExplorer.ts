import { useEffect, useState } from 'react';
import { ExplorerAnimator, type ExplorerState, type ExplorerAnimatorOptions } from './ExplorerAnimator';

/** Loads the explorer sheets once and tracks the current animation state for the UI. */
export function useExplorer(baseUrl: string, options?: ExplorerAnimatorOptions) {
  const [animator, setAnimator] = useState<ExplorerAnimator | null>(null);
  const [state, setState] = useState<ExplorerState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    ExplorerAnimator.load(baseUrl, options, { onStateChange: (to) => !cancelled && setState(to) })
      .then((a) => {
        if (cancelled) return;
        setAnimator(a);
        setState(a.state);
      })
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
    };
    // options are read once on load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseUrl]);

  return { animator, state, error };
}
