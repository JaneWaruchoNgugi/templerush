import { MULTIPLIERS, RTP, STEPS, formatMultiplier, stepSuccessChance } from '../../game/engine/config';

export default function RulesPanel() {
  return (
    <div className="rules">
      <h3>How to play</h3>
      <ol>
        <li>Choose your bet with − and +, or tap 1, 10, 50 or 100.</li>
        <li>Press <b>LEAP</b>. The bet is taken from your balance and the explorer jumps to the first platform.</li>
        <li>Each safe landing moves you one platform closer to the temple and raises your multiplier.</li>
        <li>After any safe landing, press <b>CASH OUT</b> to collect your bet × the current multiplier, or LEAP again for a bigger multiplier.</li>
        <li>If a leap fails, the explorer falls and the bet for that round is lost.</li>
        <li>Reach platform {STEPS} and the crown pays {formatMultiplier(MULTIPLIERS[STEPS - 1])} automatically.</li>
      </ol>
      <h3>Multipliers</h3>
      <p>"Current multiplier" is what you would cash out now. "Next leap pays" is what you hold if the next leap lands.</p>
      <div className="scroll">
        <table className="mults">
          <thead>
            <tr>
              <th>Platform</th>
              <th>Multiplier</th>
              <th>Leap succeeds</th>
            </tr>
          </thead>
          <tbody>
            {MULTIPLIERS.map((m, i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                <td>{formatMultiplier(m)}</td>
                <td>{Math.round(stepSuccessChance(i + 1) * 100)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>The return to player is {Math.round(RTP * 1000) / 10}%: cashing out at any platform has the same expected value.</p>
      <h3>Controls</h3>
      <p>Space leaps, C cashes out. The top buttons switch sound and music, open this page and go full screen.</p>
      <h3>Demo mode</h3>
      <p>
        This build plays with a demo balance kept in your browser, and each leap is decided in the browser. It is not real money.
        A real-money version must decide every leap and keep every balance on a secure game server.
      </p>
    </div>
  );
}
