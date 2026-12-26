import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useMemo } from 'react';
import { useAlbumTicks } from '../../hooks/useAlbumTicks';
import { useCollectionQuery } from '../../hooks/useCollection';
import { setLastAdded, useLastAdded } from '../../hooks/useLastAdded';
import { otherStudioAlbums } from '../../lib/artistAlbums';
import { findOwnedAlbum } from '../../lib/ownedAlbum';
import { getArtistOfAlbum, type Artist } from '../../services/artistService';
import { searchVinylReleaseGroups } from '../../services/vinylService';
import type { SearchResultGroup, VinylRecord } from '../../types';
import { AlbumCover } from '../AlbumCover';
import { AlbumTick } from '../AlbumTick';

/** The artist page's first request too, so that opening it from here is instant. */
const MAX_ALBUMS = 20;

async function albumsByArtistOf(albumId: string): Promise<{ artist: Artist; groups: SearchResultGroup[] } | null> {
  const artist = await getArtistOfAlbum(albumId);
  if (!artist) return null;
  const { groups } = await searchVinylReleaseGroups({
    mode: 'indexed',
    intent: { artistId: artist.id, artist: artist.name, discographyBrowse: true, primaryTypes: ['album'] },
    page: 1,
    pageSize: MAX_ALBUMS,
  });
  return { artist, groups };
}

/** Once an album is added, offers the rest by its artist, as people often have several. */
export function MoreByStrip() {
  const addedId = useLastAdded();
  const { data: collection } = useCollectionQuery();
  const { toggle, isSaving } = useAlbumTicks();
  const isOwned = addedId !== undefined && collection.some(({ releaseGroupId }) => releaseGroupId === addedId);
  const { data } = useQuery({
    queryKey: ['more-by-artist-of', addedId],
    queryFn: () => albumsByArtistOf(addedId!),
    enabled: isOwned,
    retry: false,
    staleTime: Infinity,
  });
  // Chosen once, so that albums stay where they are as they're ticked.
  const albums = useMemo(() => (data && addedId ? otherStudioAlbums(data.groups, collection, addedId) : []), [data, addedId]);

  if (!isOwned || !data) return null;
  return (
    <MoreByAlbums
      artist={data.artist}
      albums={albums}
      collection={collection}
      isSaving={isSaving}
      onToggle={(group) => void toggle(group)}
      onDone={() => setLastAdded(undefined)}
    />
  );
}

export interface MoreByAlbumsProps {
  artist: Artist;
  albums: SearchResultGroup[];
  collection: VinylRecord[];
  isSaving: (group: SearchResultGroup) => boolean;
  onToggle: (group: SearchResultGroup) => void;
  onDone: () => void;
}

const LINK = 'flex items-center text-sm font-semibold text-gray-300 transition-colors hover:text-white';

export function MoreByAlbums({ artist, albums, collection, isSaving, onToggle, onDone }: MoreByAlbumsProps) {
  if (albums.length === 0) return null;
  return (
    // Opens gradually, as it arrives a moment after the page and moves the shelf down.
    <div className="grid grid-rows-[1fr] transition-[grid-template-rows] duration-300 starting:grid-rows-[0fr] motion-reduce:transition-none">
      <div className="min-h-0 overflow-hidden">
        <section aria-labelledby="more-by" className="mb-3 rounded-2xl border border-white/10 bg-vinyl-900 px-3 pb-3 pt-1">
          <div className="flex items-center gap-2">
            <h3 id="more-by" className="min-w-0 flex-1 truncate text-sm font-semibold text-white">
              Got any more by {artist.name}?
            </h3>
            <button type="button" onClick={onDone} className={`${LINK} -mr-1 min-h-11 px-2`}>
              Done
            </button>
          </div>
          <ul className="no-scrollbar -mx-3 flex snap-x gap-2 overflow-x-auto px-3">
            {albums.map((group) => {
              const isOwned = findOwnedAlbum(collection, group) !== undefined;
              return (
                <li
                  key={group.releaseGroupId}
                  className="relative flex h-14 w-52 shrink-0 snap-start scroll-ml-3 items-center overflow-hidden rounded-xl bg-white/5"
                >
                  <AlbumCover src={group.thumbnailUrl} className="h-14 w-14 rounded-none" />
                  <span className="min-w-0 flex-1 pl-2.5">
                    <span title={group.title} className="line-clamp-2 text-xs font-semibold leading-tight text-white">
                      {group.title}
                    </span>
                    <span className="block text-[11px] text-gray-400">{group.firstReleaseDate?.slice(0, 4)}</span>
                  </span>
                  <AlbumTick
                    title={group.title}
                    isTicked={isSaving(group) ? !isOwned : isOwned}
                    isSaving={isSaving(group)}
                    onToggle={() => onToggle(group)}
                  />
                </li>
              );
            })}
            <li className="shrink-0 snap-start">
              <Link to="/artists/$artistId" params={{ artistId: artist.id }} search={{ name: artist.name, page: 1 }} className={`${LINK} h-14 px-3`}>
                All albums
              </Link>
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
