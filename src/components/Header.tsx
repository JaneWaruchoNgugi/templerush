import { useEffect, useState } from 'react';
import { formatMoney } from '../game/engine/config';
import { updateSettings } from '../game/engine/settings';
import { audio } from '../game/audio/AudioManager';
import { useGame, useSettings } from '../hooks/useGame';
import { Coin, ExitFullscreen, Fullscreen, Music, MusicOff, SoundOff, SoundOn } from './Icons';

export function Logo() {
  return (
    <div className="logo" aria-label="Temple Rush, Leap Into Fortune">
      <div className="logo-stone">
        <span className="logo-word">TEMPLE</span>
        <span className="logo-word">RUSH</span>
      </div>
      <div className="logo-ribbon">Leap Into Fortune</div>
    </div>
  );
}

function Balance() {
  const balance = useGame((s) => s.balance);
  return (
    <div className="balance panel" role="status" aria-live="polite">
      <Coin size="calc(var(--u) * 38)" />
      <div>
        <div className="label">BALANCE <span className="demo">DEMO</span></div>
        <div className="value">{formatMoney(balance)}</div>
      </div>
    </div>
  );
}

export default function Header({ onInfo }: { onInfo: () => void }) {
  const { sound, music } = useSettings((s) => ({ sound: s.sound, music: s.music }));
  const [fs, setFs] = useState(false);
  useEffect(() => {
    const on = () => setFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  const toggleFs = () => {
    audio.play('click');
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  };
  return (
    <header className="hud-top">
      <Logo />
      <Balance />
      <div className="round-buttons">
        <button className="round" aria-label={sound ? 'Mute sound effects' : 'Turn sound effects on'} aria-pressed={sound} onClick={() => { audio.unlock(); updateSettings({ sound: !sound }); }}>
          {sound ? <SoundOn /> : <SoundOff />}
        </button>
        <button className="round" aria-label={music ? 'Turn music off' : 'Turn music on'} aria-pressed={music} onClick={() => { audio.unlock(); updateSettings({ music: !music }); }}>
          {music ? <Music /> : <MusicOff />}
        </button>
        <button className="round" aria-label="Game information" onClick={() => { audio.play('click'); onInfo(); }}>
          <span className="i-glyph">i</span>
        </button>
        <button className="round" aria-label={fs ? 'Exit full screen' : 'Full screen'} onClick={toggleFs}>
          {fs ? <ExitFullscreen /> : <Fullscreen />}
        </button>
      </div>
    </header>
  );
}
