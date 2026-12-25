import { ScanProgress } from '../types';

export interface ScanStep {
  label: string;
  detail?: string;
  state: 'done' | 'active' | 'waiting';
}

const STEPS: Array<{ step: ScanProgress['step']; label: string }> = [
  { step: 'collection', label: 'Checking your collection' },
  { step: 'ai', label: 'Asking the AI what it is' },
  { step: 'musicbrainz', label: 'Searching MusicBrainz' },
];

function detailFor(step: ScanProgress['step'], progress: ScanProgress): string | undefined {
  if (step === 'ai') {
    if (progress.step === 'musicbrainz') return `Best guess: ${progress.bestGuess}`;
    if (progress.step === 'ai' && progress.retrying) return 'No luck, trying another AI';
  }
  if (step === 'musicbrainz' && progress.step === 'musicbrainz') {
    if (progress.loosening) return 'No exact match, looking for similar albums';
    if (progress.total > 1) return `${progress.checked} of ${progress.total} guesses checked`;
  }
  return undefined;
}

/** Every step of a scan, for showing which are done and what's happening now. */
export function scanSteps(progress: ScanProgress): ScanStep[] {
  const current = STEPS.findIndex(({ step }) => step === progress.step);
  return STEPS.map(({ step, label }, index) => ({
    label,
    detail: detailFor(step, progress),
    state: index < current ? 'done' : index === current ? 'active' : 'waiting',
  }));
}
