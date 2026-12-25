import { Link } from '@tanstack/react-router';
import { ReactNode, useState } from 'react';
import { groupReleasesByFormatAndYear, RepresentativePreferences } from '../lib/filters';
import { SearchGroupReleases, SearchRelease, SearchResultGroup } from '../types';
import { AlbumCover } from './AlbumCover';
import { CoverMatchBadge } from './CoverMatchBadge';
import { EditionList } from './EditionList';
import { Icons } from './Icons';

interface ReleaseGroupResultsListProps {
    groups: SearchResultGroup[];
    groupReleases: Record<string, SearchGroupReleases>;
    expandedGroups: Record<string, boolean>;
    loadingGroupIds: Record<string, true>;
    onToggleGroup: (group: SearchResultGroup) => void | Promise<void>;
    /** Adds a sensible representative pressing directly, with no need to expand first. Omit to hide the quick-add button. */
    onQuickAdd?: (group: SearchResultGroup) => void | Promise<void>;
    /** Replaces the quick-add button, for screens that do something else with an album that isn't owned. */
    renderGroupAction?: (group: SearchResultGroup) => ReactNode;
    onReleaseAction: (record: SearchRelease, group: SearchResultGroup) => void;
    /** MusicBrainz ids of a group's ticked editions. Turns each edition's action into a tick box. */
    getTickedIds?: (group: SearchResultGroup) => string[];
    isReleaseActionDisabled?: (record: SearchRelease) => boolean;
    getReleaseActionLabel?: (record: SearchRelease, disabled: boolean) => string;
    getReleaseActionClassName?: (record: SearchRelease, disabled: boolean) => string;
    /** The user's copy of an album, if they have one. Linked to in place of adding it again. */
    ownedAlbumId?: (group: SearchResultGroup) => string | undefined;
    /** Release groups whose cover looks like the user's photo. */
    coverMatchIds?: string[];
    showGroupLinks?: boolean;
    groupContainerClassName?: string;
    emptyReleasesMessage?: string;
    compact?: boolean;
    showFormatBuckets?: boolean;
    /** Shows the grouped edition count once a group has been expanded. Pre-expand, only date + type are known. */
    showReleaseCount?: boolean;
    /** User's preferred format/region, if set — changes which pressing is picked as the default representative within a variant group. */
    preferences?: RepresentativePreferences;
    onArtistNameClick?: (artistName: string) => void | Promise<void>;
    labelContext?: { id?: string; name: string };
    onLabelNameClick?: (labelName: string, labelId?: string) => void | Promise<void>;
}

export function ReleaseGroupResultsList({
    groups,
    groupReleases,
    expandedGroups,
    loadingGroupIds,
    onToggleGroup,
    onQuickAdd,
    renderGroupAction,
    onReleaseAction,
    getTickedIds,
    isReleaseActionDisabled,
    getReleaseActionLabel,
    getReleaseActionClassName,
    ownedAlbumId,
    coverMatchIds,
    showGroupLinks = true,
    groupContainerClassName,
    emptyReleasesMessage = 'No releases found for this group.',
    compact = false,
    showFormatBuckets = false,
    showReleaseCount = true,
    preferences,
    onArtistNameClick,
    labelContext,
    onLabelNameClick,
}: ReleaseGroupResultsListProps) {
    // Groups with a quick-add in flight — mainstream users can add straight
    // from the collapsed card with no need to expand first.
    const [quickAddingGroupIds, setQuickAddingGroupIds] = useState<Record<string, true>>({});

    return (
        <div className="space-y-3">
            {groups.map((group) => {
                const details = groupReleases[group.releaseGroupId];
                const releases = details?.releases ?? [];
                const isExpanded = Boolean(expandedGroups[group.releaseGroupId]);
                const loadingGroup = Boolean(loadingGroupIds[group.releaseGroupId]);
                // Release count/formats aren't known until a group is
                // deliberately expanded (search itself no longer fetches
                // them — see musicbrainz-data-model.md) — so this is only
                // ever defined post-expand, never as an upfront promise.
                const groupedEditionCount = details ? groupReleasesByFormatAndYear(releases).length : undefined;
                const discogsSearchUrl = `https://www.discogs.com/search/?q=${encodeURIComponent(
                    `${group.artist} ${group.title}`,
                )}&type=master`;
                const discogsGroupUrl = details?.discogsMasterUrl ?? discogsSearchUrl;
                const ownedId = ownedAlbumId?.(group);
                const buttonWidth = `w-full sm:w-auto ${compact ? 'sm:min-w-[130px]' : 'sm:min-w-[150px]'}`;

                const outerClassName = groupContainerClassName
                    ?? 'panel overflow-hidden';

                return (
                    <div key={group.releaseGroupId} className={outerClassName}>
                        <div
                            onClick={() => onToggleGroup(group)}
                            className={`w-full text-left ${compact ? 'p-3' : 'p-4'} flex flex-col sm:flex-row gap-4 cursor-pointer`}
                        >
                            <div className="flex gap-4 flex-1 min-w-0">
                                <div className={`${compact ? 'w-14 h-14 rounded-lg' : 'w-20 h-20 rounded-xl'} overflow-hidden border border-white/10 shrink-0 bg-vinyl-900`}>
                                    <AlbumCover src={group.thumbnailUrl} alt={group.title} className="w-full h-full" />
                                </div>

                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2">
                                        <h3 className={`${compact ? 'text-sm' : 'text-base'} font-semibold text-white truncate min-w-0`}>{group.title}</h3>
                                        <div className="flex items-center gap-1.5 shrink-0">
                                            {group.primaryType && (
                                                <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-gray-400">
                                                    {group.primaryType}
                                                </span>
                                            )}
                                            {coverMatchIds?.includes(group.releaseGroupId) && <CoverMatchBadge />}
                                            {ownedId && (
                                                <span
                                                    className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-green-500/15 border border-green-500/20 text-green-400"
                                                    title="You already own at least one pressing of this release"
                                                >
                                                    Owned
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    <p className={`${compact ? 'text-xs' : 'text-sm'} text-gray-400 truncate mt-0.5`}>
                                        {onArtistNameClick ? (
                                            <button
                                                type="button"
                                                className="hover:text-white underline underline-offset-2 transition-colors"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    void onArtistNameClick(group.artist);
                                                }}
                                            >
                                                {group.artist}
                                            </button>
                                        ) : (
                                            group.artist
                                        )}
                                    </p>
                                    {labelContext?.name && (
                                        <p className="text-xs text-gray-500 truncate mt-0.5">
                                            Label:{' '}
                                            {onLabelNameClick ? (
                                                <button
                                                    type="button"
                                                    className="hover:text-white underline underline-offset-2 transition-colors"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        void onLabelNameClick(labelContext.name, labelContext.id);
                                                    }}
                                                >
                                                    {labelContext.name}
                                                </button>
                                            ) : (
                                                labelContext.name
                                            )}
                                        </p>
                                    )}
                                    <p className="text-xs text-gray-500 mt-1.5 truncate">
                                        {[
                                            group.firstReleaseDate?.slice(0, 4),
                                            showReleaseCount && groupedEditionCount !== undefined
                                                ? `${groupedEditionCount} edition${groupedEditionCount === 1 ? '' : 's'}`
                                                : undefined,
                                            details && details.availableFormats.length > 0
                                                ? details.availableFormats.join(', ')
                                                : undefined,
                                        ]
                                            .filter(Boolean)
                                            .join(' · ')}
                                    </p>
                                    {showGroupLinks && (
                                        <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px]">
                                            <a
                                                href={group.releaseGroupUrl}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="inline-flex items-center gap-1 text-gray-500 hover:text-vinyl-accent transition-colors"
                                                onClick={(e) => e.stopPropagation()}
                                            >
                                                MusicBrainz <Icons.ExternalLink />
                                            </a>
                                            <a
                                                href={discogsGroupUrl}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="inline-flex items-center gap-1 text-gray-500 hover:text-vinyl-accent transition-colors"
                                                onClick={(e) => e.stopPropagation()}
                                            >
                                                {details?.discogsMasterUrl ? 'Discogs Master' : 'Discogs Search'} <Icons.ExternalLink />
                                            </a>
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="sm:self-center shrink-0 flex flex-col sm:items-end gap-2">
                                {ownedId && (
                                    <Link
                                        to="/albums/$albumId"
                                        params={{ albumId: ownedId }}
                                        onClick={(e) => e.stopPropagation()}
                                        className={`btn ${buttonWidth} border border-green-500/20 bg-green-500/15 text-green-400 hover:bg-green-500/25`}
                                    >
                                        View your copy
                                    </Link>
                                )}
                                {!ownedId && renderGroupAction && (
                                    // The card itself opens and closes the editions.
                                    <div onClick={(e) => e.stopPropagation()}>{renderGroupAction(group)}</div>
                                )}
                                {!ownedId && onQuickAdd && (() => {
                                    const isQuickAdding = Boolean(quickAddingGroupIds[group.releaseGroupId]);
                                    return (
                                        <button
                                            type="button"
                                            disabled={isQuickAdding}
                                            onClick={async (e) => {
                                                e.stopPropagation();
                                                setQuickAddingGroupIds((prev) => ({ ...prev, [group.releaseGroupId]: true }));
                                                try {
                                                    await onQuickAdd(group);
                                                } finally {
                                                    setQuickAddingGroupIds((prev) => {
                                                        const next = { ...prev };
                                                        delete next[group.releaseGroupId];
                                                        return next;
                                                    });
                                                }
                                            }}
                                            className={`btn btn-main ${buttonWidth}`}
                                        >
                                            {isQuickAdding ? 'Adding...' : 'Add to Collection'}
                                        </button>
                                    );
                                })()}
                                <button
                                    type="button"
                                    aria-expanded={isExpanded}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        void onToggleGroup(group);
                                    }}
                                    className={`btn btn-quiet ${buttonWidth}`}
                                >
                                    <span>{isExpanded ? 'Hide releases & variants' : 'See releases & variants'}</span>
                                    <span className={`transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}><Icons.ChevronDown /></span>
                                </button>
                            </div>
                        </div>

                        {isExpanded && (
                            <div className={`${compact ? 'px-3 pb-3 pt-3' : 'px-4 pb-4 pt-4'} space-y-3 border-t border-white/5`}>
                                {(!details || loadingGroup) && (
                                    <div className="flex items-center gap-2 text-sm text-gray-500 py-3">
                                        <span className="w-3.5 h-3.5 border-2 border-vinyl-accent border-t-transparent rounded-full animate-spin" />
                                        Loading release variants...
                                    </div>
                                )}

                                {details && (
                                    <EditionList
                                        releases={releases}
                                        groupThumbnailUrl={group.thumbnailUrl}
                                        onReleaseAction={(record) => onReleaseAction(record, group)}
                                        tickedIds={getTickedIds?.(group)}
                                        isReleaseActionDisabled={isReleaseActionDisabled}
                                        getReleaseActionLabel={getReleaseActionLabel}
                                        getReleaseActionClassName={getReleaseActionClassName}
                                        emptyMessage={emptyReleasesMessage}
                                        compact={compact}
                                        showFormatBuckets={showFormatBuckets}
                                        preferences={preferences}
                                        onArtistNameClick={onArtistNameClick}
                                        labelContext={labelContext}
                                        onLabelNameClick={onLabelNameClick}
                                    />
                                )}
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
}
