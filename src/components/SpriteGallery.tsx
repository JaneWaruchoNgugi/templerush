import { useEffect, useRef, useState } from 'react';
import { SPRITES_URL } from '../game/assets';
import type { SpriteAnimationMeta, SpriteManifest } from '../game/ExplorerAnimator';

function SheetCard({ meta }: { meta: SpriteAnimationMeta }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g) return;
    const img = new Image();
    img.src = SPRITES_URL + meta.image;
    const run = meta.frameCount * meta.frameDuration;
    const hold = meta.loop ? 0 : 500; // pause on the last frame of one-shots
    let raf = 0;
    const draw = (now: number) => {
      const f = Math.min(meta.frameCount - 1, Math.floor((now % (run + hold)) / meta.frameDuration));
      g.clearRect(0, 0, 256, 256);
      if (img.complete && img.naturalWidth) {
        g.drawImage(img, f * meta.frameWidth, 0, meta.frameWidth, meta.frameHeight, 0, 0, 256, 256);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [meta]);
  return (
    <div className="card">
      <canvas ref={ref} width={256} height={256} />
      <b>{meta.state}</b>
      <small>
        {meta.frameCount} frames · {meta.frameDuration} ms · {meta.loop ? 'loops' : 'one-shot'}
      </small>
    </div>
  );
}

/** Every sprite sheet looping on its own. */
export default function SpriteGallery() {
  const [metas, setMetas] = useState<SpriteAnimationMeta[]>([]);
  useEffect(() => {
    fetch(SPRITES_URL + 'explorer_sprites.json')
      .then((r) => r.json() as Promise<SpriteManifest>)
      .then((m) => setMetas(Object.values(m.animations)))
      .catch(() => setMetas([]));
  }, []);
  return (
    <div className="grid">
      {metas.map((m) => (
        <SheetCard key={m.name} meta={m} />
      ))}
    </div>
  );
}
