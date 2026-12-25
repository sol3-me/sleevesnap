import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type CoversFromScan, withMatchesFirst } from '../lib/coverMatches';
import { logWarn } from '../services/telemetry';
import { compareCovers, findAlbumsByCover, type SleevePhoto } from '../services/vinylService';
import type { SearchIntent, SearchResultGroup } from '../types';

/** As many as the server compares in one go. */
const MAX_COMPARED = 25;

interface CoverMatchesOptions {
  /** What a search found. A new list starts again. */
  groups: SearchResultGroup[];
  /** False while there's nothing to compare, such as before a search has finished. */
  isActive: boolean;
  /** Albums found for other guesses. Shown only if their cover matches. */
  others?: SearchResultGroup[];
  /** What the scan already learned about these results' covers, so they aren't compared again. */
  known?: CoversFromScan;
  /** What was searched for, to look further from. */
  intent: SearchIntent;
  /** Looks further by itself when no cover matches, for results that are a poor match by name. */
  widensAlone: boolean;
  /** Undefined when there's no photo to compare with. */
  getPhoto: () => Promise<SleevePhoto | undefined>;
  /** False once the user has started choosing, when moving the albums would be in the way. */
  canReorder?: () => boolean;
}

interface Progress {
  /** The search results this belongs to. */
  groups: SearchResultGroup[] | null;
  state: 'comparing' | 'widening' | 'matched' | 'none' | null;
  matches: string[];
  extra: SearchResultGroup[];
  isReordered: boolean;
}

const nothingYet: Progress = { groups: null, state: null, matches: [], extra: [], isReordered: true };

/** Compares the covers of the albums found with the user's photo, and brings any that look alike to the top. */
export function useCoverMatches(options: CoverMatchesOptions) {
  const { groups, isActive } = options;
  const latest = useRef(options);
  latest.current = options;
  const [progress, setProgress] = useState<Progress>(nothingYet);
  const shownExtra = useRef(progress.extra);
  shownExtra.current = progress.extra;
  /** Goes up whenever earlier work no longer matters. */
  const run = useRef(0);

  const widen = useCallback(async (sleeve: SleevePhoto, current: number, wasAsked: boolean) => {
    const { groups, others = [], intent, canReorder = () => true } = latest.current;
    if (!intent.title && !intent.artist) return;
    setProgress((before) => ({ ...before, groups, state: 'widening' }));
    let found: SearchResultGroup[] = [];
    try {
      const seen = [...groups, ...others, ...shownExtra.current].map(({ releaseGroupId }) => releaseGroupId);
      found = await findAlbumsByCover(sleeve, { title: intent.title, artist: intent.artist, year: intent.year }, seen);
    } catch (err) {
      logWarn('covers', 'Looking further failed', { error: err instanceof Error ? err.message : String(err) });
    }
    if (run.current !== current) return;
    setProgress((before) => ({
      groups,
      state: found.length > 0 ? 'matched' : 'none',
      // A cover found by looking further replaces one the user turned down.
      matches: found.length > 0 ? found.map(({ releaseGroupId }) => releaseGroupId) : before.matches,
      extra: found.length > 0 ? found : before.extra,
      isReordered: wasAsked || canReorder(),
    }));
  }, []);

  // Before the results are drawn, so a match the scan found doesn't first look like a guess.
  useLayoutEffect(() => {
    const current = ++run.current;
    setProgress(nothingYet);
    if (!isActive) return;
    const { others = [], getPhoto, known } = latest.current;
    if (known?.matches && (known.matches.length > 0 || known.isMatchedElsewhere)) {
      const { matches } = known;
      setProgress({ groups, state: matches.length > 0 ? 'matched' : null, matches, extra: others, isReordered: true });
      return;
    }
    void (async () => {
      const sleeve = await getPhoto();
      if (!sleeve || run.current !== current) return;
      if (known?.matches) {
        await widen(sleeve, current, false);
        return;
      }
      const shown = new Set(groups.map(({ releaseGroupId }) => releaseGroupId));
      // Someone choosing other results than the scan's match doesn't want it back on top.
      const alsoCompared = known?.isMatchedElsewhere ? [] : others;
      const compared = [...groups, ...alsoCompared.filter(({ releaseGroupId }) => !shown.has(releaseGroupId))].slice(0, MAX_COMPARED);
      let matches: string[] = [];
      if (compared.length > 0) {
        setProgress({ ...nothingYet, groups, state: 'comparing' });
        try {
          matches = await compareCovers(sleeve, [...new Set(compared.map(({ releaseGroupId }) => releaseGroupId))]);
        } catch (err) {
          logWarn('covers', 'Comparing covers failed', { error: err instanceof Error ? err.message : String(err) });
        }
        if (run.current !== current) return;
      }
      const { widensAlone, canReorder = () => true } = latest.current;
      if (matches.length === 0 && widensAlone) {
        await widen(sleeve, current, false);
        return;
      }
      setProgress({ groups, state: matches.length > 0 ? 'matched' : null, matches, extra: others, isReordered: canReorder() });
    })();
    return () => {
      run.current++;
    };
  }, [groups, isActive, widen]);

  /** For when the user says it isn't the one on top. */
  const lookFurther = useCallback(() => {
    const current = ++run.current;
    void latest.current.getPhoto().then((sleeve) => {
      if (sleeve && run.current === current) void widen(sleeve, current, true);
    });
  }, [widen]);

  const { state, matches, extra, isReordered } = progress.groups === groups ? progress : nothingYet;
  const ordered = useMemo(() => {
    const sorted = withMatchesFirst(groups, matches, extra);
    return isReordered ? sorted : [...groups, ...sorted.filter((group) => !groups.includes(group))];
  }, [groups, matches, extra, isReordered]);

  return { groups: ordered, matches, state, lookFurther };
}
