import { useEffect, useRef } from 'react';
import { Close } from './Icons';

export default function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog ref={ref} className="modal" onClose={onClose} onCancel={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-label={title}>
      <div className="modal-card">
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="round small" aria-label="Close" onClick={onClose}>
            <Close />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </dialog>
  );
}
