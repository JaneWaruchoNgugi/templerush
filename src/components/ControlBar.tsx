import { useEffect } from 'react';
import { engine } from '../game';
import { audio } from '../game/audio/AudioManager';
import { BET_PRESETS, CURRENCY, formatAmount, formatMoney } from '../game/engine/config';
import { useGame } from '../hooks/useGame';
import { Chevrons, CoinStack } from './Icons';

function BetPanel() {
  const { bet, balance, phase } = useGame((s) => ({ bet: s.bet, balance: s.balance, phase: s.phase }));
  const locked = phase !== 'ready';
  const max = Math.min(balance, 5000);
  const click = (fn: () => void) => () => {
    audio.unlock();
    audio.play('click');
    fn();
  };
  return (
    <div className={`panel bet${locked ? ' locked' : ''}`}>
      <div className="label tab">YOUR BET</div>
      <div className="bet-row">
        <button className="circle minus" aria-label="Lower bet" disabled={locked || bet <= 1} onClick={click(() => engine.stepBet(-1))}>
          −
        </button>
        <output className="bet-value" aria-live="polite">
          {formatAmount(bet)}
        </output>
        <button className="circle plus" aria-label="Raise bet" disabled={locked || bet >= max} onClick={click(() => engine.stepBet(1))}>
          +
        </button>
      </div>
      <div className="presets" role="group" aria-label="Quick bets">
        {BET_PRESETS.map((v) => (
          <button key={v} className={bet === v ? 'on' : ''} aria-pressed={bet === v} aria-label={`Bet ${CURRENCY} ${v}`} disabled={locked || v > balance} onClick={click(() => engine.setBet(v))}>
            {v}
          </button>
        ))}
      </div>
    </div>
  );
}

function CashOutButton() {
  const { phase, value } = useGame((s) => ({
    phase: s.phase,
    value: s.phase === 'active' && s.round && s.round.step >= 1 ? engine.cashOutValue : 0,
  }));
  const enabled = phase === 'active' && value > 0;
  return (
    <button className="cashout" disabled={!enabled} onClick={() => { audio.unlock(); void engine.cashOut(); }} aria-label={enabled ? `Cash out ${formatMoney(value)}` : 'Cash out (available after your first safe leap)'}>
      <CoinStack size="calc(var(--u) * 56)" />
      <span className="cash-text">
        <span className="cash-title">CASH OUT</span>
        <span className="cash-amount">{enabled ? formatAmount(value) : `${CURRENCY} —`}</span>
      </span>
    </button>
  );
}

function LeapButton() {
  const { phase, bet, balance } = useGame((s) => ({ phase: s.phase, bet: s.bet, balance: s.balance }));
  const busy = phase === 'leaping' || phase === 'settling';
  const broke = phase === 'ready' && bet > balance;
  const disabled = busy || broke;
  const sub = phase === 'ready' ? (broke ? 'Balance too low' : `Start · ${formatAmount(bet)}`) : phase === 'active' ? 'Next platform' : '';
  return (
    <button className={`leap${busy ? ' busy' : ''}`} disabled={disabled} aria-busy={busy} onClick={() => { audio.unlock(); void engine.leap(); }}>
      <Chevrons size="calc(var(--u) * 46)" />
      <span className="leap-title">LEAP</span>
      {sub && <span className="leap-sub">{sub}</span>}
    </button>
  );
}

export default function ControlBar() {
  // keyboard: Space / Enter = leap, C = cash out
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('dialog, input, select, textarea')) return;
      if (e.code === 'Space') {
        e.preventDefault();
        audio.unlock();
        void engine.leap();
      } else if (e.key === 'c' || e.key === 'C') {
        void engine.cashOut();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <section className="hud-controls" aria-label="Bet and actions">
      <BetPanel />
      <CashOutButton />
      <LeapButton />
    </section>
  );
}
