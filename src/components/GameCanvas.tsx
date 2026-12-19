import { memo, useEffect, useRef, useState } from 'react';
import { engine } from '../game';
import { SceneRenderer } from '../game/scene/SceneRenderer';

/** Hosts the canvas scene and connects it to the engine. Never re-renders on game state changes. */
function GameCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const scene = new SceneRenderer(canvas);
    const fit = () => scene.resize(canvas.clientWidth, canvas.clientHeight);
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);
    fit();
    let alive = true;
    scene
      .load()
      .then(() => {
        if (!alive) return;
        engine.setPresenter(scene);
        setLoaded(true);
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    scene.start();
    return () => {
      alive = false;
      engine.setPresenter(null);
      ro.disconnect();
      scene.destroy();
    };
  }, []);

  return (
    <>
      <canvas ref={ref} className="scene" aria-label="The explorer on floating jungle platforms" />
      {!loaded && <div className="loading">{error ? `Could not load the game art: ${error}` : 'Loading the jungle…'}</div>}
    </>
  );
}

export default memo(GameCanvas);
