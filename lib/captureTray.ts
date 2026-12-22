import type { AddCapturesResult, CaptureItem, VinylRecord } from '../types';
import { findOwnedAlbum } from './ownedAlbum';

export interface TraySections {
  /** Confident matches not in the collection yet. */
  ready: CaptureItem[];
  /** Matched albums the user already has. */
  alreadyOwned: CaptureItem[];
  needsChoice: CaptureItem[];
  maybeOwned: Array<{ item: CaptureItem; record: VinylRecord | undefined }>;
  notRecognised: CaptureItem[];
  failed: CaptureItem[];
  waiting: CaptureItem[];
  working: CaptureItem[];
}

export function groupTray(items: CaptureItem[], collection: VinylRecord[]): TraySections {
  const sections: TraySections = {
    ready: [],
    alreadyOwned: [],
    needsChoice: [],
    maybeOwned: [],
    notRecognised: [],
    failed: [],
    waiting: [],
    working: [],
  };
  for (const item of items) {
    switch (item.status) {
      case 'ready': {
        const owned = item.chosenGroup && findOwnedAlbum(collection, item.chosenGroup);
        (owned ? sections.alreadyOwned : sections.ready).push(item);
        break;
      }
      case 'needs_choice':
        sections.needsChoice.push(item);
        break;
      case 'possibly_owned':
        sections.maybeOwned.push({ item, record: collection.find((record) => record.id === item.possibleOwnedId) });
        break;
      case 'unrecognised':
        sections.notRecognised.push(item);
        break;
      case 'failed':
        sections.failed.push(item);
        break;
      case 'waiting_for_scans':
        sections.waiting.push(item);
        break;
      default:
        sections.working.push(item);
    }
  }
  return sections;
}

const NEEDS_NOBODY: CaptureItem['status'][] = ['queued', 'identified', 'waiting_for_scans'];

/** How many photos the user can act on now. */
export function reviewCount(items: CaptureItem[]): number {
  return items.filter((item) => !NEEDS_NOBODY.includes(item.status)).length;
}

export function addedMessage({ added, alreadyOwned, skipped }: AddCapturesResult): string {
  const parts: string[] = [];
  if (added.length > 0) parts.push(`Added ${added.length} ${added.length === 1 ? 'album' : 'albums'}.`);
  if (alreadyOwned.length > 0) {
    parts.push(`${alreadyOwned.length} ${alreadyOwned.length === 1 ? 'was' : 'were'} already in your collection.`);
  }
  if (skipped.length > 0) parts.push(`${skipped.length} changed and weren't added.`);
  return parts.join(' ');
}
