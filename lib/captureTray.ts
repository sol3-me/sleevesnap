import type { AddCapturesResult, CaptureItem, VinylRecord } from '../types';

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

export function groupTray(_items: CaptureItem[], _collection: VinylRecord[]): TraySections {
  return { ready: [], alreadyOwned: [], needsChoice: [], maybeOwned: [], notRecognised: [], failed: [], waiting: [], working: [] };
}

export function reviewCount(_items: CaptureItem[]): number {
  return 0;
}

export function addedMessage(_result: AddCapturesResult): string {
  return '';
}
