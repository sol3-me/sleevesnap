interface CoverSearchStatusProps {
  state: 'comparing' | 'widening' | 'matched' | 'none';
  /** Offers to correct the title, where there's one to correct. */
  onEditTitle?: () => void;
}

/** How comparing covers with the user's photo is going. */
export function CoverSearchStatus(_props: CoverSearchStatusProps) {
  return null;
}
