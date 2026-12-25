import type { TabStop } from './arrange';

/** A run of records to jump to, from `start` up to, but not including, `end`. */
export interface BrowseSection {
  text: string;
  start: number;
  end: number;
}

const WITHOUT_DIVIDERS = 10;

/** The parts of the shelf worth jumping to: one for each divider, or tens of records without any. */
export function browseSections(tabs: TabStop[], count: number): BrowseSection[] {
  const stops = tabs.filter((tab) => !tab.isEmpty);
  if (stops.length > 0) {
    return stops.map(({ text, place }, index) => ({ text, start: place, end: stops[index + 1]?.place ?? count }));
  }
  return Array.from({ length: Math.ceil(count / WITHOUT_DIVIDERS) }, (_, index) => {
    const start = index * WITHOUT_DIVIDERS;
    const end = Math.min(start + WITHOUT_DIVIDERS, count);
    return { text: end - start === 1 ? `${end}` : `${start + 1}–${end}`, start, end };
  });
}

export const sectionAt = (sections: BrowseSection[], place: number): BrowseSection | undefined =>
  sections.find(({ start, end }) => place >= start && place < end);
