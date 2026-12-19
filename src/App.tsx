import { lazy, Suspense, useCallback, useState } from 'react';
import BottomNav, { type PanelName } from './components/BottomNav';
import ControlBar from './components/ControlBar';
import GameCanvas from './components/GameCanvas';
import Header from './components/Header';
import InfoPanels from './components/InfoPanels';
import Modal from './components/Modal';
import Toast from './components/Toast';
import { audio } from './game/audio/AudioManager';

const HistoryPanel = lazy(() => import('./components/panels/HistoryPanel'));
const RulesPanel = lazy(() => import('./components/panels/RulesPanel'));
const SettingsPanel = lazy(() => import('./components/panels/SettingsPanel'));

const TITLES: Record<PanelName, string> = { history: 'History', rules: 'Rules', settings: 'Settings' };

export default function App() {
  const [panel, setPanel] = useState<PanelName | null>(null);
  const open = useCallback((p: PanelName) => setPanel(p), []);
  const openRules = useCallback(() => setPanel('rules'), []);
  return (
    <div className="stage" onPointerDown={() => audio.unlock()}>
      <main className="frame">
        <GameCanvas />
        <Header onInfo={openRules} />
        <InfoPanels />
        <Toast />
        <ControlBar />
        <BottomNav open={open} />
      </main>
      {panel && (
        <Modal title={TITLES[panel]} onClose={() => setPanel(null)}>
          <Suspense fallback={<p>Loading…</p>}>
            {panel === 'history' && <HistoryPanel />}
            {panel === 'rules' && <RulesPanel />}
            {panel === 'settings' && <SettingsPanel />}
          </Suspense>
        </Modal>
      )}
    </div>
  );
}
