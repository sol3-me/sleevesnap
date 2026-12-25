import { useSyncExternalStore } from 'react';
import { isDemo } from '../lib/demo/isDemo';

/** Ways to move along the shelf that are being compared. Only one will stay. */
export const BROWSE_OPTIONS = { today: 'Today', handle: 'Handle', arrows: 'Arrows', covers: 'Covers', letters: 'Letters' } as const;
export type BrowseOption = keyof typeof BROWSE_OPTIONS;

/** They're only in demos built for comparing them. */
export const hasBrowseOptions = isDemo && import.meta.env.VITE_SHELF_OPTIONS === 'true';

let chosen: BrowseOption = hasBrowseOptions ? 'handle' : 'today';
const listeners = new Set<() => void>();

export function chooseBrowseOption(option: BrowseOption): void {
  chosen = option;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useBrowseOption = () => useSyncExternalStore(subscribe, () => chosen);
