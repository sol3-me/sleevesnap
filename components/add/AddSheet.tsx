import { Link } from '@tanstack/react-router';
import { Icons } from '../Icons';
import { Sheet } from '../Sheet';

const WAYS = [
  { name: 'Scan a sleeve', note: 'Point your camera at the cover', icon: Icons.Camera, link: { to: '/scan' } },
  { name: 'Search by name', note: 'Look up a title, artist or label', icon: Icons.Search, link: { to: '/discover' } },
  { name: 'Add many', note: 'Photograph a pile and review it later', icon: Icons.Shelf, link: { to: '/scan', search: { mode: 'many' } } },
] as const;

/** The ways to add a record. */
export function AddSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Add records" onClose={onClose}>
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
    </Sheet>
  );
}
