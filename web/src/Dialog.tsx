import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

/** A window over the page. `children` gets how to close it. */
export function Dialog({ title, className = 'dialog--small', mayClose, onClose, children }: { title: string; className?: string; mayClose?: () => boolean; onClose: () => void; children: (close: () => void) => ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const close = () => { if (!mayClose || mayClose()) ref.current?.close(); };
  return (
    <dialog ref={ref} className={'dialog coach-dialog ' + className} aria-label={title} onClose={onClose} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } }} // a second Esc closes it whatever onCancel says
      onCancel={(e) => { if (mayClose && !mayClose()) e.preventDefault(); }}>
      <header className="dialog-head"><h2>{title}</h2><button className="round-btn round-btn--32" onClick={close} aria-label="Close"><X size={18} aria-hidden /></button></header>
      {children(() => ref.current?.close())}
    </dialog>
  );
}
