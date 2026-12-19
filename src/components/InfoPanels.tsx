import { STEPS, formatMultiplier, multiplierAt } from '../game/engine/config';
import { useGame } from '../hooks/useGame';

export default function InfoPanels() {
  const step = useGame((s) => (s.round && s.round.result !== 'lost' ? s.round.step : 0));
  const done = step >= STEPS;
  return (
    <section className="hud-info" aria-label="Round progress">
      <div className="panel info progress">
        <div className="label">TEMPLE PROGRESS</div>
        <div className="value gold">
          {step} / {STEPS}
        </div>
        <ol className="dots" aria-label={`${step} of ${STEPS} platforms reached`}>
          {Array.from({ length: STEPS }, (_, i) => (
            <li key={i} className={i < step ? 'on' : i === step && !done ? 'next' : ''} />
          ))}
        </ol>
      </div>
      <div className="panel info current">
        <div className="label">CURRENT MULTIPLIER</div>
        <div className="value big gold" key={step}>
          {formatMultiplier(multiplierAt(step))}
        </div>
      </div>
      <div className="panel info next">
        <div className="label">NEXT LEAP PAYS</div>
        <div className="value green">{done ? 'MAX' : formatMultiplier(multiplierAt(step + 1))}</div>
      </div>
    </section>
  );
}
