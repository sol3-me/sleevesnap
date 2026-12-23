import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { toast } from 'sonner';
import { readShelfSettings, type ShelfSettings } from '../lib/shelf/settings';
import { updateSettings, type UserSettings } from '../services/settingsService';
import { settingsQueryKey, useSettingsQuery } from './useSettings';

const SAVE_DELAY_MS = 600;

/**
 * The shelf's settings, undefined until they've loaded. Changes show at once
 * and are saved shortly after, so dragging a slider is one save, not fifty.
 */
export function useShelfSettings() {
  const queryClient = useQueryClient();
  const { data, isFetching } = useSettingsQuery();
  const saved = data.shelf;
  const shelf = useMemo(() => (saved === undefined ? undefined : readShelfSettings(saved)), [saved]);

  const unsaved = useRef<ShelfSettings | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    const next = unsaved.current;
    if (!next) return;
    unsaved.current = null;
    try {
      await updateSettings({ shelf: next });
      // Settings fetched while this was waiting to save would have put the old shelf back.
      if (!unsaved.current) {
        queryClient.setQueryData<UserSettings>(settingsQueryKey, (current) => current && { ...current, shelf: next });
      }
    } catch {
      toast.error("Your shelf changes couldn't be saved. They'll be lost when you leave.", { id: 'shelf-save' });
    }
  }, [queryClient]);

  const change = useCallback(
    (update: Partial<ShelfSettings>) => {
      const current = queryClient.getQueryData<UserSettings>(settingsQueryKey);
      if (!current || current.shelf === undefined) return;
      const next = { ...readShelfSettings(current.shelf), ...update };
      // A fetch that started before this change would undo it.
      void queryClient.cancelQueries({ queryKey: settingsQueryKey });
      queryClient.setQueryData<UserSettings>(settingsQueryKey, { ...current, shelf: next });
      unsaved.current = next;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void save(), SAVE_DELAY_MS);
    },
    [queryClient, save],
  );

  // Leaving the page, or switching apps on a phone, saves straight away.
  useEffect(() => {
    const saveWhenHidden = () => {
      if (document.visibilityState === 'hidden') void save();
    };
    document.addEventListener('visibilitychange', saveWhenHidden);
    return () => {
      document.removeEventListener('visibilitychange', saveWhenHidden);
      void save();
    };
  }, [save]);

  return { shelf, isLoading: shelf === undefined && isFetching, change };
}
