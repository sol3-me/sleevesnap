import { useState } from 'react';
import { albumCoverUrls, type Album } from '../lib/albums';
import { rememberedColours } from '../lib/shelf/covers';
import { pressingDetails, toPressings } from '../lib/shelf/pressings';
import { AlbumCover } from './AlbumCover';
import { Icons } from './Icons';
import { RecordEditor } from './shelf/RecordEditor';
import { VinylDisc } from './shelf/VinylDisc';

/** Every pressing of an album the user has, each with its own sleeve, vinyl and added date to change. */
export function OwnedPressings({ album }: { album: Album }) {
  const [editingId, setEditingId] = useState<string>();
  const pressings = toPressings([album]);
  const editing = pressings.find(({ id }) => id === editingId);

  return (
    <section className="mt-8">
      <h3 className="text-lg font-semibold text-white">{pressings.length > 1 ? 'Your pressings' : 'Your pressing'}</h3>
      <p className="mb-4 mt-1 text-sm text-gray-400">Match the sleeve and vinyl to the one you own. That's how it looks on your shelf.</p>
      <ul className="space-y-2">
        {pressings.map((pressing) => {
          const details = pressingDetails(pressing.cover) || 'Edition not chosen yet';
          return (
            <li key={pressing.id} className="panel flex items-center gap-4 p-3">
              <span className="relative block h-16 w-24 shrink-0">
                <VinylDisc look={pressing.cover.vinyl} label={rememberedColours(pressing)} pixels={150} className="absolute right-0 top-0.5 h-15 w-15" />
                <AlbumCover urls={albumCoverUrls(pressing)} className="relative h-16 w-16 rounded-sm" />
              </span>
              <span className="min-w-0 flex-1 text-sm text-gray-300">
                {details}
                {pressings.length > 1 && (
                  <span className="mt-0.5 block text-xs text-gray-500">Added {new Date(pressing.dateAdded).toLocaleDateString()}</span>
                )}
              </span>
              <button
                type="button"
                aria-label={`Edit ${details}`}
                onClick={() => setEditingId(pressing.id)}
                className="btn btn-quiet shrink-0 px-4"
              >
                <Icons.Pencil /> Edit
              </button>
            </li>
          );
        })}
      </ul>
      {editing && <RecordEditor key={editing.id} pressing={editing} onClose={() => setEditingId(undefined)} />}
    </section>
  );
}
