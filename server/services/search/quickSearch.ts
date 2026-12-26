export interface Popular {
  score?: number | string;
  count?: number;
  'secondary-types'?: string[];
}

export function buildQuickQuery(_text: string): string {
  return '';
}

export function mostLikelyFirst<T extends Popular>(albums: T[]): T[] {
  return albums;
}
