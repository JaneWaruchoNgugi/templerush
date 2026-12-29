import { useRef, useState } from 'react';
import { MAX_BET, MIN_AUTO, MIN_BET, QUICK_BETS, money, times } from '../engine/config';
import type { SlotId } from '../engine/FlightEngine';
import { saved } from '../engine/store';
import { audio, engine, useFlight, useMultiplier } from '../game';

const step = (v: number) => (v < 100 ? 10 : v < 500 ? 50 : 100);

export default function BetPanel({ id }: { id: SlotId }) {
  const init = saved.get(`panel${id}`, { stake: '100', auto: '2.00', autoOn: false });
  const [stake, setStake] = useState(init.stake);
  const [auto, setAuto] = useState(init.auto);
  const [autoOn, setAutoOn] = useState(init.autoOn);
  const [error, setError] = useState<string | null>(null);
  const slot = useFlight((s) => s.slots[id]);
  const phase = useFlight((s) => s.phase);
  const flying = phase === 'flying' && slot.live !== null && slot.live.cashedAt === null;
  const locked = flying || slot.next !== null;
  const value = Number(stake);

  const change = (v: number) => {
    setError(null);
    setStake(String(Math.max(MIN_BET, Math.min(MAX_BET, Math.round(v || 0)))));
  };
  const cashedAt = useRef(-1e9);
  const act = () => {
    // The button changes under the finger after a cash-out; don't let the same tap place a new bet.
    if (performance.now() - cashedAt.current < 450) return;
    audio.click();
    if (flying) {
      if (engine.cashOut(id)) cashedAt.current = performance.now();
    } else if (slot.next) engine.cancel(id);
    else {
      const e = engine.place(id, { stake: value, auto: autoOn ? Number(auto) : null });
      setError(e);
      if (!e) saved.set(`panel${id}`, { stake, auto, autoOn });
    }
  };

  return (
    <section className="bet" aria-label={`Bet ${id + 1}`}>
      <div className="stake">
        <label htmlFor={`stake${id}`}>Bet {id + 1}</label>
        <div className="stepper">
          <button aria-label="Lower the bet" disabled={locked || value <= MIN_BET} onClick={() => change(value - step(value - 1))}>−</button>
          <span>KSh</span>
          <input id={`stake${id}`} inputMode="numeric" value={stake} disabled={locked} onChange={(e) => (setError(null), setStake(e.target.value.replace(/\D/g, '').slice(0, 5)))} />
          <button aria-label="Raise the bet" disabled={locked || value >= MAX_BET} onClick={() => change(value + step(value))}>+</button>
        </div>
        <div className="quick">
          {QUICK_BETS.map((q) => (
            <button key={q} disabled={locked} aria-pressed={value === q} onClick={() => change(q)}>{q}</button>
          ))}
          <button disabled={locked} onClick={() => change(Math.floor(engine.available()))}>Max</button>
        </div>
      </div>
      <Action flying={flying} stake={slot.live?.stake ?? 0} queued={slot.next?.stake ?? null} phase={phase} value={value} onPress={act} />
      <div className="auto">
        <label className="switch">
          <input type="checkbox" checked={autoOn} disabled={locked} onChange={(e) => setAutoOn(e.target.checked)} />
          <i /> Auto cash-out at
        </label>
        <span className="auto-at" data-off={!autoOn}>
          <input aria-label={`Auto cash-out multiplier for bet ${id + 1}`} inputMode="decimal" value={auto} disabled={locked || !autoOn}
            onChange={(e) => (setError(null), setAuto(e.target.value.replace(/[^\d.]/g, '').slice(0, 7)))}
            onBlur={() => setAuto(Math.max(MIN_AUTO, Number(auto) || 2).toFixed(2))} />x
        </span>
      </div>
      {error ? <p className="note bad" role="alert">{error}</p> : <Note id={id} />}
    </section>
  );
}

function Action({ flying, stake, queued, phase, value, onPress }: { flying: boolean; stake: number; queued: number | null; phase: string; value: number; onPress: () => void }) {
  if (flying) return <CashOut stake={stake} onPress={onPress} />;
  if (queued !== null)
    return <button className="act cancel" onClick={onPress}><b>Cancel bet</b><small>{phase === 'boarding' ? 'Waiting for take-off' : 'Placed for the next flight'}</small></button>;
  return <button className="act place" onClick={onPress}><b>{phase === 'boarding' ? 'Place bet' : 'Bet next flight'}</b><small>{money(value)}</small></button>;
}
function CashOut({ stake, onPress }: { stake: number; onPress: () => void }) {
  const m = useMultiplier();
  // pointerdown, because every tenth of a second counts here
  return <button className="act cash" onPointerDown={onPress} onClick={(e) => e.detail === 0 && onPress()}><b>Cash out</b><small>{money(Math.round(stake * m * 100) / 100)}</small></button>;
}
function Note({ id }: { id: SlotId }) {
  const live = useFlight((s) => s.slots[id].live);
  const phase = useFlight((s) => s.phase);
  if (live?.cashedAt) return <p className="note good">Cashed out at {times(live.cashedAt)}. You received {money(live.payout)}.</p>;
  if (live && phase === 'away') return <p className="note bad">It flew away with your {money(live.stake)}.</p>;
  if (live?.auto) return <p className="note">Cashes out by itself at {times(live.auto)}.</p>;
  return <p className="note" />;
}
