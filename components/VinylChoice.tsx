import { useState } from 'react';
import { createPortal } from 'react-dom';
import type { Album } from '../lib/albums';
import { rememberedColours } from '../lib/shelf/covers';
import { VINYL_KINDS } from '../lib/shelf/looks';
import type { VinylLook } from '../types';
import { Icons } from './Icons';
import { RecordEditor } from './shelf/RecordEditor';
import { VinylDisc } from './shelf/VinylDisc';

interface VinylChoiceProps {
  /** The pressing about to be added, with the vinyl chosen so far. */
  pressing: Album;
  disabled?: boolean;
  /** Null is plain black. */
  onChoose: (vinyl: VinylLook | null) => void;
}

/** Sets what a record's vinyl looks like before it's in the collection. */
export function VinylChoice({ pressing, disabled = false, onChoose }: VinylChoiceProps) {
  const [isEditing, setIsEditing] = useState(false);
  const { vinyl } = pressing.cover;
  const name = vinyl && `${vinyl.kind === 'solid' ? 'Coloured' : VINYL_KINDS[vinyl.kind]} vinyl`;

  return (
    <>
      <button type="button" disabled={disabled} onClick={() => setIsEditing(true)} className="btn btn-quiet w-full justify-start px-3">
        <VinylDisc look={vinyl} label={rememberedColours(pressing)} pixels={96} className="h-8 w-8 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-left">{name ?? 'Coloured or special vinyl?'}</span>
        <Icons.Pencil />
      </button>
      {/* In the body, as a blurred or scrolling parent would trap a full-screen dialog. */}
      {isEditing &&
        createPortal(<RecordEditor pressing={pressing} onChooseVinyl={onChoose} onClose={() => setIsEditing(false)} />, document.body)}
    </>
  );
}
