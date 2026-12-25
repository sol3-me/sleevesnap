import { ScanProgress } from '../types';

export interface ScanStep {
  label: string;
  detail?: string;
  state: 'done' | 'active' | 'waiting';
}

const STEPS: Array<{ step: ScanProgress['step']; label: string }> = [
  { step: 'collection', label: 'Checking your collection' },
  { step: 'ai', label: 'Asking our AI what it is' },
  { step: 'musicbrainz', label: 'Searching MusicBrainz' },
];

function detailFor(step: ScanProgress['step'], progress: ScanProgress): string | undefined {
  if (step === 'ai') {
    if (progress.step === 'musicbrainz') return `Best guess: ${progress.bestGuess}`;
    if (progress.step === 'ai' && progress.failed) {
      return `${progress.failed.provider} failed (${progress.failed.reason}), trying another AI`;
    }
  }
  if (step === 'musicbrainz' && progress.step === 'musicbrainz') {
    if (progress.loosening) return 'No exact match, looking for similar albums';
    const { checked, total, compared } = progress;
    const counts = [
      total > 1 && `${checked} of ${total} guesses checked`,
      compared && `${compared} ${compared === 1 ? 'cover' : 'covers'} compared`,
    ];
    return counts.filter(Boolean).join(', ') || undefined;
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
