import { useEffect, useRef } from 'react';
import { BACKGROUND_URL, SPRITES_URL } from '../game/assets';
import { useExplorer } from '../game/useExplorer';

const W = 1280;
const H = 720;
const SCALE = 0.62;
const PADS = [
  { x: 250, y: 560 },
  { x: 760, y: 520 },
];
type Outcome = 'win' | 'fail';

function drawPlatform(ctx: CanvasRenderingContext2D, p: { x: number; y: number }) {
  ctx.fillStyle = '#7a6a4c';
  ctx.beginPath();
  ctx.moveTo(p.x - 130, p.y);
  ctx.lineTo(p.x + 130, p.y);
  ctx.lineTo(p.x + 95, p.y + 70);
  ctx.lineTo(p.x + 30, p.y + 120);
  ctx.lineTo(p.x - 40, p.y + 110);
  ctx.lineTo(p.x - 100, p.y + 70);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#5aa33a';
  ctx.fillRect(p.x - 132, p.y - 8, 264, 14);
  ctx.fillStyle = '#4a3b26';
  ctx.fillRect(p.x - 130, p.y + 6, 260, 6);
}

/** The explorer on two temple platforms, driven by ExplorerAnimator. */
export default function GameStage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { animator, state, error } = useExplorer(SPRITES_URL, { finalStage: 15 });
  const sim = useRef({ at: 0, pos: { ...PADS[0] }, leapT: 0, fallV: 0, outcome: null as Outcome | null });

  useEffect(() => {
    const cv = canvasRef.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    const bg = new Image();
    bg.src = BACKGROUND_URL;
    let raf = 0;
    let last = performance.now();

    const step = (dt: number) => {
      const a = animator;
      if (!a) return;
      const s = sim.current;
      const st = a.state;
      if (st === 'JUMP' || st === 'AIRBORNE' || st === 'LANDING') {
        const from = PADS[s.at];
        const to = PADS[1];
        const win = s.outcome === 'win';
        s.leapT = Math.min(1, s.leapT + dt / (win ? 900 : 700));
        const t = st === 'LANDING' ? 1 : s.leapT;
        const tx = win ? to.x : (from.x + to.x) / 2;
        s.pos.x = from.x + (tx - from.x) * t;
        s.pos.y = from.y + ((win ? to.y : from.y) - from.y) * t - Math.sin(Math.PI * t) * 190;
        if (st === 'LANDING' && win) {
          s.pos = { ...to };
          s.at = 1;
        }
      } else if (st === 'FALLING') {
        s.fallV += dt * 0.0016;
        s.pos.y += s.fallV * dt;
        s.pos.x += dt * 0.05;
        if (s.pos.y > H + 260) {
          s.at = 0;
          s.pos = { ...PADS[0] };
          a.reset();
        }
      }
    };

    const frame = (now: number) => {
      const dt = Math.min(50, now - last);
      last = now;
      animator?.update(dt);
      step(dt);
      if (bg.complete && bg.naturalWidth) ctx.drawImage(bg, 0, 0, W, H);
      else {
        ctx.fillStyle = '#264d33';
        ctx.fillRect(0, 0, W, H);
      }
      PADS.forEach((p) => drawPlatform(ctx, p));
      const { pos } = sim.current;
      const st = animator?.state;
      if (st && st !== 'FALLING' && st !== 'JUMP' && st !== 'AIRBORNE') {
        ctx.fillStyle = 'rgba(0,0,0,.28)';
        ctx.beginPath();
        ctx.ellipse(pos.x, pos.y + 2, 60, 12, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      animator?.draw(ctx, pos.x, pos.y, SCALE);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [animator]);

  const calm = state === 'IDLE' || state === 'BREATHING';
  const leap = (o: Outcome) => {
    if (!animator || !animator.leap()) return;
    Object.assign(sim.current, { outcome: o, leapT: 0, fallV: 0 });
    animator.resolveLeap(o === 'win' ? 'success' : 'fail');
  };
  const reset = () => {
    Object.assign(sim.current, { at: 0, pos: { ...PADS[0] } });
    animator?.reset();
  };

  return (
    <>
      <canvas ref={canvasRef} id="game" width={W} height={H} aria-label="The explorer on a temple platform" />
      <div className="controls">
        <button className="go" disabled={!calm || sim.current.at === 1} onClick={() => leap('win')}>
          Leap and land
        </button>
        <button className="bad" disabled={!calm || sim.current.at === 1} onClick={() => leap('fail')}>
          Leap and fall
        </button>
        <button disabled={!calm} onClick={() => animator?.cashout()}>
          Cash out
        </button>
        <button className="alt" disabled={!calm} onClick={() => animator?.completeStage(15)}>
          Clear stage 15
        </button>
        <button className="alt" onClick={reset}>
          Reset
        </button>
        <span className="status">
          {error ? `Could not load sprites: ${error}` : <>State: <b>{state ?? 'loading'}</b></>}
        </span>
      </div>
    </>
  );
}
