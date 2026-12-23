import { ReactElement, ReactNode, useState } from 'react';
import { classifyFormatFamily, groupReleasesByFormatAndYear, groupReleasesByFormatBucket, RepresentativePreferences } from '../lib/filters';
import { getRegionLabel } from '../lib/regionLabel';
import { SearchRelease } from '../types';
import { AlbumCover } from './AlbumCover';
import { Icons } from './Icons';
import { RegionFlag } from './RegionFlag';

interface EditionListProps {
    releases: SearchRelease[];
    groupThumbnailUrl?: string;
    onReleaseAction: (record: SearchRelease) => void;
    /** MusicBrainz ids of the ticked editions. Turns the action buttons into tick boxes. */
    tickedIds?: string[];
    isReleaseActionDisabled?: (record: SearchRelease) => boolean;
    getReleaseActionLabel?: (record: SearchRelease, disabled: boolean) => string;
    getReleaseActionClassName?: (record: SearchRelease, disabled: boolean) => string;
    emptyMessage?: string;
    compact?: boolean;
    showFormatBuckets?: boolean;
    preferences?: RepresentativePreferences;
    onArtistNameClick?: (artistName: string) => void | Promise<void>;
    labelContext?: { id?: string; name: string };
    onLabelNameClick?: (labelName: string, labelId?: string) => void | Promise<void>;
}

/** Icon for a format bucket/string — returns undefined (no icon) for anything unrecognised. */
function getFormatIcon(format: string): (() => ReactElement) | undefined {
    const family = classifyFormatFamily(format);
    switch (family) {
        case 'Vinyl': return Icons.FormatVinyl;
        case 'CD': return Icons.FormatCD;
        case 'Cassette': return Icons.FormatCassette;
        case 'Digital Media': return Icons.FormatDigital;
        case 'DVD/Blu-ray': return Icons.FormatVideo;
        default: return undefined;
    }
}

/** Every edition of one album, with near-identical regional pressings folded together. */
export function EditionList({
    releases,
    groupThumbnailUrl,
    onReleaseAction,
    tickedIds,
    isReleaseActionDisabled,
    getReleaseActionLabel,
    getReleaseActionClassName,
    emptyMessage = 'No releases found for this group.',
    compact = false,
    showFormatBuckets = false,
    preferences,
    onArtistNameClick,
    labelContext,
    onLabelNameClick,
}: EditionListProps) {
    // Which format+year variant groups have their region list expanded —
    // collapsed by default so a dozen near-identical country pressings don't
    // spam the list; power users opt into seeing them via this toggle.
    const [expandedVariants, setExpandedVariants] = useState<Record<string, boolean>>({});

    const isTicked = (record: SearchRelease) => Boolean(record.musicBrainzId && tickedIds?.includes(record.musicBrainzId));

    const renderActionButton = (record: SearchRelease, compactButton: boolean) => {
        const disabled = isReleaseActionDisabled?.(record) ?? false;
        if (tickedIds) {
            const ticked = isTicked(record);
            return (
                <button
                    type="button"
                    role="checkbox"
                    aria-checked={ticked}
                    aria-label={`I have this edition: ${[record.title, record.format, record.year, record.country && getRegionLabel(record.country)].filter(Boolean).join(', ')}`}
                    disabled={disabled}
                    onClick={() => onReleaseAction(record)}
                    className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${compactButton ? 'self-center shrink-0' : 'self-end'} ${ticked ? 'border-green-500/40 bg-green-500/15 text-green-400' : 'border-white/15 bg-white/5 text-gray-300 hover:bg-white/10'}`}
                >
                    <span className={`flex h-4 w-4 items-center justify-center rounded border ${ticked ? 'border-green-400 bg-green-500 text-white' : 'border-gray-500'}`}>
                        {ticked && <Icons.Check />}
                    </span>
                    I have this edition
                </button>
            );
        }

        const actionLabel = getReleaseActionLabel?.(record, disabled) ?? (disabled ? 'Unavailable' : 'Select');
        const defaultClassName = disabled
            ? 'text-xs font-semibold bg-white/5 border border-white/10 text-gray-500 px-3.5 py-1.5 rounded-full cursor-default'
            : 'text-xs font-semibold bg-gradient-to-br from-vinyl-accent to-red-500 hover:from-vinyl-accent-soft hover:to-red-400 text-white px-3.5 py-1.5 rounded-full transition-colors';
        const actionClassName = `${getReleaseActionClassName?.(record, disabled) ?? defaultClassName} ${compactButton ? 'self-center shrink-0' : 'self-end'}`;

        return (
            <button onClick={() => !disabled && onReleaseAction(record)} disabled={disabled} className={actionClassName}>
                {actionLabel}
            </button>
        );
    };

    // The full card: cover, title, artist, metadata, MBID link, action button.
    // Used both for a variant group's representative pressing and for the
    // single-release case (a group with no other regions to collapse).
    const renderReleaseCard = (record: SearchRelease, extraContent?: ReactNode) => {
        const metaParts: ReactNode[] = [
            record.year,
            record.country && (
                <span key="country" className="inline-flex items-center gap-1">
                    <RegionFlag code={record.country} className="w-3 h-2.5 shrink-0" />
                    {getRegionLabel(record.country)}
                </span>
            ),
            record.format,
            record.releaseStatus,
            record.genre,
        ].filter(Boolean);

        return (
            <div className={`flex ${compact ? 'bg-vinyl-950/70 rounded-lg p-2.5' : 'bg-vinyl-900/70 rounded-xl p-3'} border border-white/5 gap-3`}>
                <div className={`${compact ? 'w-11 h-11 rounded-md' : 'w-20 h-20 rounded-lg'} overflow-hidden border border-white/10 shrink-0`}>
                    <AlbumCover src={record.coverUrl} fallbackSrc={groupThumbnailUrl} alt={record.title} className="w-full h-full" />
                </div>
                <div className="min-w-0 flex-1 flex flex-col justify-between">
                    <div>
                        <h4 className={`${compact ? 'text-sm' : 'text-base'} font-bold text-white truncate`}>{record.title}</h4>
                        <p className={`${compact ? 'text-xs' : 'text-sm'} text-gray-400 truncate`}>
                            {onArtistNameClick ? (
                                <button
                                    type="button"
                                    className="hover:text-white underline underline-offset-2 transition-colors"
                                    onClick={() => {
                                        void onArtistNameClick(record.artist);
                                    }}
                                >
                                    {record.artist}
                                </button>
                            ) : (
                                record.artist
                            )}
                        </p>
                        {labelContext?.name && (
                            <p className="text-xs text-gray-500 truncate">
                                Label:{' '}
                                {onLabelNameClick ? (
                                    <button
                                        type="button"
                                        className="hover:text-white underline underline-offset-2 transition-colors"
                                        onClick={() => {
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
                        <p className="text-xs text-gray-500 mt-1 truncate">
                            {metaParts.length > 0
                                ? metaParts.map((part, i) => (
                                      <span key={i}>
                                          {i > 0 && ' • '}
                                          {part}
                                      </span>
                                  ))
                                : 'Metadata unavailable'}
                        </p>
                        {record.musicBrainzId && (
                            <p className="text-xs text-gray-500 truncate">
                                {record.edition ? `${record.edition} • ` : ''}
                                <a
                                    href={record.releaseUrl ?? `https://musicbrainz.org/release/${record.musicBrainzId}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-vinyl-accent hover:text-white underline"
                                >
                                    MBID {record.musicBrainzId.slice(0, 8)}
                                </a>
                            </p>
                        )}
                        {extraContent}
                    </div>
                    {renderActionButton(record, false)}
                </div>
            </div>
        );
    };

    // A single region's row inside an expanded variant group — country,
    // status/edition, and MBID, no repeated cover thumbnail (the whole point
    // of collapsing is to stop repeating near-identical visual weight).
    const renderRegionRow = (record: SearchRelease) => {
        const countryPart: ReactNode = record.country ? (
            <span className="inline-flex items-center gap-1">
                <RegionFlag code={record.country} className="w-3 h-2.5 shrink-0" />
                {getRegionLabel(record.country)}
            </span>
        ) : (
            'Unknown region'
        );
        const metaParts: ReactNode[] = [countryPart, record.releaseStatus, record.edition].filter(Boolean);

        return (
            <div className={`flex items-center justify-between gap-3 ${compact ? 'bg-vinyl-950/50 p-2' : 'bg-vinyl-950/50 p-2.5'} rounded-lg border border-white/5`}>
                <div className="min-w-0 flex-1">
                    <p className="text-xs text-gray-300 truncate">
                        {metaParts.map((part, i) => (
                            <span key={i}>
                                {i > 0 && ' • '}
                                {part}
                            </span>
                        ))}
                    </p>
                    {record.musicBrainzId && (
                        <a
                            href={record.releaseUrl ?? `https://musicbrainz.org/release/${record.musicBrainzId}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[11px] text-vinyl-accent hover:text-white underline"
                        >
                            MBID {record.musicBrainzId.slice(0, 8)}
                        </a>
                    )}
                </div>
                {renderActionButton(record, true)}
            </div>
        );
    };

    if (releases.length === 0) {
        return <div className="text-sm text-gray-500 py-3">{emptyMessage}</div>;
    }

    const groupedReleases = showFormatBuckets
        ? groupReleasesByFormatBucket<SearchRelease>(releases)
        : [{ bucket: '', releases }];

    return (
        <div className="space-y-3">
            {groupedReleases.map(({ bucket, releases: bucketReleases }) => {
                const FormatIcon = bucket ? getFormatIcon(bucket) : undefined;
                return (
                <div key={bucket || 'all-releases'}>
                    {showFormatBuckets && bucket && (
                        <h5 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-gray-400 pt-4 mt-4 mb-2.5 border-t border-white/5 first:pt-0 first:mt-0 first:border-t-0">
                            {FormatIcon && <FormatIcon />}
                            {bucket}
                        </h5>
                    )}
                    <div className="space-y-3">
                        {groupReleasesByFormatAndYear(bucketReleases, preferences).map((variant) => {
                            const variantKey = `${bucket}::${variant.format}::${variant.year}`;
                            const hasMultipleRegions = variant.releases.length > 1;
                            const isVariantExpanded = Boolean(expandedVariants[variantKey]);

                            const regionToggle = hasMultipleRegions ? (
                                <button
                                    type="button"
                                    onClick={() =>
                                        setExpandedVariants((prev) => ({ ...prev, [variantKey]: !prev[variantKey] }))
                                    }
                                    className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-vinyl-accent hover:text-white transition-colors"
                                >
                                    {isVariantExpanded ? 'Hide' : 'Show'} all {variant.releases.length} regions
                                    <span className={`transition-transform duration-200 ${isVariantExpanded ? 'rotate-180' : ''}`}>
                                        <Icons.ChevronDown />
                                    </span>
                                </button>
                            ) : undefined;

                            // The collapsed card only shows the representative pressing's own
                            // owned state (via its action button) — if a *different* region in
                            // this same variant is the one actually owned, that's otherwise
                            // invisible until the user expands "Show all N regions". No extra
                            // fetch needed: variant.releases is already loaded for the toggle above.
                            const isOwned = tickedIds ? isTicked : isReleaseActionDisabled;
                            const ownedElsewhere =
                                !isVariantExpanded &&
                                isOwned &&
                                !isOwned(variant.representative) &&
                                variant.releases.some(
                                    (record) => record.id !== variant.representative.id && isOwned(record),
                                );

                            const cardExtraContent = (
                                <>
                                    {ownedElsewhere && (
                                        <p className="mt-1.5">
                                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-green-400 bg-green-500/10 border border-green-500/20 rounded-full px-2 py-0.5">
                                                <Icons.Check /> {tickedIds ? 'Ticked: another region' : 'Owned — different region'}
                                            </span>
                                        </p>
                                    )}
                                    {regionToggle}
                                </>
                            );

                            return (
                                <div key={variantKey}>
                                    {renderReleaseCard(variant.representative, cardExtraContent)}
                                    {hasMultipleRegions && isVariantExpanded && (
                                        <div className="mt-2 ml-4 pl-3 border-l-2 border-white/10 space-y-2">
                                            {variant.releases.map((record) => (
                                                <div key={record.id}>{renderRegionRow(record)}</div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
                );
            })}
        </div>
    );
}
