interface UnmatchedFormProps {
  title: string;
  artist: string;
  isSaving: boolean;
  onSave: (names: { title: string; artist: string }) => void;
}

/** Asks the user to approve the title and artist an album is saved under. */
export function UnmatchedForm(_props: UnmatchedFormProps) {
  return null;
}
