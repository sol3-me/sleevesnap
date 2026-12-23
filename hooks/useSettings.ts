import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { settingsQueryKey, settingsUpdate } from '../lib/settingsUpdate';
import { getSettings, updateSettings, UserSettings } from '../services/settingsService';

export { settingsQueryKey };

export function useSettingsQuery() {
  return useQuery({
    queryKey: settingsQueryKey,
    queryFn: getSettings,
    initialData: { cardSize: 'M', preferredFormat: null, preferredRegion: null } as UserSettings,
  });
}

export function useUpdateSettingsMutation() {
  const queryClient = useQueryClient();
  return useMutation(
    settingsUpdate(queryClient, updateSettings, () =>
      toast.error("That change couldn't be saved. It'll be lost when you leave.", { id: 'settings-save' }),
    ),
  );
}
