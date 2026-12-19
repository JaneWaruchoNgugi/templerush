import { engine, wallet } from '../../game';
import { audio } from '../../game/audio/AudioManager';
import { START_BALANCE, formatMoney } from '../../game/engine/config';
import { updateSettings } from '../../game/engine/settings';
import { useGame, useSettings } from '../../hooks/useGame';

function Toggle({ id, label, hint, checked, onChange }: { id: string; label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="setting" htmlFor={id}>
      <span>
        <b>{label}</b>
        {hint && <small>{hint}</small>}
      </span>
      <input id={id} type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export default function SettingsPanel() {
  const s = useSettings((x) => x);
  const { phase, balance } = useGame((g) => ({ phase: g.phase, balance: g.balance }));
  return (
    <div className="settings">
      <Toggle id="set-sound" label="Sound effects" checked={s.sound} onChange={(v) => { audio.unlock(); updateSettings({ sound: v }); }} />
      <label className="setting slider" htmlFor="set-sfx-vol">
        <span><b>Sound volume</b></span>
        <input id="set-sfx-vol" type="range" min="0" max="1" step="0.05" value={s.soundVolume} onChange={(e) => updateSettings({ soundVolume: Number(e.target.value) })} />
      </label>
      <Toggle id="set-music" label="Music" checked={s.music} onChange={(v) => { audio.unlock(); updateSettings({ music: v }); }} />
      <label className="setting slider" htmlFor="set-music-vol">
        <span><b>Music volume</b></span>
        <input id="set-music-vol" type="range" min="0" max="1" step="0.05" value={s.musicVolume} onChange={(e) => updateSettings({ musicVolume: Number(e.target.value) })} />
      </label>
      <Toggle id="set-anim" label="Full animations" hint="Parallax drift, birds and coin showers. Off keeps the scene calm." checked={s.animations === 'full'} onChange={(v) => updateSettings({ animations: v ? 'full' : 'reduced' })} />
      <Toggle id="set-fast" label="Fast leaps" hint="Shorter jump and celebration animations." checked={s.fastLeaps} onChange={(v) => updateSettings({ fastLeaps: v })} />
      <Toggle id="set-haptics" label="Vibration" hint="On phones that support it." checked={s.haptics} onChange={(v) => updateSettings({ haptics: v })} />
      <div className="setting">
        <span>
          <b>Demo balance</b>
          <small>Currently {formatMoney(balance)}. Resets to {formatMoney(START_BALANCE)}.</small>
        </span>
        <button className="text-btn" disabled={phase !== 'ready'} onClick={() => { wallet.reset(); engine.syncBalance(); }}>
          Reset
        </button>
      </div>
    </div>
  );
}
