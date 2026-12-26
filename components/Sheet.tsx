import { useId } from 'react';
import { useDialog } from '../hooks/useDialog';
import { Icons } from './Icons';

interface SheetProps {
  title: string;
  onClose: () => void;
  children: any;
}

/** Slides over the page: from the bottom on a phone, and in the middle on wide screens. */
export function Sheet({ title, onClose, children }: SheetProps) {
  const titleId = useId();
  const dialogRef = useDialog(onClose);
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm md:items-center md:p-6"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event: any) => event.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl border border-white/10 bg-vinyl-900 p-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl outline-none md:rounded-3xl md:pb-3"
      >
        <div className="flex items-center gap-3 pl-3">
          <h2 id={titleId} className="flex-1 text-lg font-semibold text-white">
            {title}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="btn-icon">
            <Icons.X />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
