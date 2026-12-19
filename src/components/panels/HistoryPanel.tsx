import { engine } from '../../game';
import { formatMoney, formatMultiplier } from '../../game/engine/config';
import { useGame } from '../../hooks/useGame';

const RESULT = { cashed: 'Cashed out', completed: 'Temple conquered', lost: 'Fell' } as const;

export default function HistoryPanel() {
  const history = useGame((s) => s.history);
  if (!history.length) return <p className="empty">No rounds yet. Press LEAP to start your first round.</p>;
  const won = history.reduce((a, h) => a + h.payout - h.bet, 0);
  return (
    <>
      <p className="summary">
        {history.length} round{history.length === 1 ? '' : 's'} · net <b className={won >= 0 ? 'pos' : 'neg'}>{won >= 0 ? '+' : '−'}{formatMoney(Math.abs(won))}</b>
      </p>
      <div className="scroll">
        <table className="history">
          <thead>
            <tr>
              <th>Time</th>
              <th>Bet</th>
              <th>Platforms</th>
              <th>Multiplier</th>
              <th>Payout</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            {history.map((h) => (
              <tr key={h.id} className={h.result === 'lost' ? 'loss' : 'win'}>
                <td>{new Date(h.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td>
                <td>{formatMoney(h.bet)}</td>
                <td>{h.step} / 15</td>
                <td>{h.result === 'lost' ? '—' : formatMultiplier(h.multiplier)}</td>
                <td>{formatMoney(h.payout)}</td>
                <td>
                  <span className={`pill ${h.result === 'lost' ? 'loss' : 'win'}`}>{h.result === 'lost' ? 'Loss' : 'Win'}</span> {RESULT[h.result]}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="text-btn" onClick={() => engine.clearHistory()}>
        Clear history
      </button>
    </>
  );
}
