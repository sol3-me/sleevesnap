import type { TabStop } from './arrange';

/** A run of records to jump to, from `start` up to, but not including, `end`. */
export interface BrowseSection {
  text: string;
  start: number;
  end: number;
}

/** The parts of the shelf worth jumping to. */
export function browseSections(_tabs: TabStop[], _count: number): BrowseSection[] {
  return [];
}

export function sectionAt(_sections: BrowseSection[], _place: number): BrowseSection | undefined {
  return undefined;
}
