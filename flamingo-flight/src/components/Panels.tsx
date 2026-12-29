import { useEffect, useRef, useState } from 'react';
import { MAX_BET, MAX_MULTIPLIER, MIN_BET, RTP, START_BALANCE, money, times } from '../engine/config';
import { crashPointFor } from '../engine/rounds';
import { settings, type Settings } from '../engine/settings';
import { sha256 } from '../engine/sha256';
import { audio, engine, useFlight, useSettings } from '../game';
import { CloseIcon } from './icons';

export type PanelName = 'History' | 'Rules' | 'Settings';

export default function Panel({ name, onClose }: { name: PanelName; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={name} onCancel={(e) => (e.preventDefault(), onClose())} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="sheet">
        <header><h2>{name}</h2><button className="icon" aria-label="Close" onClick={onClose}><CloseIcon /></button></header>
        <div className="sheet-body">{name === 'History' ? <History /> : name === 'Rules' ? <Rules /> : <SettingsForm />}</div>
      </div>
    </dialog>
  );
}

function History() {
  const items = useFlight((s) => s.history);
  const [open, setOpen] = useState<number | null>(null);
  if (!items.length) return <p>Your bets will show here after your first flight. Place one before the next take-off.</p>;
  const net = items.reduce((n, h) => n + h.payout - h.stake, 0);
  return (
    <>
      <p>Last {items.length} bets: <b className={net < 0 ? 'bad' : 'good'}>{net < 0 ? '−' : '+'}{money(Math.abs(net))}</b></p>
      <ul className="history">
        {items.map((h) => (
          <li key={h.id}>
            <button aria-expanded={open === h.id} onClick={() => setOpen(open === h.id ? null : h.id)}>
              <span>{new Date(h.time).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })}</span>
              <span>{money(h.stake)}</span>
              <span>{h.cashedAt ? `Out at ${times(h.cashedAt)}` : `Flew at ${times(h.crashPoint)}`}</span>
              <b className={h.cashedAt ? 'good' : 'bad'}>{h.cashedAt ? `+${money(h.payout - h.stake)}` : `−${money(h.stake)}`}</b>
            </button>
            {open === h.id && <Proof hash={h.hash} seed={h.seed} crash={h.crashPoint} />}
          </li>
        ))}
      </ul>
    </>
  );
}
function Proof({ hash, seed, crash }: { hash: string; seed: string; crash: number }) {
  const ok = sha256(seed) === hash && crashPointFor(seed) === crash;
  return (
    <dl>
      <dt>Flew away at</dt><dd>{times(crash)}</dd>
      <dt>Code shown before take-off</dt><dd>{hash}</dd>
      <dt>Seed revealed afterwards</dt><dd>{seed}</dd>
      <dt>Check</dt><dd className={ok ? 'good' : 'bad'}>{ok ? 'The seed matches the code and gives this result.' : 'The seed does not match this result.'}</dd>
    </dl>
  );
}

function Rules() {
  const hash = useFlight((s) => s.hash);
  return (
    <>
      <p>Place one or two bets before the flamingo takes off from Lake Nakuru. The multiplier climbs from 1.00x for as long as it stays in view. Cash out before it flies away and you receive your bet times the multiplier. If it flies away first, the bet is lost.</p>
      <h3>Good to know</h3>
      <ul>
        <li>Bets run from KSh {MIN_BET} to KSh {MAX_BET.toLocaleString('en-KE')} each.</li>
        <li>You are charged at take-off. Until then you can cancel for free.</li>
        <li>Auto cash-out pays at exactly the multiplier you set, if the flight reaches it.</li>
        <li>While a flight is in the air, a new bet waits for the next one.</li>
        <li>A flight can end at 1.00x, the moment it starts. The highest possible is {MAX_MULTIPLIER.toLocaleString('en-KE')}x.</li>
      </ul>
      <h3>Your chances</h3>
      <p>The chance of reaching a multiplier is {RTP * 100}% divided by it. No target beats another: over time, every one returns about {RTP * 100}% of what is bet, so the house keeps {Math.round((1 - RTP) * 100)}%.</p>
      <table><thead><tr><th>Reaches</th><th>Chance</th></tr></thead><tbody>
        {[1.2, 1.5, 2, 5, 10, 100].map((x) => <tr key={x}><td>{times(x)}</td><td>{((RTP / x) * 100).toFixed(1)}%</td></tr>)}
      </tbody></table>
      <h3>Checking a result</h3>
      <p>Each result is fixed before take-off and its code is published here. Afterwards, tap a bet in History to see the seed behind it.</p>
      <p className="hash">Code for this flight: {hash}</p>
      <h3>Demo</h3>
      <p>This is a demo with play money. It pays out nothing and takes no payments. Betting is for adults aged 18 and over.</p>
    </>
  );
}

function SettingsForm() {
  const s = useSettings((x) => x);
  const [done, setDone] = useState(false);
  const row = (key: 'sound' | 'music' | 'haptics' | 'calm', label: string, hint?: string) => (
    <label className="switch row">
      <span>{label}{hint && <small>{hint}</small>}</span>
      <input type="checkbox" checked={s[key]} onChange={(e) => settings.set({ [key]: e.target.checked } as Partial<Settings>)} /><i />
    </label>
  );
  return (
    <>
      {row('sound', 'Sound effects')}
      {row('music', 'Music')}
      <label className="row">Volume<input type="range" min="0" max="1" step="0.05" value={s.volume} onChange={(e) => settings.set({ volume: Number(e.target.value) })} /></label>
      {row('haptics', 'Vibration', 'On phones that support it')}
      {row('calm', 'Calm scene', 'Less motion and no particles')}
      <div className="row">
        <span>Demo balance<small>Goes back to {money(START_BALANCE)} and cancels waiting bets</small></span>
        <button className="plain" onClick={() => (audio.click(), engine.refill(), setDone(true))}>{done ? 'Balance reset' : 'Reset balance'}</button>
      </div>
    </>
  );
}
