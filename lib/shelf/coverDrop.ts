export interface Place {
  x: number;
  y: number;
  /** How many times bigger than where it lands. */
  scale: number;
}

type Square = Pick<DOMRect, 'left' | 'top' | 'width'>;

export function placeFrom(_from: Square, _to: Square): Place {
  return { x: 0, y: 0, scale: 1 };
}

export function whenStill(_find: () => Place | undefined, _then: (place?: Place) => void): () => void {
  return () => {};
}
