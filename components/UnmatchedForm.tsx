import { useState, type FormEvent } from 'react';
import { pressingToAdd } from '../lib/albumSelection';
import type { VinylLook } from '../types';
import { VinylChoice } from './VinylChoice';

interface UnmatchedFormProps {
  title: string;
  artist: string;
  /** The sleeve's photo as bare base64, which becomes the cover. */
  photo?: string;
  isSaving: boolean;
  onSave: (album: { title: string; artist: string; vinyl: VinylLook | null }) => void;
}

/** Asks the user to approve the title and artist an album is saved under. */
export function UnmatchedForm({ title: startTitle, artist: startArtist, photo, isSaving, onSave }: UnmatchedFormProps) {
  const [title, setTitle] = useState(startTitle);
  const [artist, setArtist] = useState(startArtist);
  const [vinyl, setVinyl] = useState<VinylLook | null>(null);
  const pressing = pressingToAdd({ id: 'unmatched', artist, title }, [], [], photo);
  const canSave = title.trim() !== '' && artist.trim() !== '' && !isSaving;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (canSave) onSave({ title: title.trim(), artist: artist.trim(), vinyl });
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-white/10 bg-vinyl-900/70 p-3">
      <p className="text-sm text-gray-300">
        Check the title and artist against the sleeve. You can match it to MusicBrainz later, from its page in your collection.
      </p>
      <label className="block text-xs text-gray-400">
        Title
        <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} className="field mt-1" />
      </label>
      <label className="block text-xs text-gray-400">
        Artist
        <input type="text" value={artist} onChange={(e) => setArtist(e.target.value)} className="field mt-1" />
      </label>
      {pressing && (
        <VinylChoice
          pressing={{ ...pressing, cover: { ...pressing.cover, vinyl: vinyl ?? undefined } }}
          disabled={isSaving}
          onChoose={setVinyl}
        />
      )}
      <button type="submit" disabled={!canSave} className="btn btn-main w-full">
        {isSaving ? 'Saving…' : 'Save without a match'}
      </button>
    </form>
  );
}
