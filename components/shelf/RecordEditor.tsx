import React, { useRef, useState } from 'react';
import { toast } from 'sonner';
import { useRevertCoverMutation, useSetCoverPhotoMutation, useSetDateAddedMutation, useSetVinylMutation } from '../../hooks/useCollection';
import { useDialog } from '../../hooks/useDialog';
import { albumCoverUrls, type Album } from '../../lib/albums';
import { EARLIEST_DATE, fromDateField, toDateField } from '../../lib/dateAdded';
import { fileToUploadPhoto } from '../../lib/resizePhoto';
import { rememberedColours } from '../../lib/shelf/covers';
import { VINYL_COLOURS, VINYL_KINDS } from '../../lib/shelf/looks';
import { pressingDetails } from '../../lib/shelf/pressings';
import { PLAIN_VINYL, vinylToSave } from '../../lib/shelf/settings';
import { sleevePhotoFromFile } from '../../lib/sleevePhoto';
import type { VinylLook } from '../../types';
import { AlbumCover } from '../AlbumCover';
import { Icons } from '../Icons';
import { chipClass, Chips, Colours } from './controls';
import { VinylDisc } from './VinylDisc';

interface RecordEditorProps {
  /** One pressing, from toPressings. */
  pressing: Album;
  /** Set while the record is still being added: only asks about its vinyl, and saves nothing itself. Null is plain black. */
  onChooseVinyl?: (vinyl: VinylLook | null) => void;
  onClose: () => void;
}

/** Changes the sleeve, vinyl and added date of one pressing, leaving any others of the same album alone. */
export const RecordEditor: React.FC<RecordEditorProps> = ({ pressing, onChooseVinyl, onClose }: RecordEditorProps) => {
  const record = pressing.cover;
  const [vinyl, setVinyl] = useState<VinylLook>(record.vinyl ?? PLAIN_VINYL);
  /** A new photo as bare base64, or going back to the official artwork. */
  const [sleeve, setSleeve] = useState<{ photo: string } | 'official' | null>(null);
  const [addedOn, setAddedOn] = useState(() => toDateField(record.dateAdded));
  const [isReading, setIsReading] = useState(false);
  const cameraRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<HTMLInputElement>(null);
  const saveVinyl = useSetVinylMutation();
  const savePhoto = useSetCoverPhotoMutation();
  const useOfficial = useRevertCoverMutation();
  const saveDate = useSetDateAddedMutation();
  const isSaving = saveVinyl.isPending || savePhoto.isPending || useOfficial.isPending || saveDate.isPending;
  const dialogRef = useDialog(() => !isSaving && onClose());

  const isOwnPhoto = sleeve ? sleeve !== 'official' : record.coverSource === 'user';
  const shown = sleeve === 'official' ? { ...pressing, cover: { ...record, coverSource: 'musicbrainz' as const } } : pressing;
  const newPhoto = sleeve && sleeve !== 'official' ? `data:image/jpeg;base64,${sleeve.photo}` : undefined;
  const dateAdded = fromDateField(addedOn, record.dateAdded);
  const hasTwoColours = vinyl.kind !== 'solid' && vinyl.kind !== 'clear';

  const readPhoto = (toPhoto: (file: File) => Promise<string>) => async (event: { target: HTMLInputElement }) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setIsReading(true);
    try {
      setSleeve({ photo: await toPhoto(file) });
    } catch {
      toast.error("That photo couldn't be read. Try another one.");
    } finally {
      setIsReading(false);
    }
  };

  const save = async () => {
    if (onChooseVinyl) {
      onChooseVinyl(vinylToSave(vinyl));
      onClose();
      return;
    }
    if (dateAdded === undefined) return;
    try {
      await saveVinyl.mutateAsync({ id: record.id, vinyl: vinylToSave(vinyl) });
      if (sleeve === 'official') await useOfficial.mutateAsync(record.id);
      else if (sleeve) await savePhoto.mutateAsync({ id: record.id, photo: sleeve.photo });
      if (dateAdded !== record.dateAdded) await saveDate.mutateAsync({ id: record.id, dateAdded });
      onClose();
    } catch {
      toast.error("Your changes couldn't be saved. Please try again.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm md:items-center md:p-6"
      onClick={() => !isSaving && onClose()}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="record-editor-title"
        onClick={(event: Event) => event.stopPropagation()}
        className="flex max-h-[94dvh] w-full max-w-2xl flex-col rounded-t-3xl border border-white/10 bg-vinyl-900 shadow-2xl outline-none md:rounded-3xl"
      >
        <div className="flex items-start gap-4 p-5 pb-3">
          <div className="min-w-0 flex-1">
            <h2 id="record-editor-title" className="truncate text-lg font-semibold text-white">
              {pressing.title}
            </h2>
            <p className="truncate text-sm text-gray-400">{[pressing.artist, pressingDetails(record)].filter(Boolean).join(' · ')}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-gray-400 hover:bg-white/5 hover:text-white">
            <Icons.X />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5">
          <div className="relative mx-auto mb-5 mt-1 h-40 w-[15.5rem] md:h-52 md:w-[20rem]">
            <VinylDisc look={vinyl} label={rememberedColours(pressing)} isSpinning className="absolute right-0 top-[3%] h-[94%]" />
            <AlbumCover
              src={newPhoto}
              urls={newPhoto ? [] : albumCoverUrls(shown)}
              alt="The sleeve"
              className={`relative h-40 w-40 rounded-sm shadow-xl shadow-black/60 md:h-52 md:w-52 ${isReading ? 'animate-pulse' : ''}`}
            />
          </div>

          {!onChooseVinyl && (
            <>
              <label htmlFor="record-added-on" className="mb-2 block text-sm font-semibold text-white">
                Added to your collection
              </label>
              <div className="mb-5">
                <input
                  id="record-added-on"
                  type="date"
                  value={addedOn}
                  min={EARLIEST_DATE}
                  max={toDateField(Date.now())}
                  onChange={(event: { target: { value: string } }) => setAddedOn(event.target.value)}
                  aria-invalid={dateAdded === undefined}
                  aria-describedby={dateAdded === undefined ? 'record-added-on-problem' : undefined}
                  className="field min-h-11 max-w-52 [color-scheme:dark]"
                />
                {dateAdded === undefined && (
                  <p id="record-added-on-problem" role="alert" className="mt-2 text-sm text-red-400">
                    Enter a full date that isn't in the future.
                  </p>
                )}
              </div>

              <h3 className="mb-2 text-sm font-semibold text-white">Sleeve</h3>
              <div className="mb-5 flex flex-wrap gap-1.5">
                <button type="button" disabled={isReading} onClick={() => cameraRef.current?.click()} className={`${chipClass(false)} inline-flex items-center gap-2`}>
                  <span className="[&>svg]:h-5 [&>svg]:w-5"><Icons.Camera /></span> Photograph yours
                </button>
                <button type="button" disabled={isReading} onClick={() => filesRef.current?.click()} className={`${chipClass(false)} inline-flex items-center gap-2`}>
                  <Icons.Upload /> Choose a picture
                </button>
                {isOwnPhoto && (
                  <button type="button" onClick={() => setSleeve(record.coverSource === 'user' ? 'official' : null)} className={chipClass(false)}>
                    Official artwork
                  </button>
                )}
              </div>
              <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={readPhoto(sleevePhotoFromFile)} />
              <input ref={filesRef} type="file" accept="image/*" className="hidden" onChange={readPhoto(fileToUploadPhoto)} />
            </>
          )}

          <h3 className="mb-2 text-sm font-semibold text-white">Vinyl</h3>
          <Chips label="Kind of vinyl" options={VINYL_KINDS} value={vinyl.kind} onChange={(kind) => setVinyl({ ...vinyl, kind })} />
          <Colours label="Main colour" colours={VINYL_COLOURS} value={vinyl.main} onChange={(main) => setVinyl({ ...vinyl, main })} />
          {hasTwoColours && (
            <Colours label="Second colour" colours={VINYL_COLOURS} value={vinyl.second} onChange={(second) => setVinyl({ ...vinyl, second })} />
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-white/5 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button type="button" onClick={onClose} disabled={isSaving} className={chipClass(false)}>
            Cancel
          </button>
          <button type="button" onClick={() => void save()} disabled={isSaving || isReading || dateAdded === undefined} className={`${chipClass(true)} disabled:opacity-60`}>
            {isSaving ? 'Saving…' : onChooseVinyl ? 'Use this vinyl' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
};
