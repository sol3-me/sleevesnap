import type { VisionScanResult } from '../visionProvider/index.js';

/** An album as MusicBrainz search returns it (a release group). */
export interface CaptureGroup {
  releaseGroupId: string;
  title: string;
  artist: string;
  firstReleaseDate?: string;
  secondaryTypes?: string[];
  releaseGroupUrl: string;
  thumbnailUrl?: string;
  primaryType?: string;
}

export function findConfidentMatch(_guess: VisionScanResult, _groups: CaptureGroup[]): CaptureGroup | null {
  return null;
}
