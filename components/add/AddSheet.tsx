import { Link } from '@tanstack/react-router';
import { useDialog } from '../../hooks/useDialog';
import { Icons } from '../Icons';

const WAYS = [
  { name: 'Scan a sleeve', note: 'Point your camera at the cover', icon: Icons.Camera, link: { to: '/scan' } },
  { name: 'Search by name', note: 'Look up a title, artist or label', icon: Icons.Search, link: { to: '/discover' } },
  { name: 'Add many', note: 'Photograph a pile and review it later', icon: Icons.Shelf, link: { to: '/scan', search: { mode: 'many' } } },
] as const;

/** The ways to add a record. */
export function AddSheet({ onClose }: { onClose: () => void }) {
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
        aria-labelledby="add-sheet-title"
        onClick={(event: any) => event.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl border border-white/10 bg-vinyl-900 p-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl outline-none md:rounded-3xl md:pb-3"
      >
        <div className="flex items-center gap-3 pl-3">
          <h2 id="add-sheet-title" className="flex-1 text-lg font-semibold text-white">
            Add records
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="btn-icon">
            <Icons.X />
          </button>
        </div>
        {WAYS.map(({ name, note, icon: Icon, link }) => (
          <Link key={name} {...link} className="flex items-center gap-4 rounded-2xl p-3 transition-colors hover:bg-white/5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/10 text-white">
              <Icon />
            </span>
            <span className="min-w-0">
              <span className="block font-semibold text-white">{name}</span>
              <span className="block text-sm text-gray-400">{note}</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
