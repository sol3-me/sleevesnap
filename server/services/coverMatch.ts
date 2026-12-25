/** An album's official cover, to compare with a photo of a sleeve. */
export interface Cover {
  id: string;
  image: Buffer;
}

/** The ids of the covers that look like the photo, in the order given. Empty when none clearly do. */
export async function matchingCovers(_photo: Buffer, _covers: Cover[]): Promise<string[]> {
  return [];
}
