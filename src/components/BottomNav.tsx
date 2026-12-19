import { audio } from '../game/audio/AudioManager';
import { Gear, History, Trophy } from './Icons';

export type PanelName = 'history' | 'rules' | 'settings';

export default function BottomNav({ open }: { open: (p: PanelName) => void }) {
  const items: { id: PanelName; label: string; icon: React.ReactNode }[] = [
    { id: 'history', label: 'History', icon: <History /> },
    { id: 'rules', label: 'Rules', icon: <Trophy /> },
    { id: 'settings', label: 'Settings', icon: <Gear /> },
  ];
  return (
    <nav className="hud-nav" aria-label="Game menu">
      {items.map((it) => (
        <button key={it.id} onClick={() => { audio.play('click'); open(it.id); }}>
          {it.icon}
          <span>{it.label}</span>
        </button>
      ))}
    </nav>
  );
}
