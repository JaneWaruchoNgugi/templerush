import { times } from '../engine/config';
import { useFlight } from '../game';

export default function Flock() {
  const flock = useFlight((s) => s.flock);
  const phase = useFlight((s) => s.phase);
  const out = flock.filter((p) => p.out).length;
  return (
    <aside className="flock" aria-label="Other players">
      <header>
        <h2>The flock</h2>
        <span>{phase === 'boarding' ? `${flock.length} betting` : `${out} of ${flock.length} cashed out`}</span>
      </header>
      <ul>
        {flock.map((p) => (
          <li key={p.name} data-state={p.out ? 'out' : phase === 'away' ? 'lost' : 'in'}>
            <span>{p.name}</span>
            <span className="num">{p.stake}</span>
            <span className="num at">{p.out ? times(p.target) : phase === 'away' ? 'Lost' : ''}</span>
            <span className="num pay">{p.out ? Math.round(p.stake * p.target).toLocaleString('en-KE') : ''}</span>
          </li>
        ))}
      </ul>
      <p>Simulated players, amounts in KSh. This is a demo.</p>
    </aside>
  );
}
