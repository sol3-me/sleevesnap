import type { ListeningLinks as Links } from '../types';

interface ListeningLinksProps {
  kind: 'artist' | 'album';
  name: string;
  links?: Links;
}

export function ListeningLinks(_props: ListeningLinksProps) {
  return null;
}
