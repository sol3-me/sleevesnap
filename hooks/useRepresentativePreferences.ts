import { useMemo } from 'react';
import { getBrowserLocales, resolveEffectivePreferredRegion } from '../lib/detectRegionFromLocale';
import type { RepresentativePreferences } from '../lib/filters';
import { useSettingsQuery } from './useSettings';

/** The user's preferred format and region, which decide the edition a one-tap choice uses. */
export function useRepresentativePreferences(): RepresentativePreferences {
  const { data: settings } = useSettingsQuery();
  return useMemo(
    () => ({
      preferredFormat: settings.preferredFormat,
      preferredRegion: resolveEffectivePreferredRegion(settings.preferredRegion, getBrowserLocales()),
    }),
    [settings.preferredFormat, settings.preferredRegion],
  );
}
