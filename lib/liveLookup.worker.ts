import type { LiveCovers } from '../services/liveLookupService';
import { fingerprintOfSwatch } from './coverFingerprint';
import { KnownCover, lookAt, Sighting } from './liveLookup';

export type LiveLookupRequest = { covers: LiveCovers['covers'] } | { view: ImageData };

// Searching a frame takes long enough to make buttons lag, so it happens away from the page.
const scope = self as unknown as {
  onmessage: (event: MessageEvent<LiveLookupRequest>) => void;
  postMessage: (sighting: Sighting) => void;
};

let covers: KnownCover[] = [];

scope.onmessage = ({ data }) => {
  if ('covers' in data) {
    covers = data.covers.map(({ recordId, swatch }) => ({ recordId, fingerprint: fingerprintOfSwatch(swatch) }));
  } else {
    scope.postMessage(lookAt(data.view, covers));
  }
};
