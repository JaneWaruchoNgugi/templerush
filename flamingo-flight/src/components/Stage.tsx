import { useEffect, useRef, useState } from 'react';
import { BOARDING_MS, money, times } from '../engine/config';
import type { FlightEvent } from '../engine/FlightEngine';
import { engine, useFlight, useMultiplier } from '../game';
import { loadImages } from '../scene/assets';
import { FlightScene } from '../scene/FlightScene';

export default function Stage() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [art, setArt] = useState<'loading' | 'ready' | 'failed'>('loading');
  const phase = useFlight((s) => s.phase);

  useEffect(() => {
    let scene: FlightScene | null = null;
    let gone = false;
    loadImages().then(
      (img) => {
        if (gone || !canvas.current) return;
        scene = new FlightScene(canvas.current, img, engine);
        setArt('ready');
      },
      () => !gone && setArt('failed'),
    );
    return () => {
      gone = true;
      scene?.destroy();
    };
  }, []);

  return (
    <section className="stage" data-phase={phase} aria-label="Flight">
      <canvas ref={canvas} />
      {art === 'loading' && <p className="art-note">Waking the flock…</p>}
      {art === 'failed' && <p className="art-note">The pictures didn’t load. Check your connection and reload the page. Bets still work.</p>}
      {phase === 'boarding' ? <Countdown /> : <Readout away={phase === 'away'} />}
      <Wins />
    </section>
  );
}

function Countdown() {
  const [left, setLeft] = useState(BOARDING_MS);
  useEffect(() => {
    const id = window.setInterval(() => setLeft(Math.max(0, BOARDING_MS - engine.elapsed())), 50);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div className="hud">
      <p className="hud-label">Place your bets. Takes off in</p>
      <p className="count">{(left / 1000).toFixed(1)}s</p>
      <div className="bar"><i style={{ transform: `scaleX(${left / BOARDING_MS})` }} /></div>
    </div>
  );
}

function Readout({ away }: { away: boolean }) {
  const m = useMultiplier();
  return (
    <div className={`hud ${away ? 'is-away' : ''}`}>
      {away && <p className="hud-label">The flamingo flew away at</p>}
      <p className="mult" aria-live={away ? 'polite' : 'off'}>
        {[...m.toFixed(2)].map((ch, i) => <span key={i} className={ch === '.' ? 'dot' : 'digit'}>{ch}</span>)}
        <span className="x">x</span>
      </p>
    </div>
  );
}

type Win = Extract<FlightEvent, { type: 'cashout' }> & { key: number };
function Wins() {
  const [wins, setWins] = useState<Win[]>([]);
  useEffect(() => {
    let key = 0;
    return engine.on((e) => {
      if (e.type !== 'cashout') return;
      const w = { ...e, key: key++ };
      setWins((x) => [...x, w]);
      window.setTimeout(() => setWins((x) => x.filter((y) => y !== w)), 3200);
    });
  }, []);
  return (
    <div className="wins" role="status">
      {wins.map((w) => (
        <p key={w.key}>Cashed out at {times(w.at)} <b>{money(w.payout)}</b></p>
      ))}
    </div>
  );
}
