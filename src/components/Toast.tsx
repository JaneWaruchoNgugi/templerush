import { useEffect } from 'react';
import { engine } from '../game';
import { useGame } from '../hooks/useGame';

export default function Toast() {
  const notice = useGame((s) => s.notice);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => engine.clearNotice(), 2600);
    return () => clearTimeout(t);
  }, [notice]);
  if (!notice) return null;
  return (
    <div className={`toast ${notice.kind}`} role="status" key={notice.at}>
      {notice.text}
    </div>
  );
}
