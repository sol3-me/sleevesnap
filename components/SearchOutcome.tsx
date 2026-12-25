interface SearchOutcomeProps {
  resultCount: number;
  /** True when nothing matched, so the results are only similar. */
  isLoose: boolean;
  onEditTitle: () => void;
  onRetake: () => void;
}

/** What to make of a sleeve search's results, and what to do when there aren't any. */
export function SearchOutcome(_props: SearchOutcomeProps) {
  return null;
}
