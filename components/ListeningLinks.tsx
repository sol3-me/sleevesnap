import { listenOptions } from '../lib/listeningLinks';
import type { ListeningLinks as Links } from '../types';
import { Icons } from './Icons';

interface ListeningLinksProps {
  kind: 'artist' | 'album';
  /** What to search for on sites without a known page. */
  name: string;
  /** Left out until they've loaded, or if they couldn't be. */
  links?: Links;
}

/** One row that scrolls sideways, so nothing below it moves when more links arrive. */
export function ListeningLinks({ kind, name, links = {} }: ListeningLinksProps) {
  const options = listenOptions(kind, name, links);
  if (options.length === 0) return null;
  return (
    <ul aria-label="Where to listen" className="no-scrollbar -mx-4 mt-5 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
      {options.map(({ label, url }) => (
        <li key={url} className="shrink-0">
          <a href={url} target="_blank" rel="noreferrer" className="btn btn-quiet px-4 font-medium">
            {label} <Icons.ExternalLink />
          </a>
        </li>
      ))}
    </ul>
  );
}
