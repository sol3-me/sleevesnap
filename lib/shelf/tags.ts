/** Where divider tags of one width hang along a shelf. */
export function spaceTags(wanted: number[], _wide: number, _start: number, _end: number): number[] {
  return wanted;
}

/** How wide every tag is, and how big its letters are, for the text that takes most room. */
export function tagSize(_widest: number): { wide: number; font: number } {
  return { wide: 0, font: 0 };
}
