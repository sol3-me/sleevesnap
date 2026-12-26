import { useSyncExternalStore } from 'react';

let lastAddedId: string | undefined;
const listeners = new Set<() => void>();

/** Remembers the album someone just added, to offer more by its artist. Forgets it when given nothing. */
export function setLastAdded(albumId: string | undefined): void {
  lastAddedId = albumId;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The MusicBrainz id of the album added last, until it's dismissed or the page is reloaded. */
export const useLastAdded = () => useSyncExternalStore(subscribe, () => lastAddedId);
