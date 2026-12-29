import { useEffect, useState } from 'react';
import BetPanel from './components/BetPanel';
import Flock from './components/Flock';
import { HistoryIcon, RulesIcon, SettingsIcon, SoundIcon } from './components/icons';
import Panel, { type PanelName } from './components/Panels';
import Stage from './components/Stage';
import { MIN_BET, money, times } from './engine/config';
import { settings } from './engine/settings';
import { audio, engine, useFlight, useSettings } from './game';
import icon from './assets/icon.webp';

const NAV: [PanelName, () => React.ReactNode][] = [['History', HistoryIcon], ['Rules', RulesIcon], ['Settings', SettingsIcon]];

export default function App() {
  const [panel, setPanel] = useState<PanelName | null>(null);
  const on = useSettings((s) => s.sound || s.music);

  useEffect(() => {
    const unlock = () => audio.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  return (
    <div className="app">
      <header className="top">
        <h1><img src={icon} alt="" width="40" height="40" /><span>Flamingo Flight</span></h1>
        <Balance />
        <button className="icon" aria-label={on ? 'Mute' : 'Unmute'} onClick={() => settings.set({ sound: !on, music: !on })}><SoundIcon on={on} /></button>
        <nav>
          {NAV.map(([name, Icon]) => <button key={name} onClick={() => setPanel(name)}><Icon />{name}</button>)}
        </nav>
      </header>
      <main>
        <Results />
        <Stage />
        <div className="bets"><BetPanel id={0} /><BetPanel id={1} /></div>
      </main>
      <Flock />
      {panel && <Panel name={panel} onClose={() => setPanel(null)} />}
    </div>
  );
}

function Balance() {
  const balance = useFlight((s) => s.balance);
  const broke = useFlight((s) => s.balance < MIN_BET && s.slots.every((x) => !x.live || s.phase !== 'flying'));
  return (
    <div className="balance">
      <small>Demo balance</small>
      {broke ? <button className="plain" onClick={() => engine.refill()}>Refill</button> : <b>{money(balance)}</b>}
    </div>
  );
}

function Results() {
  const results = useFlight((s) => s.results);
  if (!results.length) return <p className="results empty">Results of past flights will line up here.</p>;
  return (
    <ol className="results" aria-label="Past flights, latest first">
      {results.map((r, i) => <li key={results.length - i + '-' + r} data-tier={r >= 10 ? 'high' : r >= 2 ? 'mid' : 'low'}>{times(r)}</li>)}
    </ol>
  );
}
