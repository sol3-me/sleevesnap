import type { ListeningLinks } from '../types';

export interface ListenOption {
  label: string;
  url: string;
}

export function listenOptions(_kind: 'artist' | 'album', _name: string, _links: ListeningLinks): ListenOption[] {
  return [];
}
