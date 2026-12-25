import type { Album } from '../lib/albums';
import type { VinylLook } from '../types';

interface VinylChoiceProps {
  /** The pressing about to be added, with the vinyl chosen so far. */
  pressing: Album;
  disabled?: boolean;
  /** Null is plain black. */
  onChoose: (vinyl: VinylLook | null) => void;
}

/** Sets what a record's vinyl looks like before it's in the collection. */
export function VinylChoice(_props: VinylChoiceProps) {
  return null;
}
