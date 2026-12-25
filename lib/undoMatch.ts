import type { Album } from './albums';

/** What to ask before undoing an album's latest match. */
export function undoMatchPrompt(_album: Album): { title: string; description: string; confirmLabel: string } {
  return { title: '', description: '', confirmLabel: '' };
}
