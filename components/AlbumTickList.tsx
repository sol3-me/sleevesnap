import { editionHint } from '../lib/artistAlbums';
import type { RepresentativePreferences } from '../lib/filters';
import type { SearchGroupReleases, SearchRelease, SearchResultGroup } from '../types';
import { AlbumTick } from './AlbumTick';
import { EditionList } from './EditionList';
import { Icons } from './Icons';
import { SleeveWithRecord } from './SleeveWithRecord';

interface AlbumTickListProps {
  groups: SearchResultGroup[];
  /** Left out of each row, since the page is already about them. */
  artistName: string;
  /** False while it isn't known which albums are owned. */
  canTick: boolean;
  /** Including a change that's still saving, so ticking down a list feels instant. */
  isOwned: (group: SearchResultGroup) => boolean;
  isSaving: (group: SearchResultGroup) => boolean;
  onToggleAlbum: (group: SearchResultGroup) => void;
  editions: Record<string, SearchGroupReleases>;
  openIds: Record<string, boolean>;
  onToggleOpen: (group: SearchResultGroup) => void;
  tickedEditionIds: (group: SearchResultGroup) => string[];
  onToggleEdition: (release: SearchRelease, group: SearchResultGroup) => void;
  preferences: RepresentativePreferences;
}

const linkClassName = 'inline-flex items-center gap-1 text-gray-500 transition-colors hover:text-vinyl-accent';

/** A checklist of albums, short enough per row to tick down on a phone. */
export function AlbumTickList({
  groups,
  artistName,
  canTick,
  isOwned,
  isSaving,
  onToggleAlbum,
  editions,
  openIds,
  onToggleOpen,
  tickedEditionIds,
  onToggleEdition,
  preferences,
}: AlbumTickListProps) {
  return (
    <ul className="divide-y divide-white/5 overflow-hidden rounded-2xl border border-white/5 bg-vinyl-800/60">
      {groups.map((group) => {
        const isOpen = Boolean(openIds[group.releaseGroupId]);
        const details = editions[group.releaseGroupId];
        const isTicked = isOwned(group);
        const tickedEditions = tickedEditionIds(group);
        const hint = canTick ? editionHint(isTicked, tickedEditions.length) : null;
        const otherArtist = group.artist.toLowerCase() === artistName.toLowerCase() ? undefined : group.artist;
        const searchTerms = encodeURIComponent(`${group.artist} ${group.title}`);
        return (
          <li key={group.releaseGroupId}>
            <div className="relative flex items-center gap-1 pr-1">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => onToggleOpen(group)}
                className="flex min-w-0 flex-1 items-center gap-3 p-2 text-left transition-colors hover:bg-white/5"
              >
                <SleeveWithRecord src={group.thumbnailUrl} isOwned={isTicked} />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-sm font-semibold text-white">{group.title}</span>
                  <span className="mt-0.5 flex items-center gap-1 text-xs text-gray-400">
                    {[group.firstReleaseDate?.slice(0, 4), otherArtist, 'Editions'].filter(Boolean).join(' · ')}
                    <span className={`transition-transform [&_svg]:h-3 [&_svg]:w-3 ${isOpen ? 'rotate-180' : ''}`}>
                      <Icons.ChevronDown />
                    </span>
                  </span>
                </span>
              </button>
              {canTick && (
                <AlbumTick
                  title={group.title}
                  isTicked={isTicked}
                  isSaving={isSaving(group)}
                  onToggle={() => onToggleAlbum(group)}
                />
              )}
            </div>

            {isOpen && (
              <div className="space-y-3 border-t border-white/5 p-3">
                <div className="flex gap-4 text-xs">
                  <a href={group.releaseGroupUrl} target="_blank" rel="noreferrer" className={linkClassName}>
                    MusicBrainz <Icons.ExternalLink />
                  </a>
                  <a
                    href={details?.discogsMasterUrl ?? `https://www.discogs.com/search/?q=${searchTerms}&type=master`}
                    target="_blank"
                    rel="noreferrer"
                    className={linkClassName}
                  >
                    Discogs <Icons.ExternalLink />
                  </a>
                </div>
                {hint && <p className="text-sm text-gray-400">{hint}</p>}
                {details ? (
                  <EditionList
                    releases={details.releases}
                    groupThumbnailUrl={group.thumbnailUrl}
                    onReleaseAction={(release) => onToggleEdition(release, group)}
                    tickedIds={tickedEditions}
                    isReleaseActionDisabled={() => !canTick || isSaving(group)}
                    showFormatBuckets
                    compact
                    preferences={preferences}
                  />
                ) : (
                  <p className="flex items-center gap-2 py-2 text-sm text-gray-500">
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-vinyl-accent border-t-transparent" />
                    Loading editions...
                  </p>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
